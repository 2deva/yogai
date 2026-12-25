import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { languages, type Language } from '../catalog'
import { releaseOnExit } from '../practiceHistory'
import {
  commandReply,
  localIntent,
  negatedCommand,
  type SessionSnapshot,
} from '../engine/coaching'
import { session } from '../engine/sessionMachine'
import { control } from '../engine/conductor'
import { connectGuide, type Guide } from './sessionGuide'
import { audioConstraints } from './echoDefense'
import { playback as player, type Ticket } from './playback'
import { stt, coach, type Reply, type Turn } from './sarvamClient'
import { cachedSpeech, synthesize } from './speechAudio'
import { createVad } from './vad'

export { CONVERSATION_QUIET_MS } from './playback'
export const DIALOGUE_HOLD_MS = 8000
// Call in the start gesture, independently of camera permission. Denial must
// not reject the camera request or prevent the audio guide from starting.
export async function requestMicrophone() {
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: audioConstraints })
  } catch {
    return null
  }
}

type Mic = {
  stream?: MediaStream
  vad?: Awaited<ReturnType<typeof createVad>>
}
function releaseMic(mic?: Mic) {
  mic?.stream?.getTracks().forEach((track) => track.stop())
  void mic?.vad?.destroy().catch(() => {})
}

function supported(code: string | null | undefined, fallback: Language) {
  return code && Object.hasOwn(languages, code) && code !== 'unknown' ? code as Language : fallback
}

// REST also sends a normalized fallback of en-IN for unsupported detections.
// Only an actual supported utterance can change the session's language.
export function guidanceLanguage(selected: Language, current: Language, detected?: string | null): Language {
  if (selected !== 'unknown') return selected
  const code = detected === 'or-IN' ? 'od-IN' : detected
  return supported(code, supported(current, 'en-IN'))
}

