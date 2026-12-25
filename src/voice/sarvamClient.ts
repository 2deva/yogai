import type { Language } from '../catalog'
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
): Promise<Result<T>> {
  try {
    const form = data instanceof FormData
    const res = await fetch('/api/' + path, {
      method: 'POST',
      headers: form ? {} : { 'Content-Type': 'application/json' },
      body: form ? data : JSON.stringify(data),
      signal: AbortSignal.timeout(30000),
    })
    if (res.ok && res.headers.get('content-type')?.includes('application/json'))
      return await res.json()
  } catch {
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
  post('vision', upload(file, language), {
    tags: [] as string[],
    guardrails: [] as string[],
    summary: '',
    disclaimer: '',
  })
export const stt = (file: Blob, language: Language) =>
  post('stt', upload(file, language), {
    transcript: '',
    language_code: language,
  })
export type Turn = { role: 'user' | 'assistant'; content: string }
// Live session snapshot sent with every coaching turn.
export type CoachSession = Record<string, unknown>
export const coach = (
  text: string,
  language_code: Language,
  pose: string,
  details: {
    cue: string | null
    score: number | null
    guardrails: string[]
    session?: CoachSession
  },
  history: Turn[] = [],
) =>
  post<Reply>(
    'coach',
    { text, language_code, pose, ...details, history: history.slice(-6) },
    {
      language_code,
      speech_text: '',
      caption_text: 'Breathe slowly and move at your own pace.',
      action: 'none',
    },
  )
// fast = true uses Bulbul v4 Flash for live conversational replies.
export const tts = (text: string, language_code: Language, fast = false) =>
  post(
    'tts',
    fast
      ? { text, language_code, fast: true, mode: 'live' }
      : { text, language_code, model: 'bulbul:v4-pro' },
    { audios: [] as string[] },
  )
