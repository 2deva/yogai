import { endpoint, language, raw, sarvam } from '../server/sarvam.js'
const speakers: Record<string, string> = {
  'en-IN': 'simran_en_customer',
  'hi-IN': 'aparna_hi_customer',
  'te-IN': 'kavitha_te_conversation',
  'ta-IN': 'gokul_ta_narration',
  'kn-IN': 'chaitra_kn_conversation',
  'bn-IN': 'roopa_bn_conversational',
  'mr-IN': 'ishita_mr_conversational',
  'gu-IN': 'bhavik_gu_conversation',
  'pa-IN': 'anand_pa_conversation',
  'ml-IN': 'simran_en_customer',
  'od-IN': 'simran_en_customer',
}
const flash = 'bulbul:v4-flash'
const pro = 'bulbul:v4-pro'
// fast: true (or mode: 'live') picks the low-latency Bulbul v4 Flash voice for
// live conversational replies. Studio / pre-generated cues keep Bulbul v4 Pro.
export function ttsModels(input: { fast?: unknown; mode?: unknown; model?: unknown }) {
  const live = input.fast === true || input.mode === 'live'
  if (live) return [flash, pro]
  if (input.model === flash) return [flash]
  return [pro, flash]
}
export default endpoint({ audios: [] }, async (req) => {
  const input = await req.json()
  const { text } = input
  if (typeof text !== 'string' || !text.trim() || text.length > 500)
    return new Response(null, { status: 400 })
  const code = language(input.language_code)
  const signal = AbortSignal.timeout(25000)
  for (const model of ttsModels(input)) {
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
