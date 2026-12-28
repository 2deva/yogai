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
        message: 'Live coaching is unavailable. You can still practice offline.',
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

type PrismQuestion =
  | { type: 'noul'; instructions: string }
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
type PrismAnswer =
  | { type: 'noul'; noul: number }
  | { type: 'choice'; choice: string; probabilities: Record<string, number> }

function probability(value: unknown): value is number {
  return typeof value === 'number' && value >= 0 && value <= 1
}

// An unavailable or malformed decision supplies no evidence. In particular,
// an absent probability must never be interpreted as a zero.
export async function prism(
  state: string | object,
  questions: Record<string, PrismQuestion>,
  signal: AbortSignal,
): Promise<Partial<Record<string, PrismAnswer>>> {
  if (!process.env.SARVAM_API_KEY) return {}
  const decisions: Record<string, PrismAnswer> = {}
  try {
    const { answers } = await sarvam('/v2/systemone', {
      model: 'sarvam-prism', state, questions,
    }, signal)
    for (const [id, question] of Object.entries(questions)) {
      const answer = answers?.[id]
      if (!answer || (answer.type !== undefined && answer.type !== question.type)) continue
      if (question.type === 'noul') {
        if (probability(answer.noul)) decisions[id] = { type: 'noul', noul: answer.noul }
      } else {
        const { choice, probabilities } = answer
        if (typeof choice !== 'string' || !Object.hasOwn(question.criteria, choice) ||
            !probability(probabilities?.[choice])) continue
        decisions[id] = { type: 'choice', choice, probabilities }
      }
    }
  } catch {
    return {}
  }
  return decisions
}

export type Turn = { role: 'user' | 'assistant'; content: string }
// Keep at most the last 6 messages (3 turns) of prior conversation, sanitized.
export function sanitizeHistory(value: unknown): Turn[] {
  if (!Array.isArray(value)) return []
  const turns: Turn[] = []
  for (let i = value.length - 1; i >= 0 && turns.length < 6; i--) {
    const { role, content } = value[i] ?? {}
    if (typeof content !== 'string' || !content.trim()) continue
    if (role === 'user') {
      turns.unshift({ role, content: content.slice(0, 900) })
    } else if (role === 'assistant') {
      // Keep the JSON reply format without passing through arbitrary fields,
      // past actions or truncated JSON that the model might imitate.
      let speech = content
      let caption = content
      if (content.trimStart().startsWith('{')) {
        if (content.length > 2400) continue
        try {
          const reply = JSON.parse(content)
          if (typeof reply.speech_text !== 'string' || !reply.speech_text.trim()) continue
          speech = reply.speech_text
          caption = typeof reply.caption_text === 'string' ? reply.caption_text : speech
        } catch {
          continue
        }
      }
      turns.unshift({ role, content: JSON.stringify({
        speech_text: speech.slice(0, 500), caption_text: caption.slice(0, 600), action: 'none',
      }) })
    }
  }
  return turns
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
