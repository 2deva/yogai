import { languages, type Language } from '../catalog'
import { practiceSummary } from '../practiceHistory'
import { coachLanguage } from '../engine/coachLanguage'
import { checkedAnswer, reviewedAnswers } from '../engine/coachReply'
import { commandReply, localIntent, type SessionSnapshot } from '../engine/coaching'
import { acceptsFallbackAction } from '../engine/commands'
import type { Playback, Ticket } from './playback'
import { coach, stt, type Reply, type Turn } from './sarvamClient'
import { cachedSpeech, decodedSpeech, playReply } from './speechAudio'

export const REPLY_DEADLINE_MS = 9000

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

export type ConversationView = {
  language: Language
  onDetectedLanguage: (language: Language) => void
  snapshot: (language: Language) => SessionSnapshot
}

type Conversation = {
  view: () => { language: Language; live: ConversationView }
  context?: AudioContext
  history: Turn[]
  lastInstruction?: string
  heard: (transcript: string) => void
  reply: (answer: Reply, transcript?: string) => void
  command: (action: string) => void
  started: () => void
  ended: () => void
}

// One budget from the end of the utterance through audio startup. The
// playback owner separately guards the duration once sound actually starts.
export async function respondToSpeech(player: Playback, ticket: Ticket, blob: Blob, turn: Conversation) {
  if (!player.owns(ticket)) return
  const { context } = turn
  const initial = turn.view()
  let code = guidanceLanguage(initial.language, initial.live.language)
  let shown: Reply | undefined
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), REPLY_DEADLINE_MS)
  const signal = AbortSignal.any([ticket.signal, deadline.signal])

  async function respond() {
    const r = await stt(blob, initial.language, signal)
    signal.throwIfAborted()
    if (r.offline || !r.transcript?.trim()) throw Error('Transcription unavailable')
    if (!player.accept(ticket, r.transcript)) return
    turn.heard(r.transcript)
    const { language: selected, live } = turn.view()
    const detected = r.detected_language_code === undefined ? r.language_code : r.detected_language_code
    code = guidanceLanguage(selected, live.language, detected)
    if (selected === 'unknown' && (detected === 'or-IN' || supported(detected, 'unknown') !== 'unknown'))
      live.onDetectedLanguage(code)
    const snap = live.snapshot(code)
    let intent = localIntent(r.transcript, snap, code)
    let answer: Reply | undefined
    if (!intent) {
      const result = await coach(r.transcript, code, {
        ...snap, lastInstruction: turn.lastInstruction, recentSessions: practiceSummary(),
      }, turn.history, signal)
      signal.throwIfAborted()
      if (result.offline) throw Error('Coaching unavailable')
      // Older servers may include an action suggested by conversational
      // text. Only an independently confirmed command may change practice.
      if (result.commandConfirmed === true && acceptsFallbackAction(result.action, r.transcript))
        intent = { kind: 'command', action: result.action }
      else {
        // A reply can outlive the variation it was generated for. Recheck
        // the full line against the live limits before captions or synthesis.
        const language = supported(result.language_code, code)
        if (language === 'unknown') throw Error('Unsupported reply language')
        const reviewed = reviewedAnswers(language, turn.view().live.snapshot(language))
        const line = reviewed ? checkedAnswer(language, reviewed, result.speech_text, result.caption_text) : result
        answer = { ...line, language_code: language, action: 'none' }
      }
    }
    if (intent) {
      const action = intent.kind === 'command' ? intent.action : 'none'
      const line = intent.kind === 'answer' ? intent.text : commandReply(action, code, snap)
      if (action !== 'none') turn.command(action)
      if (!line) return
      answer = { language_code: code, speech_text: line, caption_text: line, action }
    }
    if (!answer?.speech_text?.trim()) throw Error('Coaching unavailable')
    // A command such as "next" can synchronously end this turn.
    signal.throwIfAborted()
    code = supported(answer.language_code, code)
    shown = answer
    turn.reply(answer, r.transcript)
    if (!context || snap.phase === 'settling') return
    const text = answer.speech_text
    // A local alignment answer or a reply about a current form issue
    // may itself be a safety instruction. Decode it before speaking.
    const allowStreaming = !intent && !snap.topIssue
    const started = intent?.kind === 'command'
      ? await player.play(ticket, context, await cachedSpeech(context, code, text, signal), text, turn.ended, () => !signal.aborted)
      : await playReply(player, ticket, context, code, text, signal, turn.ended, allowStreaming)
    if (!started) throw Error('Playback unavailable')
  }

  try {
    // Decoding and AudioContext.resume() can hang even after fetch was aborted.
    const cancelled = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
    await Promise.race([respond(), cancelled])
  } catch {
    if (!player.owns(ticket)) return
    const copy = coachLanguage(code)
    const caption = shown ? copy.textOnly + ' ' + shown.speech_text : copy.retry
    const audio = shown ? undefined : decodedSpeech(code, copy.retry)
    shown = { language_code: code, speech_text: '', caption_text: caption, action: 'none' }
    turn.reply(shown)
    // Use only ready audio here. A failed request must not trigger a new one.
    if (audio && context?.state === 'running' && ticket.token.phase !== 'settling')
      await player.play(ticket, context, audio, caption, turn.ended).catch(() => false)
  } finally {
    clearTimeout(timer)
    if (player.owns(ticket)) {
      if (player.playing) turn.started()
      else player.finish(ticket, !!shown)
    }
  }
}
