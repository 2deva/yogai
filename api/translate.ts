import { documentLanguage } from '../server/noteLanguage.js'
import { languages } from '../src/catalog.js'

export const config = { runtime: 'edge' }

// Sarvam translates one input per request and allows roughly 60 requests a
// minute. Home sends up to 16 lines per request, so translating every line on
// its own exhausts that budget within one language switch. Lines are joined
// with a "#" separator line, which Sarvam usually keeps in place, and split
// again. A few languages sometimes drop the separator; those lines are then
// translated one by one, a few at a time.
const separator = '\n#\n'
// Joined batches of longer catalog lines can take well over 10 seconds.
const requestTimeout = 20000
const fallbackConcurrency = 4

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function upstream(input: string, options: object) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch('https://api.sarvam.ai/translate', {
      method: 'POST',
      headers: {
        'api-subscription-key': process.env.SARVAM_API_KEY!,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...options, input }),
      signal: AbortSignal.timeout(requestTimeout),
    })
    // A short pause lets a brief burst clear; a longer limit falls back.
    if (response.status !== 429 || attempt >= 2) {
      if (!response.ok) throw Error('Sarvam request failed')
      const { translated_text } = await response.json()
      return typeof translated_text === 'string' && translated_text.trim() ? translated_text.trim() : null
    }
    await pause(800 * (attempt + 1))
  }
}

function splitJoined(text: string | null, count: number) {
  if (!text) return null
  const parts = text.split(/\s*#\s*/).map(part => part.trim())
  return parts.length === count && parts.every(Boolean) ? parts : null
}

// The English interface uses "comfort", which can mean consolation to a
// translator. Send a clearer meaning for every target language.
const clearerEnglish = new Map<string, string>([
  ['Comfort note', 'Note about pain or injury'],
  ['Clear note', 'Remove this note'],
  ['Comfort preferences only, not a medical assessment.', 'These are only adjustments for pain or injury. This is not a medical assessment.'],
])

export default async function translate(req: Request) {
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  const body = await req.json().catch(() => null)
  const texts: unknown = body?.texts
  const target = documentLanguage(body?.target_language_code)
  const hint = body?.source_language_code ?? 'auto'
  const source = documentLanguage(hint)
  // Bound the number of upstream requests before starting any work.
  if (target === 'auto' || (source === 'auto' && hint !== 'auto') ||
      !Array.isArray(texts) || !texts.length || texts.length > 16 ||
      !texts.every((text): text is string => typeof text === 'string'))
    return Response.json({ message: 'Check the recap text and languages.' }, { status: 400 })

  const result = (lines: string[], fallback: boolean) =>
    Response.json({ texts: lines, target_language_code: target, fallback })
  if (source === target) return result(texts, false)
  if (!process.env.SARVAM_API_KEY) return result(texts, true)

  const core = Object.hasOwn(languages, target) && (source === 'auto' || Object.hasOwn(languages, source))
  const options = {
    source_language_code: !core && source === 'auto' ? 'en-IN' : source,
    target_language_code: target,
    model: core ? 'mayura:v1' : 'sarvam-translate:v1',
    mode: 'formal',
    speaker_gender: 'Male',
  }
  const limit = core ? 1000 : 2000
  const translated = [...texts]
  const inputs = source === 'en-IN' || source === 'auto'
    ? texts.map(text => clearerEnglish.get(text) ?? text)
    : texts
  let fallback = false

  const single = async (index: number) => {
    try {
      const text = await upstream(inputs[index], options)
      if (text) {
        translated[index] = text
        return
      }
    } catch {
      // Preserve the corresponding original line and the order of the rest.
    }
    fallback = true
  }

  const individually = async (indexes: number[]) => {
    let next = 0
    await Promise.all(Array.from({ length: Math.min(fallbackConcurrency, indexes.length) }, async () => {
      while (next < indexes.length) await single(indexes[next++])
    }))
  }

  const joinable: number[] = []
  const alone: number[] = []
  inputs.forEach((text, index) => {
    if (!text.trim()) return
    if (text.length > limit) fallback = true
    else if (text.includes('#') || /\n/.test(text)) alone.push(index)
    else joinable.push(index)
  })

  // Keep each joined request within the model's input limit.
  const batches: number[][] = []
  for (const index of joinable) {
    const batch = batches.at(-1)
    if (batch && [...batch, index].map(i => inputs[i]).join(separator).length <= limit) batch.push(index)
    else batches.push([index])
  }

  for (const batch of batches) {
    if (batch.length === 1) {
      await single(batch[0])
      continue
    }
    const joined = batch.map(index => inputs[index]).join(separator)
    let parts: string[] | null = null
    if (joined.length <= limit) {
      try {
        parts = splitJoined(await upstream(joined, options), batch.length)
      } catch {
        // Fall back to translating this batch one line at a time.
      }
    }
    if (parts) parts.forEach((part, i) => { translated[batch[i]] = part })
    else await individually(batch)
  }
  await individually(alone)
  return result(translated, fallback)
}
