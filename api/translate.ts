import { documentLanguage } from '../server/noteLanguage.js'
import { sarvam } from '../server/sarvam.js'
import { languages } from '../src/catalog.js'

export const config = { runtime: 'edge' }

export default async function translate(req: Request) {
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  const body = await req.json().catch(() => null)
  const texts: unknown = body?.texts
  const target = documentLanguage(body?.target_language_code)
  const hint = body?.source_language_code ?? 'auto'
  const source = documentLanguage(hint)
  // A recap has at most ten lines. Bound the number of upstream requests
  // before starting any work, including for malformed or oversized batches.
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
    mode: core ? 'modern-colloquial' : 'formal',
    speaker_gender: 'Male',
  }
  const signal = AbortSignal.timeout(10000)
  let fallback = false
  const translated = await Promise.all(texts.map(async input => {
    if (!input.trim()) return input
    if (input.length <= (core ? 1000 : 2000)) {
      try {
        const { translated_text } = await sarvam('/translate', { ...options, input }, signal)
        if (typeof translated_text === 'string' && translated_text.trim()) return translated_text.trim()
      } catch {
        // Preserve the corresponding original line and the order of the rest.
      }
    }
    fallback = true
    return input
  }))
  return result(translated, fallback)
}
