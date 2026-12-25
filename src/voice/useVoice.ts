import { useEffect, useRef, useState } from 'react'
import { playCue } from './cues'
import { languages, type Language } from '../catalog'
import { EchoDefense } from './echoDefense'
import { stt, coach, tts, type Reply, type Turn } from './sarvamClient'
import { localIntent, type Beat, type SessionSnapshot } from '../engine/coaching'
import type { createVad } from './vad'
// Quiet window after a live conversation reply before automatic cues resume.
export const CONVERSATION_QUIET_MS = 8000
// How long the dialogue view (transcript + reply) stays in the bar after the
// coach finishes speaking, before it returns to the guided posture cue.
export const DIALOGUE_HOLD_MS = 8000
export type Guided = {
  beat: Beat
  snapshot: () => SessionSnapshot
  setup: string
  breath: string
  release: string
  modification: string
}
export function useVoice(
  language: Language,
  pose: string,
  command: (action: string) => void,
  paused: boolean,
  live: {
    cue: string | null
    score: number | null
    guardrails: string[]
    enabled: boolean
    side: string
    locked: boolean
    detected: Language
    onDetectedLanguage: (l: Language) => void
    guided?: Guided
  },
  context?: AudioContext,
) {
  const [state, setState] = useState('Idle'),
    [reply, setReply] = useState<Reply>(),
    [transcript, setTranscript] = useState(''),
    [message, setMessage] = useState(''),
    // Dialogue view: true from the moment speech is captured until the reply
    // has been shown for DIALOGUE_HOLD_MS after playback ends.
    [dialogue, setDialogue] = useState(false)
  // Recent conversation (last 6 messages / 3 turns) for natural follow-ups.
  const turns = useRef<Turn[]>([])
  const latest = useRef({ language, pose, command, paused, live })
  latest.current = { language, pose, command, paused, live }
  const ref = useRef<{
    gate: EchoDefense
    context?: AudioContext
    vad?: Awaited<ReturnType<typeof createVad>>
    source?: AudioBufferSourceNode
    busy?: boolean
    turn?: number
    ending?: boolean
    speaking?: boolean
    closed?: boolean
    // True while the audio playing is a live conversation reply (coach + TTS).
    conversation?: boolean
    dialogueTimer?: ReturnType<typeof setTimeout>
  }>({ gate: new EchoDefense(), context })
  const audio = ref.current,
    gate = audio.gate
  function clearDialogueLater(ms: number) {
    clearTimeout(audio.dialogueTimer)
    audio.dialogueTimer = setTimeout(() => {
      if (audio.closed || audio.conversation || audio.turn !== undefined) return
      setDialogue(false)
      setReply(undefined)
      setTranscript('')
    }, ms)
  }
  function resume(epoch: number) {
    setTimeout(() => {
      if (!audio.closed && gate.open(epoch, performance.now())) {
        void audio.vad?.start().catch(() => setState('Idle'))
        setState(audio.vad ? 'Listening' : 'Idle')
      }
    }, 470)
  }
  function interrupt(gesture = false) {
    const wasPlaying = !!audio.source
    audio.source?.stop()
    audio.source = undefined
    audio.turn = undefined
    audio.speaking = false
    // Stopping a reply mid-way (barge-in) starts a short follow-up window too.
    if (wasPlaying) conversationEnded()
    gate.interrupt(performance.now())
    setReply(undefined)
    setState(gesture ? 'Gesture-Barge-In' : 'Idle')
    resume(gate.playbackEpoch)
    if (gesture) void eventCue('listening')
  }
  async function play(buffer: AudioBuffer, text: string) {
    const context = audio.context!
    const epoch = gate.start(text)
    try {
      await audio.vad?.pause()
      if (epoch !== gate.playbackEpoch || audio.closed) return
      // Browsers can suspend the AudioContext (tab switch, iOS interruptions);
      // resume it right before playback so speech never stays silent.
      if (context.state === 'suspended') await context.resume().catch(() => {})
      if (epoch !== gate.playbackEpoch || audio.closed) return
      const source = (audio.source = context.createBufferSource())
      source.buffer = buffer
      source.connect(context.destination)
      source.onended = () => {
        if (epoch !== gate.playbackEpoch) return
        audio.source = undefined
        conversationEnded()
        gate.finish(epoch, performance.now())
        if (audio.closed) void context.close().catch(() => {})
        else resume(epoch)
      }
      source.start()
      setState('Coaching')
    } catch {
      if (epoch === gate.playbackEpoch) interrupt()
    }
  }
  const cueLanguage =
    language === 'unknown'
      ? live.detected === 'unknown'
        ? 'en-IN'
        : live.detected
      : language
  // Speak a short line with the low-latency Bulbul v4 Flash voice (guided
  // beats that have no pre-generated studio clip, and local answers).
  async function speakLive(text: string, code: string, conversation: boolean) {
    if (!audio.context || audio.closed) return false
    const epoch = gate.playbackEpoch
    const result = await tts(text, code as Language, true)
    if (!result.audios?.length || audio.closed || epoch !== gate.playbackEpoch)
      return false
    try {
      const buffer = await audio.context.decodeAudioData(
        Uint8Array.from(atob(result.audios[0]), (c) => c.charCodeAt(0)).buffer,
      )
      if (audio.closed || epoch !== gate.playbackEpoch || audio.source) return false
      if (conversation) audio.conversation = true
      await play(buffer, text)
      return true
    } catch {
      return false
    }
  }
  async function eventCue(key: string) {
    if (!audio.context || !live.enabled) return
    // Never cut off a live conversation (or its follow-up window) with a
    // pose-complete / switch-sides chime.
    if (
      key !== 'listening' &&
      (audio.conversation ||
        audio.turn !== undefined ||
        performance.now() < history.current.quietUntil)
    )
      return
    if (key !== 'listening') interrupt()
    const epoch = gate.playbackEpoch
    await playCue(audio.context, cueLanguage, key, async (buffer, text) => {
      if (audio.closed || epoch !== gate.playbackEpoch) return
      audio.ending = key === 'session_complete'
      await play(buffer, text)
    }).catch(() => {})
  }
  const history = useRef({
    last: -Infinity,
    times: new Map<string, number>(),
    spoken: new Set<string>(),
    // Automatic posture cues stay silent until this time (after a conversation).
    quietUntil: -Infinity,
  })
  // After a conversation reply finishes, give the user ~8 s to ask a follow-up
  // before automatic posture cues resume.
  function conversationEnded() {
    if (!audio.conversation) return
    audio.conversation = false
    history.current.quietUntil = performance.now() + CONVERSATION_QUIET_MS
    clearDialogueLater(DIALOGUE_HOLD_MS)
  }
  // ---- 4-beat guided voice: one calm line per beat, never nagging. ----
  const beat = live.guided?.beat
  const beatKey = beat ? beat.speak ?? '' : ''
  useEffect(() => {
    const g = latest.current.live.guided
    if (!live.enabled || paused || !g || !beatKey) return
    const h = history.current
    let cancelled = false
    const timer = setInterval(async () => {
      const now = performance.now(),
        epoch = gate.playbackEpoch
      const cur = latest.current.live.guided
      if (!cur) return
      const b = cur.beat
      if (
        !b.speak ||
        now < h.quietUntil ||
        !audio.context ||
        audio.busy ||
        audio.turn !== undefined ||
        audio.speaking ||
        !!audio.source ||
        !gate.open(epoch, now)
      )
        return
      const id = latest.current.live.side + ':' + b.speak + (b.speak === 'correction' ? ':' + b.cueKey : '')
      if (h.spoken.has(id)) return
      // Corrections keep the old global spacing so two never stack.
      if (b.speak === 'correction' && now - h.last < 6000) return
      const mark = () => {
        h.spoken.add(id)
        h.last = performance.now()
      }
      if (b.speak === 'correction' && b.cueKey) {
        await playCue(audio.context, cueLanguage, b.cueKey, async (buffer, text) => {
          const time = performance.now()
          if (
            cancelled ||
            audio.closed ||
            audio.turn !== undefined ||
            audio.speaking ||
            !!audio.source ||
            time < h.quietUntil ||
            !gate.open(epoch, time)
          )
            return
          mark()
          await play(buffer, text)
        }).catch(() => {})
        return
      }
      const line =
        b.speak === 'setup'
          ? cur.setup
          : b.speak === 'breath'
            ? cur.breath
            : b.speak === 'release'
              ? cur.release
              : ''
      if (!line || cueLanguage !== 'en-IN') {
        // Non-English guided beats stay visual unless a studio clip exists.
        if (b.speak !== 'correction') h.spoken.add(id)
        return
      }
      if (cancelled) return
      mark()
      await speakLive(line, cueLanguage, false)
    }, 250)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [beatKey, live.side, live.enabled, paused, cueLanguage])
  function unlock() {
    if (window.AudioContext) {
      audio.context ??= new AudioContext()
      void audio.context.resume().catch(() => {})
    }
  }
  function remember(user: string, answer: Reply) {
    turns.current = [
      ...turns.current,
      { role: 'user' as const, content: user },
      {
        role: 'assistant' as const,
        content: JSON.stringify({
          speech_text: answer.speech_text,
          caption_text: answer.caption_text,
          language_code: answer.language_code,
          action: answer.action,
        }),
      },
    ].slice(-6)
  }
  async function talk() {
    if (audio.source && !audio.vad) interrupt()
    if (audio.vad) {
      interrupt()
      return
    }
    if (audio.busy) return
    audio.busy = true
    try {
      unlock()
      const { createVad } = await import('./vad')
      if (audio.closed || !audio.context) return
      let captured = -1
      const vad = await createVad(
        audio.context,
        () => {
          audio.speaking = true
          captured = gate.open(gate.playbackEpoch, performance.now())
            ? gate.playbackEpoch
            : -1
        },
        async (blob) => {
          audio.speaking = false
          const epoch = captured
          if (!gate.open(epoch, performance.now()) || audio.closed) return
          if (audio.turn !== undefined) return
          audio.turn = epoch
          try {
            const { language, pose } = latest.current
            const r = await stt(blob, language)
            if (audio.closed || !gate.open(epoch, performance.now())) return
            if (r.offline) {
              setMessage('Voice is offline · Follow the on-screen cues')
              return
            }
            if (!gate.accept(r.transcript, epoch, performance.now())) return
            setTranscript(r.transcript)
            setState('Thinking')
            const code =
              language === 'unknown'
                ? Object.hasOwn(languages, r.language_code) &&
                  r.language_code !== 'unknown'
                  ? r.language_code
                  : 'en-IN'
                : language
            if (language === 'unknown')
              latest.current.live.onDetectedLanguage(code)
            // Capture the live session snapshot atomically, right now.
            const snap = latest.current.live.guided?.snapshot()
            const intent = snap ? localIntent(r.transcript, snap) : localCommandOnly(r.transcript)
            if (intent?.kind === 'command') {
              latest.current.command(intent.action)
              const g = latest.current.live.guided
              const line =
                intent.action === 'hold longer'
                  ? 'Sure, ten more seconds. Stay with your breath.'
                  : intent.action === 'easier' && g
                    ? 'Of course. ' + g.modification
                    : ''
              if (line) {
                const answer: Reply = {
                  language_code: code,
                  speech_text: line,
                  caption_text: line,
                  action: intent.action,
                }
                clearTimeout(audio.dialogueTimer)
                setDialogue(true)
                setReply(answer)
                audio.turn = undefined
                const spoke = await speakLive(line, code, true)
                if (!spoke) clearDialogueLater(DIALOGUE_HOLD_MS)
              } else {
                setState(audio.vad ? 'Listening' : 'Idle')
              }
              return
            }
            if (intent?.kind === 'answer') {
              const answer: Reply = {
                language_code: 'en-IN',
                speech_text: intent.text,
                caption_text: intent.text,
                action: 'none',
              }
              clearTimeout(audio.dialogueTimer)
              setDialogue(true)
              setReply(answer)
              remember(r.transcript, answer)
              audio.turn = undefined
              const spoke = await speakLive(intent.text, code === 'en-IN' ? 'en-IN' : code, true)
              if (!spoke) clearDialogueLater(DIALOGUE_HOLD_MS)
              setState((s) => (s === 'Thinking' ? (audio.vad ? 'Listening' : 'Idle') : s))
              return
            }

            clearTimeout(audio.dialogueTimer)
            setDialogue(true)
            const answer = await coach(
              r.transcript,
              code,
              pose,
              {
                cue: snap?.cue ?? latest.current.live.cue,
                score: snap?.score ?? latest.current.live.score,
                guardrails: latest.current.live.guardrails,
                session: snap as unknown as Record<string, unknown> | undefined,
              },
              turns.current,
            )
            if (audio.closed || epoch !== gate.playbackEpoch) return
            // Drop a reply that belongs to a pose/side the user already left.
            const nowSnap = latest.current.live.guided?.snapshot()
            if (snap && nowSnap && nowSnap.revision !== snap.revision && answer.action === 'none')
              return
            if (!answer.offline && answer.speech_text)
              remember(r.transcript, answer)
            if (answer.action !== 'none') latest.current.command(answer.action)
            if (latest.current.paused && answer.action === 'none') return
            setReply(answer)
            if (answer.offline) {
              clearDialogueLater(DIALOGUE_HOLD_MS)
              return
            }
            // The coach may answer in a language the user explicitly asked for.
            const spoken = Object.hasOwn(languages, answer.language_code) &&
              answer.language_code !== 'unknown'
              ? answer.language_code
              : code
            // Live conversational replies use the faster Bulbul v4 Flash voice.
            const result = await tts(answer.speech_text, spoken, true)
            if (
              !result.audios?.length ||
              audio.closed ||
              epoch !== gate.playbackEpoch
            ) {
              clearDialogueLater(DIALOGUE_HOLD_MS)
              return
            }
            try {
              const context = audio.context!
              const buffer = await context.decodeAudioData(
                Uint8Array.from(atob(result.audios[0]), (c) => c.charCodeAt(0))
                  .buffer,
              )
              if (audio.closed || epoch !== gate.playbackEpoch) return
              audio.conversation = true
              await play(buffer, answer.speech_text)
            } catch {
              interrupt()
            }
          } finally {
            if (audio.turn === epoch) audio.turn = undefined
            setState((s) =>
              s === 'Thinking' ? (audio.vad ? 'Listening' : 'Idle') : s,
            )
          }
        },
        () => {
          audio.speaking = false
        },
      )
      if (audio.closed) {
        await vad.destroy()
        return
      }
      audio.vad = vad
      setState('Listening')
      setMessage('')
    } catch {
      setMessage('Microphone unavailable · Follow the on-screen cues')
    } finally {
      audio.busy = false
    }
  }
  useEffect(
    () => () => {
      audio.closed = true
      clearTimeout(audio.dialogueTimer)
      if (!audio.ending) audio.source?.stop()
      void (async () => {
        await audio.vad?.destroy()
        if (!audio.ending || !audio.source) await audio.context?.close()
      })().catch(() => {})
    },
    [],
  )
  useEffect(() => {
    // Pose/side changes stop automatic cues, but never a live conversation.
    if (audio.conversation || audio.turn !== undefined) return
    if (paused || audio.source || audio.vad || audio.busy) interrupt()
  }, [paused, pose, live.enabled, live.side])
  return { state, reply, transcript, message, dialogue, talk, interrupt, unlock, eventCue }
}

function localCommandOnly(transcript: string) {
  const action = transcript
    .toLowerCase()
    .replace(/[^a-z ]/g, '')
    .trim()
  return ['pause', 'resume', 'skip', 'next', 'repeat', 'stop', 'flip'].includes(action)
    ? ({ kind: 'command', action } as const)
    : null
}
