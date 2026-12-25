import { useEffect, useRef, useState } from 'react'
import { languages, type Language } from '../catalog'
import { releaseOnExit } from '../practiceHistory'
import {
  commandReply,
  guidancePriority,
  localCommand,
  localIntent,
  negatedCommand,
  type Beat,
  type SessionSnapshot,
} from '../engine/coaching'
import { inlineSideSwitch } from '../engine/guidedLines'
import { playCue } from './cues'
import { audioConstraints } from './echoDefense'
import { Playback, type Ticket } from './playback'
import { stt, coach, type Reply, type Turn } from './sarvamClient'
import { cachedSpeech, synthesize } from './speechAudio'
import { createVad } from './vad'

export { CONVERSATION_QUIET_MS } from './playback'
export const DIALOGUE_HOLD_MS = 8000
export type Guided = {
  beat: Beat
  snapshot: () => SessionSnapshot
  setup: string
  breath: string
  release: string
  modification: string
  transition: string
}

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

function supported(code: Language, fallback: Language) {
  return Object.hasOwn(languages, code) && code !== 'unknown' ? code : fallback
}

export function useVoice(
  language: Language,
  pose: string,
  command: (action: string) => void,
  paused: boolean,
  live: {
    exit: AbortSignal
    cue: string | null
    score: number | null
    guardrails: string[]
    enabled: boolean
    side: string
    locked: boolean
    detected: Language
    onDetectedLanguage: (l: Language) => void
    guided?: Guided
    demo?: boolean
    partial?: boolean
  },
  context?: AudioContext,
  microphone?: ReturnType<typeof requestMicrophone>,
) {
  const [state, setState] = useState('Idle')
  const [micOn, setMicOn] = useState(false)
  const [inTurn, setInTurn] = useState(false)
  const [reply, setReply] = useState<Reply>()
  const [transcript, setTranscript] = useState('')
  const [message, setMessage] = useState('')
  const [guideUnavailable, setGuideUnavailable] = useState(false)
  const [dialogue, setDialogue] = useState(false)
  const turns = useRef<Turn[]>([])
  const latest = useRef({ language, pose, command, paused, live })
  latest.current = { language, pose, command, paused, live }
  const [audio] = useState<{
    player: Playback
    context?: AudioContext
    mic?: Mic
    ending?: boolean
    closed?: boolean
    dialogueTimer?: ReturnType<typeof setTimeout>
    resumeTimer?: ReturnType<typeof setTimeout>
    spoken: Set<string>
    lastCue: number
  }>(() => ({ player: new Playback(), context, spoken: new Set(), lastCue: -Infinity }))
  const player = audio.player
  const cueLanguage = language === 'unknown' ? supported(live.detected, 'en-IN') : language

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
    if (audio.closed) {
      void audio.context?.close().catch(() => {})
      return
    }
    setState('Idle')
    void resumeMic()
  }

  // Every sound, including a pre-recorded event, passes through the same
  // owner check after decode and again after any AudioContext resume.
  async function play(ticket: Ticket, buffer: AudioBuffer, text: string) {
    if (!audio.context || audio.closed) return
    const started = await player.play(ticket, audio.context, buffer, text, () => {
      if (ticket.kind === 'user' && !audio.closed) {
        setInTurn(false)
        holdDialogue()
      }
      resumeAfterPlayback()
    })
    if (!started || audio.closed || !player.owns(ticket)) return
    const mic = audio.mic
    if (mic?.vad) void mic.vad.pause().catch(() => microphoneFailed(mic))
    setState('Coaching')
  }

  async function eventCue(key: string) {
    if (!audio.context || !live.enabled || audio.closed) return
    player.cancelAutomatic()
    const ticket = player.automatic(true)
    if (!ticket) return
    const g = live.guided
    try {
      if (key === 'switch_sides' && g) {
        void cachedSpeech(audio.context, cueLanguage, g.setup).catch(() => {})
        if (inlineSideSwitch(cueLanguage, g.snapshot().side)) return
      }
      await playCue(audio.context, cueLanguage, key, async (buffer, text) => {
        await play(ticket, buffer, text)
        if (player.owns(ticket)) audio.ending = key === 'session_complete'
      })
    } catch {
      // The on-screen transition remains available.
    } finally {
      if (!player.playing) player.finish(ticket)
    }
  }

  // Stop stale setup when the pose or comfort instructions change, or when
  // a knee is already too bent. None of these events can stop a user turn.
  const beat = live.guided?.beat
  const priority = guidancePriority(beat)
  const missingFrame = !live.demo && live.score === null
  const plan = live.guardrails.join('|')
  useEffect(() => {
    audio.spoken.clear()
    player.cancelAutomatic()
  }, [plan, live.demo, live.enabled])
  useEffect(() => {
    player.cancelAutomatic()
  }, [paused, pose, live.side, cueLanguage, live.guided?.setup])
  useEffect(() => {
    // A fresh side also resets tracking briefly. Keep its announcement.
    if (missingFrame || priority) player.cancelAutomatic('guidance')
  }, [missingFrame, priority])

  // Prepare the initial setup during camera startup. This has no authority
  // to play it until framing is ready and the matching beat is still active.
  useEffect(() => {
    if (!live.enabled && audio.context && live.guided)
      void cachedSpeech(audio.context, cueLanguage, live.guided.setup).catch(() => {})
  }, [live.enabled, cueLanguage, live.guided?.setup])

  useEffect(() => {
    if (!live.enabled || paused || !beat?.speak) return
    let pending: Ticket | undefined
    const timer = setInterval(async () => {
      const { guided: g, side } = latest.current.live
      const b = g?.beat
      if (!g || !b?.speak || !audio.context || audio.closed) return
      const content = b.speak === 'correction' ? b.cueKey : g[b.speak]
      const id = [side, cueLanguage, b.speak, content].join(':')
      if (audio.spoken.has(id)) return
      if (b.speak === 'correction' && !priority && performance.now() - audio.lastCue < 6000) return
      const ticket = player.automatic()
      if (!ticket) return
      pending = ticket
      try {
        if (b.speak === 'correction') {
          if (b.cueKey)
            await playCue(audio.context, cueLanguage, b.cueKey, (buffer, text) =>
              play(ticket, buffer, text),
            )
        } else {
          // Entry captions already include the appropriate transition.
          const line = b.speak === 'setup' ? b.text : g[b.speak]
          if (!line) return
          const buffer = await cachedSpeech(audio.context, cueLanguage, line)
          await play(ticket, buffer, line)
          if (player.owns(ticket) && b.speak === 'setup') {
            // The release window is short. Warm the remaining reusable lines
            // after setup without scheduling any playback.
            for (const text of [g.breath, g.release])
              void cachedSpeech(audio.context, cueLanguage, text).catch(() => {})
          }
        }
        if (player.owns(ticket)) {
          audio.lastCue = performance.now()
          setGuideUnavailable(false)
        }
      } catch {
        // No retry loop every 250 ms if the voice endpoint is unavailable.
        if (player.owns(ticket)) setGuideUnavailable(true)
      } finally {
        if (player.owns(ticket)) {
          audio.spoken.add(id)
          if (!player.playing) player.finish(ticket)
        }
      }
    }, 250)
    return () => {
      clearInterval(timer)
      if (pending && !player.playing) player.finish(pending)
    }
  }, [beat?.speak, beat?.cueKey, live.side, live.enabled, paused, cueLanguage])

  function remember(user: string, answer: Reply) {
    turns.current = [
      ...turns.current,
      { role: 'user' as const, content: user },
      { role: 'assistant' as const, content: JSON.stringify(answer) },
    ].slice(-6)
  }
  function runCommand(action: string) {
    if (action === 'repeat') audio.spoken.clear()
    latest.current.command(action)
  }

  async function respond(ticket: Ticket, blob: Blob) {
    if (!player.owns(ticket) || audio.closed) return
    let answered = false
    try {
      const { language } = latest.current
      setState('Thinking')
      const r = await stt(blob, language)
      if (!player.owns(ticket)) return
      if (r.offline) {
        setMessage('Voice is offline')
        return
      }
      if (!player.accept(ticket, r.transcript)) return
      setMessage('')
      setTranscript(r.transcript)
      const code = language === 'unknown' ? supported(r.language_code, 'en-IN') : language
      if (language === 'unknown') latest.current.live.onDetectedLanguage(code)
      const snap = latest.current.live.guided?.snapshot()
      const intent = snap ? localIntent(r.transcript, snap, code) : localCommand(r.transcript)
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
          snap?.pose ?? latest.current.pose,
          {
            cue: snap?.cue ?? latest.current.live.cue,
            score: snap?.score ?? latest.current.live.score,
            guardrails: latest.current.live.guardrails,
            session: snap,
          },
          turns.current,
        )
        if (!player.owns(ticket)) return
        if (answer.action !== 'none' && !negatedCommand(r.transcript)) runCommand(answer.action)
      }
      answered = true
      setDialogue(true)
      setReply(answer)
      if (answer.offline || !answer.speech_text || !audio.context) return
      remember(r.transcript, answer)
      const spoken = supported(answer.language_code, code)
      const buffer = intent?.kind === 'command'
        ? await cachedSpeech(audio.context, spoken, answer.speech_text)
        : await synthesize(audio.context, spoken, answer.speech_text, true)
      await play(ticket, buffer, answer.speech_text)
      if (player.owns(ticket) && intent?.kind === 'command' && intent.action === 'easier')
        audio.spoken.add([latest.current.live.side, spoken, 'modification', answer.speech_text].join(':'))
    } catch {
      // A failed reply keeps its caption and returns control to the mic.
    } finally {
      if (player.owns(ticket) && !player.playing) {
        player.finish(ticket, answered)
        setInTurn(false)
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
        if (capture && player.owns(capture)) {
          player.finish(capture)
          setInTurn(false)
        }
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
          capture = player.listen()
          if (!capture) return
          clearDialogue()
          setInTurn(true)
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
    player.interrupt()
    clearDialogue()
    setInTurn(false)
    setState(audio.mic?.vad?.listening ? 'Listening' : 'Idle')
    if (gesture && !audio.mic) void enableMic()
    else if (gesture) void resumeMic()
  }
  function talk() {
    if (!audio.mic || player.playing || (player.inTurn && state === 'Thinking')) {
      interrupt(true)
      return
    }
    // A second press mutes, including while permission or model load is pending.
    const mic = audio.mic
    audio.mic = undefined
    releaseMic(mic)
    setMicOn(false)
    player.interrupt(false)
    clearDialogue()
    setInTurn(false)
    setState('Idle')
  }
  useEffect(() => {
    if (microphone) void enableMic(microphone)
    return releaseOnExit(live.exit, () => {
      audio.closed = true
      clearTimeout(audio.dialogueTimer)
      clearTimeout(audio.resumeTimer)
      releaseMic(audio.mic)
      audio.mic = undefined
      // Only the completion cue may cross into recap. Back from either
      // screen still owns its source and invalidates any pending decode.
      if (audio.ending && player.playing && !live.exit.aborted) {
        live.exit.addEventListener('abort', () => player.interrupt(false), { once: true })
        return
      }
      player.interrupt(false)
      if (audio.context?.state !== 'closed') void audio.context?.close().catch(() => {})
    })
  }, [])
  return {
    state, micOn, inTurn, reply, transcript, dialogue, talk, interrupt, unlock, enableMic, eventCue,
    message: message || (guideUnavailable ? 'Spoken guidance unavailable' : ''),
  }
}
