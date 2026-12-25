import { endpoint, language, raw, sarvam } from '../server/sarvam.js'
import type { Language } from '../src/catalog.js'
const speakers: Record<Exclude<Language, 'unknown'>, string> = {
  'en-IN': 'simran_en_customer',
  'hi-IN': 'aparna_hi_customer',
  'te-IN': 'kavitha_te_conversation',
  'ta-IN': 'gokul_ta_narration',
  'kn-IN': 'chaitra_kn_conversation',
  'bn-IN': 'roopa_bn_conversational',
  'mr-IN': 'ishita_mr_conversational',
  'gu-IN': 'bhavik_gu_conversation',
  'pa-IN': 'anand_pa_conversation',
  'ml-IN': 'sreejith_ml_customer',
  // Sarvam's Odia persona IDs use "or", while TTS takes od-IN.
  'od-IN': 'ipsita_or_customer',
}
const flash = 'bulbul:v4-flash'
const pro = 'bulbul:v4-pro'
// Studio tools may explicitly request Flash. All live callers (including
// older clients sending fast=true) get Pro, with Flash only on failure.
// Bulbul v4 Pro has no Malayalam or Odia persona (live check: the native
// sreejith_ml_customer / ipsita_or_customer voices return 400 on v4-pro but
// 200 on v4-flash). Those two languages go straight to Flash so every line
// uses a native voice without a failed Pro round trip first.
const flashOnly = new Set(['ml-IN', 'od-IN'])
export function ttsModels(input: { fast?: unknown; mode?: unknown; model?: unknown }, code?: string) {
  if (code && flashOnly.has(code)) return [flash]
  if (input.model === flash && input.mode !== 'live' && input.fast !== true) return [flash]
  return [pro, flash]
}
export default endpoint({ audios: [] }, async (req) => {
  const input = await req.json()
  const { text } = input
  if (typeof text !== 'string' || !text.trim() || text.length > 500)
    return new Response(null, { status: 400 })
  const code = language(input.language_code) as keyof typeof speakers
  const signal = AbortSignal.timeout(25000)
  for (const model of ttsModels(input, code)) {
    const body = {
      text,
      language_code: code,
      model,
      speaker: speakers[code],
      enable_preprocessing: true,
      output_audio_codec: 'mp3',
    }
    try {
      const response = await raw('/text-to-speech/stream', body, signal)
      if (response.headers.get('content-type')?.includes('json')) throw Error()
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (!bytes.length) throw Error()
      let binary = ''
      for (let i = 0; i < bytes.length; i += 8192)
        binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
      return { audios: [btoa(binary)], model, codec: 'mp3' }
    } catch {
      const result = await sarvam('/text-to-speech', body, signal).catch(
        () => null,
      )
      if (result?.audios?.[0])
        return { audios: result.audios, model, codec: 'mp3' }
    }
  }
  throw Error()
})
export const config = { runtime: 'edge' }
