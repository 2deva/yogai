import { endpoint, sarvam } from '../server/sarvam.js'
import { documentLanguage } from '../server/noteLanguage.js'
import { poses } from '../src/catalog.js'

export const config = { runtime: 'edge' }

const vocabulary = [
  'yoga', 'asana', 'physiotherapy', 'knee pain', 'lower back', 'neck pain',
  'shoulder pain', 'overhead', 'vertigo', 'dizziness', 'balance', 'chair support',
]

export default endpoint({ text: '', transcript: '', language_code: 'auto', degraded: null }, async req => {
  const input = await req.formData().catch(() => null)
  const file = input?.get('file')
  const purpose = input?.get('purpose') ?? 'comfort'
  if (!(file instanceof Blob) || !file.size || (purpose !== 'comfort' && purpose !== 'routine'))
    return new Response(null, { status: 400 })
  const mime = file.type.split(';')[0].trim().toLowerCase()
  if (file.type && !mime.startsWith('audio/') &&
      !['application/octet-stream', 'application/ogg', 'video/webm', 'video/mp4'].includes(mime))
    return new Response(null, { status: 400 })
  if (file.size > 8 * 1024 * 1024) return new Response(null, { status: 413 })
  const language = documentLanguage(input?.get('language_code'))
  const data = new FormData()
  data.set('file', file)
  data.set('model', 'dictate-v1')
  data.set('language_code', language === 'od-IN' ? 'or-IN' : language)
  data.set('style', JSON.stringify({ preset: 'clean' }))
  const words = purpose === 'routine' ? [...vocabulary, ...poses.map(pose => pose.sanskrit)] : vocabulary
  data.set('vocabulary', JSON.stringify(words.map(word => ({ word }))))
  const result = await sarvam('/v2/dictate', data, AbortSignal.any([req.signal, AbortSignal.timeout(15000)]))
  const transcript = typeof result.transcript === 'string' ? result.transcript : ''
  const degraded = result.degraded ?? null
  const text = degraded !== null ? transcript : typeof result.text === 'string' ? result.text : ''
  return { text, transcript, language_code: documentLanguage(result.language_code ?? language), degraded }
})