export function useVoice(
  language: Language,
  live: Guide & {
    exit: AbortSignal
    enabled: boolean
    onDetectedLanguage: (l: Language) => void
    snapshot: (code: Language) => SessionSnapshot
  },
  context?: AudioContext,
  microphone?: ReturnType<typeof requestMicrophone>,
) {
  const [state, setState] = useState('Idle')
  const [micOn, setMicOn] = useState(false)
  const [reply, setReply] = useState<Reply>()
  const [transcript, setTranscript] = useState('')
  const [message, setMessage] = useState('')
  const [guideUnavailable, setGuideUnavailable] = useState(false)
  const [guidanceText, setGuidanceText] = useState<string>()
  const [dialogue, setDialogue] = useState(false)
  const turns = useRef<Turn[]>([])
  const latest = useRef({ language, live })
  latest.current = { language, live }
  const [audio] = useState<{
    guide?: ReturnType<typeof connectGuide>
    context?: AudioContext
    mic?: Mic
    closed?: boolean
    dialogueTimer?: ReturnType<typeof setTimeout>
    resumeTimer?: ReturnType<typeof setTimeout>
  }>(() => ({ context }))

  function clearDialogue() {
    clearTimeout(audio.dialogueTimer)
    setDialogue(false)
    setReply(undefined)
    setTranscript('')
  }
  function holdDialogue() {
    clearTimeout(audio.dialogueTimer)
    audio.dialogueTimer = setTimeout(clearDialogue, DIALOGUE_HOLD_MS)
  }
  function unlock() {
    try {
      audio.context ??= new AudioContext()
      void audio.context.resume().catch(() => {})
    } catch {
      setGuideUnavailable(true)
    }
  }

  function microphoneFailed(mic: Mic) {
    releaseMic(mic)
    if (audio.closed || mic !== audio.mic) return
    audio.mic = undefined
    setMicOn(false)
    if (!player.inTurn && session.getState().inTurn) audio.guide?.interrupt()
    setMessage('Microphone unavailable')
    if (!player.playing) setState('Idle')
  }
  async function resumeMic() {
    const mic = audio.mic
    if (audio.closed || !mic?.vad || player.playing) return
    clearTimeout(audio.resumeTimer)
    if (!player.canListen()) {
      // Respect the echo tail even if a new VAD finished starting during it.
      audio.resumeTimer = setTimeout(resumeMic, 470)
      return
    }
    try {
      if (!mic.vad.listening) await mic.vad.start()
      if (mic === audio.mic && !player.playing && !player.inTurn) setState('Listening')
    } catch {
      microphoneFailed(mic)
    }
  }
  function resumeAfterPlayback() {
    if (audio.closed) return
    setState('Idle')
    void resumeMic()
  }
  function pauseMic() {
    const mic = audio.mic
    if (mic?.vad) void mic.vad.pause().catch(() => microphoneFailed(mic))
    setState('Coaching')
  }

  useLayoutEffect(() => {
    audio.guide = connectGuide(session, player, {
      view: () => ({ ...latest.current.live, context: audio.context }),
      started: text => {
        setGuidanceText(text)
        clearDialogue()
        pauseMic()
      },
      ended: () => {
        setGuidanceText(undefined)
        resumeAfterPlayback()
      },
      unavailable: setGuideUnavailable,
    })
    return releaseOnExit(live.exit, () => {
      audio.closed = true
      clearTimeout(audio.dialogueTimer)
      clearTimeout(audio.resumeTimer)
      audio.guide?.close()
      releaseMic(audio.mic)
      audio.mic = undefined
      if (audio.context?.state !== 'closed') void audio.context?.close().catch(() => {})
    })
  }, [])
  useLayoutEffect(() => audio.guide?.sync())
  useEffect(() => {
    if (!live.enabled) return
    // The ready stage must be on screen before the settling clock starts.
    let timer: ReturnType<typeof setInterval>
    const frame = requestAnimationFrame(() => {
      audio.guide?.step()
      timer = setInterval(() => audio.guide?.step(), 100)
    })
    return () => {
      cancelAnimationFrame(frame)
      clearInterval(timer)
    }
  }, [live.enabled])

  function remember(user: string, answer: Reply) {
    turns.current = [
      ...turns.current,
      { role: 'user' as const, content: user },
      { role: 'assistant' as const, content: JSON.stringify(answer) },
    ].slice(-6)
  }
  function runCommand(action: string) {
    session.setState(s => control(s, action, performance.now()))
  }

  async function respond(ticket: Ticket, blob: Blob) {
    if (!player.owns(ticket) || audio.closed) return
    let answered = false
    try {
      const { language } = latest.current
      setState('Thinking')
      const r = await stt(blob, language, ticket.signal)
      if (!player.owns(ticket)) return
      if (r.offline) {
        setMessage('Voice is offline')
        return
      }
      if (!player.accept(ticket, r.transcript)) return
      setMessage('')
      setTranscript(r.transcript)
      const { language: selected, live } = latest.current
      const detected = r.detected_language_code === undefined ? r.language_code : r.detected_language_code
      const code = guidanceLanguage(selected, live.language, detected)
      if (selected === 'unknown' && code !== live.language) live.onDetectedLanguage(code)
      const snap = latest.current.live.snapshot(code)
      const intent = localIntent(r.transcript, snap, code)
      let answer: Reply & { offline?: boolean }
      if (intent) {
        const action = intent.kind === 'command' ? intent.action : 'none'
        const line = intent.kind === 'answer' ? intent.text : commandReply(action, code, snap)
        if (action !== 'none') runCommand(action)
        if (!line) return
        answer = { language_code: code, speech_text: line, caption_text: line, action }
      } else {
        answer = await coach(
          r.transcript,
          code,
          snap.pose,
          {
            cue: snap.cue,
            score: snap.score,
            guardrails: snap.guardrails,
            session: snap,
          },
          turns.current,
          ticket.signal,
        )
        if (!player.owns(ticket)) return
        if (answer.offline) answer = { ...answer, caption_text: snap.breath }
        if (answer.action !== 'none' && !negatedCommand(r.transcript)) runCommand(answer.action)
      }
      if (!player.owns(ticket)) return
      answered = true
      setDialogue(true)
      setReply(answer)
      if (answer.offline || !answer.speech_text || !audio.context || snap.phase === 'settling') return
      remember(r.transcript, answer)
      const spoken = supported(answer.language_code, code)
      ticket.signal.addEventListener('abort', () => {
        if (!audio.closed) holdDialogue()
      }, { once: true })
      player.expireReply(ticket, 12000)
      const buffer = intent?.kind === 'command'
        ? await cachedSpeech(audio.context, spoken, answer.speech_text, ticket.signal)
        : await synthesize(audio.context, spoken, answer.speech_text, true, ticket.signal)
      const started = await player.play(ticket, audio.context, buffer, answer.speech_text, resumeAfterPlayback)
      if (started && player.owns(ticket)) pauseMic()
    } catch {
      // A failed reply keeps its caption and returns control to the mic.
    } finally {
      if (player.owns(ticket) && !player.playing) {
        player.finish(ticket, answered)
        setState(audio.mic?.vad ? 'Listening' : 'Idle')
        if (answered) holdDialogue()
        else clearDialogue()
      }
    }
  }

  async function enableMic(request?: ReturnType<typeof requestMicrophone>) {
    if (audio.mic || audio.closed) return
    const mic: Mic = {}
    audio.mic = mic
    setMessage('')
    try {
      unlock()
      const stream = await (request ?? requestMicrophone())
      if (!stream) throw Error('Microphone unavailable')
      mic.stream = stream
      if (audio.closed || mic !== audio.mic) return releaseMic(mic)
      if (!audio.context) throw Error('Audio unavailable')
      let capture: Ticket | undefined
      const discardCapture = () => {
        if (capture) player.finish(capture)
        capture = undefined
      }
      stream.getAudioTracks()[0]?.addEventListener('ended', () => {
        discardCapture()
        microphoneFailed(mic)
      }, { once: true })
      mic.vad = await createVad(
        audio.context,
        stream,
        () => {
          if (audio.closed || mic !== audio.mic || !latest.current.live.enabled) return
          const ticket = audio.guide?.listen()
          if (!ticket) return
          capture = ticket
          clearDialogue()
          ticket.signal.addEventListener('abort', () => {
            if (audio.closed) return
            setState(audio.mic?.vad?.listening ? 'Listening' : 'Idle')
          }, { once: true })
        },
        (blob) => {
          const ticket = capture
          capture = undefined
          if (ticket) void respond(ticket, blob)
        },
        discardCapture,
      )
      if (audio.closed || mic !== audio.mic) return releaseMic(mic)
      setMicOn(true)
      if (player.playing || !player.canListen()) await mic.vad.pause()
      await resumeMic()
    } catch {
      microphoneFailed(mic)
    }
  }

  function interrupt(gesture = false) {
    audio.guide?.interrupt(gesture)
    clearDialogue()
    setState(audio.mic?.vad?.listening ? 'Listening' : 'Idle')
    if (gesture && !audio.mic) void enableMic()
    else if (gesture) void resumeMic()
  }
  function talk() {
    if (!audio.mic || player.automaticPending || player.playing || (player.inTurn && state === 'Thinking')) {
      interrupt(true)
      return
    }
    // A second press mutes, including while permission or model load is pending.
    const mic = audio.mic
    audio.mic = undefined
    releaseMic(mic)
    setMicOn(false)
    audio.guide?.interrupt()
    clearDialogue()
    setState('Idle')
  }
  useEffect(() => {
    if (microphone) void enableMic(microphone)
  }, [])

  function manual(action: string) {
    audio.guide?.interrupt()
    clearDialogue()
    runCommand(action)
  }
  return {
    state, micOn, reply, transcript, dialogue, guidanceText, talk, interrupt, unlock, enableMic, manual,
    message: message || (guideUnavailable ? 'Spoken guidance unavailable' : ''),
  }
}
