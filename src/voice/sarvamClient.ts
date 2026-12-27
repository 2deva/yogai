import type { Language } from '../catalog'
import type { NoteScanResult } from '../engine/noteTypes'
import { coachLanguage } from '../engine/coachLanguage'
import type { SessionClockContext } from '../engine/coaching'
import type { practiceSummary } from '../practiceHistory'
export type Reply = {
  language_code: Language
  speech_text: string
  caption_text: string
  action: string
}
type Result<T> = T & { offline?: boolean }
async function post<T>(
  path: string,
  data: FormData | object,
  fallback: T,
  signal?: AbortSignal,
  background = false,
  audioResult?: (audio: Response) => Result<T>,
): Promise<Result<T>> {
  signal?.throwIfAborted()
  try {
    const form = data instanceof FormData
    const timeout = AbortSignal.timeout(30000)
    const res = await fetch('/api/' + path, {
      method: 'POST',
      priority: background ? 'low' : 'auto',
      headers: form ? {} : {
        'Content-Type': 'application/json',
        ...(audioResult && { Accept: 'audio/mpeg, application/json' }),
      },
      body: form ? data : JSON.stringify(data),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    const type = res.headers.get('content-type')
    if (res.ok && audioResult && type?.includes('audio/mpeg')) {
      signal?.throwIfAborted()
      return audioResult(res)
    }
    if (res.ok && type?.includes('application/json')) {
      const result = await res.json()
      signal?.throwIfAborted()
      if (result && !result.offline) return result
    }
  } catch {
    signal?.throwIfAborted()
    /* Local practice remains available. */
  }
  return { ...fallback, offline: true }
}
function upload(file: Blob, language: Language) {
  const data = new FormData()
  data.set('file', file, file instanceof File ? file.name : 'voice.wav')
  data.set('language_code', language)
  return data
}
export const vision = (file: File, language: Language) =>
  post<NoteScanResult>('vision', upload(file, language), {
    tags: [] as string[],
    guardrails: [] as string[],
    summary: '',
    disclaimer: '',
  })
export const stt = (file: Blob, language: Language, signal?: AbortSignal) =>
  post<{ transcript: string; language_code: Language; detected_language_code?: string | null }>('stt', upload(file, language), {
    transcript: '',
    language_code: language,
  }, signal)
export type Turn = { role: 'user' | 'assistant'; content: string }
export type CoachSession = SessionClockContext & {
  lastInstruction?: string
  recentSessions: ReturnType<typeof practiceSummary>
}
// Keep aliases for local answers and older clients out of new requests.
// Explicitly select data so adding a new camera field can't leak it to chat.
const contextFields = [
  'pose', 'sanskrit', 'side', 'phase', 'beat', 'elapsedSec', 'remainingSec', 'targetSec', 'alignedSeconds',
  'poseIndex', 'totalPoses', 'completedPoses', 'sessionElapsedSec', 'nextPose', 'nextSide', 'howToSteps',
  'alignmentScore', 'topIssue', 'framing', 'partial', 'paused', 'easier', 'guardrails', 'adaptationReason',
  'lastInstruction', 'recentForm', 'correctionsFixed', 'flow', 'sessionScope', 'sessionAlignment', 'recentSessions',
] as const satisfies readonly (keyof CoachSession)[]
function coachContext(s: CoachSession) {
  return Object.fromEntries(contextFields.map(key => [key, s[key]]))
}
export const coach = (
  text: string,
  language_code: Language,
  session: CoachSession,
  history: Turn[] = [],
  signal?: AbortSignal,
) =>
  post<Reply>(
    'coach',
    { text, language_code, session: coachContext(session), history: history.slice(-6) },
    {
      language_code,
      speech_text: '',
      caption_text: coachLanguage(language_code).retry,
      action: 'none',
    },
    signal,
  )
export type SpeechMode = 'live' | 'guided' | 'cue'
export const tts = (
  text: string, language_code: Language, mode: SpeechMode, signal?: AbortSignal, background = false, restOnly = false,
) =>
  post<{ audios: string[]; audio?: Response }>(
    'tts',
    { text, language_code, model: 'bulbul:v4-pro', mode, ...(restOnly && { transport: 'rest' }) },
    { audios: [] as string[] },
    signal, background, audio => ({ audio, audios: [] }),
  )
