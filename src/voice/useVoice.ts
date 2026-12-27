import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import type { Language } from '../catalog'
import { releaseOnExit } from '../practiceHistory'
import { session } from '../engine/sessionMachine'
import { control } from '../engine/conductor'
import { connectGuide, type Guide } from './sessionGuide'
import { audioConstraints, ECHO_TAIL_MS } from './echoDefense'
import { playback as player, type Ticket } from './playback'
import type { Reply, Turn } from './sarvamClient'
import { respondToSpeech, type ConversationView } from './conversation'
import { createVad } from './vad'

export { guidanceLanguage } from './conversation'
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

export function useVoice(
  language: Language,
  live: Guide & ConversationView & {
    exit: AbortSignal
    enabled: boolean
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
  const [guidance, setGuidance] = useState<{ text: string; correction?: string | null }>()
  const turns = useRef<Turn[]>([])
  const lastGuidance = useRef<{ entry: number; simulated: boolean; text: string }>(undefined)
  const latest = useRef({ language, live, micOn })
  latest.current = { language, live, micOn }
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
      audio.resumeTimer = setTimeout(resumeMic, ECHO_TAIL_MS)
      return
    }
    try {
      if (!mic.vad.listening) await mic.vad.start()
      if (mic === audio.mic && player.canListen() && !player.inTurn) setState('Listening')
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
      view: () => ({ ...latest.current.live, context: audio.context, micOn: latest.current.micOn }),
      started: (text, correction) => {
        const { lifecycle, simulated } = session.getState()
        lastGuidance.current = { entry: lifecycle.entry, simulated, text }
        setGuidance({ text, correction })
        clearDialogue()
        pauseMic()
      },
      ended: () => {
        setGuidance(undefined)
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
    const { lifecycle, simulated } = session.getState()
    setState('Thinking')
    ticket.signal.addEventListener('abort', () => {
      if (audio.closed) return
      if (answered) holdDialogue()
      else clearDialogue()
    }, { once: true })
    await respondToSpeech(player, ticket, blob, {
      view: () => latest.current,
      context: audio.context,
      history: turns.current,
      lastInstruction: lastGuidance.current?.entry === lifecycle.entry && lastGuidance.current.simulated === simulated
        ? lastGuidance.current.text : undefined,
      command: runCommand,
      heard: text => {
        setMessage('')
        setTranscript(text)
      },
      reply: (answer, transcript) => {
        answered = true
        setReply(answer)
        if (transcript) remember(transcript, answer)
      },
      started: pauseMic,
      ended: resumeAfterPlayback,
    })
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
          // Keep the ticket from this onset through STT. Never acquire a
          // fresh ticket for a delayed blob after playback has ended.
          const ticket = audio.guide?.listen()
          if (!ticket) return
          capture = ticket
          clearDialogue()
          ticket.signal.addEventListener('abort', () => {
            if (capture === ticket) capture = undefined
            if (audio.closed) return
            setState(audio.mic?.vad?.listening && player.canListen() ? 'Listening' : 'Idle')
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
    setState(audio.mic?.vad?.listening && player.canListen() ? 'Listening' : 'Idle')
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

  // A paused practice may have no camera renders to pick up a hardware
  // mute or a suspended audio context. Refresh the shared listening gate.
  const [, refreshInput] = useReducer(n => n + 1, 0)
  useEffect(() => {
    if (!micOn) return
    const controller = new AbortController()
    const { signal } = controller
    audio.context?.addEventListener('statechange', refreshInput, { signal })
    for (const track of audio.mic?.stream?.getAudioTracks() ?? []) {
      track.addEventListener('mute', refreshInput, { signal })
      track.addEventListener('unmute', refreshInput, { signal })
    }
    return () => controller.abort()
  }, [audio, micOn])

  function manual(action: string) {
    audio.guide?.interrupt()
    clearDialogue()
    runCommand(action)
  }
  return {
    listening: live.enabled && micOn && state === 'Listening' && !!audio.mic?.vad?.listening &&
      audio.context?.state === 'running' && !player.inTurn && player.canListen() &&
      !!audio.mic.stream?.getAudioTracks().some(track => track.enabled && !track.muted && track.readyState === 'live'),
    state, micOn, reply, transcript, guidanceText: guidance?.text, spokenCue: guidance?.correction,
    talk, interrupt, unlock, enableMic, manual,
    message: message || (guideUnavailable ? 'Spoken guidance unavailable' : ''),
  }
}
