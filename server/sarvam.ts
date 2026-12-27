import { languages } from '../src/catalog.js'
export function language(value: unknown, target?: 'stt') {
  // Saaras REST uses "unknown". The WebSocket spelling "auto" must never
  // leave the REST handler, or be interpreted as the English fallback.
  if (
    target === 'stt' &&
    (value == null || (typeof value === 'string' && /^(unknown|auto|auto-detect)?$/i.test(value.trim())))
  ) return 'unknown'
  if (value === 'or-IN') return 'od-IN'
  return typeof value === 'string' &&
    value !== 'unknown' &&
    Object.hasOwn(languages, value)
    ? value
    : 'en-IN'
}
export function endpoint(mock: object, run: (req: Request) => Promise<object>) {
  return async (req: Request) => {
    if (req.method !== 'POST') return new Response(null, { status: 405 })
    if (!process.env.SARVAM_API_KEY)
      return Response.json({
        ...mock,
        offline: true,
        message: 'Sarvam API key not configured — running offline demo mode',
      })
    try {
      const result = await run(req)
      return result instanceof Response ? result : Response.json(result)
    } catch {
      return Response.json(
        { message: 'Coaching service unavailable' },
        { status: 502 },
      )
    }
  }
}
export async function raw(
  path: string,
  data?: FormData | object,
  signal = AbortSignal.timeout(20000),
) {
  const form = data instanceof FormData
  const response = await fetch('https://api.sarvam.ai' + path, {
    method: data ? 'POST' : 'GET',
    headers: {
      'api-subscription-key': process.env.SARVAM_API_KEY!,
      ...(!form && data ? { 'Content-Type': 'application/json' } : {}),
    },
    body: form ? data : JSON.stringify(data),
    signal,
  })
  if (!response.ok) throw Error('Sarvam request failed')
  return response
}
export async function sarvam(...args: Parameters<typeof raw>) {
  return (await raw(...args)).json()
}
export type Turn = { role: 'user' | 'assistant'; content: string }
// Keep at most the last 6 messages (3 turns) of prior conversation, sanitized.
export function sanitizeHistory(value: unknown): Turn[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(
      (m): m is Turn =>
        !!m &&
        typeof m === 'object' &&
        ['user', 'assistant'].includes((m as Turn).role) &&
        typeof (m as Turn).content === 'string' &&
        !!(m as Turn).content.trim(),
    )
    .map((m) => ({
      role: m.role,
      // Earlier coach replies were JSON. If a plain-text assistant turn is sent,
      // the model imitates it and stops returning JSON, so wrap it back up.
      content:
        m.role === 'assistant' && !m.content.trim().startsWith('{')
          ? JSON.stringify({
              speech_text: m.content.slice(0, 600),
              caption_text: m.content.slice(0, 600),
              action: 'none',
            })
          : m.content.slice(0, 900),
    }))
    .slice(-6)
}
export async function chat(
  system: string,
  input: object,
  signal?: AbortSignal,
  history: Turn[] = [],
  plainTextFallback = false,
  temperature = 0.2,
) {
  const result = await sarvam(
    '/v2/chat/completions',
    {
      model: 'sarvam-105b-conversations',
      temperature,
      max_tokens: 300,
      messages: [
        { role: 'system', content: system },
        ...history,
        { role: 'user', content: JSON.stringify(input) },
      ],
    },
    signal,
  )
  const content: string = result.choices[0].message.content
  const start = content.indexOf('{')
  for (
    let end = content.indexOf('}', start);
    start >= 0 && end >= 0;
    end = content.indexOf('}', end + 1)
  ) {
    try {
      return JSON.parse(content.slice(start, end + 1))
    } catch {
      /* nested object */
    }
  }
  // With conversation history the model sometimes answers in plain prose
  // instead of JSON. For coaching, use that prose rather than failing.
  const prose = content.replace(/```w*|[`*#]/g, '').trim()
  if (
    plainTextFallback &&
    prose &&
    prose.length <= 500 &&
    !prose.startsWith('{') &&
    !/<[^>]+>/.test(prose)
  )
    return { speech_text: prose, caption_text: prose, action: 'none' }
  throw Error('Invalid reply')
}
