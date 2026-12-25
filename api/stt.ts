import { endpoint, language, sarvam } from '../server/sarvam.js'
import { poses } from '../src/catalog.js'
export default endpoint(
  { transcript: '', language_code: 'en-IN' },
  async (req) => {
    const input = await req.formData(),
      data = new FormData()
    const file = input.get('file')
    if (!(file instanceof File)) throw Error()
    data.set('file', file)
    data.set('model', 'saaras:v4')
    data.set('mode', 'transcribe')
    const code = input.get('language_code')
    data.set(
      'language_code',
      !code || code === 'unknown' || code === 'Auto-detect'
        ? 'unknown'
        : language(code),
    )
    data.set('keyterms', JSON.stringify(poses.map((p) => p.sanskrit)))
    const result = await sarvam('/speech-to-text', data)
    return {
      transcript: result.transcript,
      detected_language_code: result.language_code ?? null,
      language_probability: result.language_probability ?? null,
      language_code: language(result.language_code),
    }
  },
)
export const config = { runtime: 'edge' }
