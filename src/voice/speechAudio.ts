import type { Language } from '../catalog'
import { tts } from './sarvamClient'

export async function synthesize(
  context: AudioContext,
  language: Language,
  text: string,
  live = false,
) {
  const result = await tts(text, language, live)
  const encoded = result.audios?.[0]
  if (!encoded) throw Error('Speech unavailable')
  return context.decodeAudioData(
    Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer,
  )
}

// Only reusable guidance goes in this cache. Keep personal answers out of it.
// A pending decode is shared too, so a prefetch never duplicates the request.
const guidance = new Map<string, Promise<AudioBuffer>>()
export function cachedSpeech(context: AudioContext, language: Language, text: string) {
  const key = language + '\n' + text
  const previous = guidance.get(key)
  if (previous) return previous
  const buffer = synthesize(context, language, text)
  guidance.set(key, buffer)
  buffer.catch(() => guidance.delete(key))
  return buffer
}
