import type { Language } from '../catalog'
import { tts } from './sarvamClient'

export async function synthesize(
  context: AudioContext,
  language: Language,
  text: string,
  live = false,
  signal?: AbortSignal,
  background = false,
) {
  const result = await tts(text, language, live, signal, background)
  signal?.throwIfAborted()
  const encoded = result.audios?.[0]
  if (!encoded) throw Error('Speech unavailable')
  const buffer = await context.decodeAudioData(
    Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)).buffer,
  )
  signal?.throwIfAborted()
  return buffer
}

// Share decoded guidance across poses, but only share pending work within
// one ticket. A late rejection must never evict a newer request for the line.
const decoded = new Map<string, AudioBuffer>()
const pending = new Map<string, { signal?: AbortSignal; request: Promise<AudioBuffer> }>()
export function cachedBuffer(key: string, signal: AbortSignal | undefined, load: () => Promise<AudioBuffer>) {
  if (signal?.aborted) return Promise.reject(signal.reason)
  const cached = decoded.get(key)
  if (cached) return Promise.resolve(cached)
  const previous = pending.get(key)
  if (previous && previous.signal === signal) return previous.request
  const request = load().then(buffer => {
    signal?.throwIfAborted()
    decoded.set(key, buffer)
    return buffer
  }).finally(() => {
    if (pending.get(key)?.request === request) pending.delete(key)
  })
  pending.set(key, { signal, request })
  return request
}

// Personal answers go straight to synthesize and are never cached.
export function cachedSpeech(context: AudioContext, language: Language, text: string, signal?: AbortSignal, background = false) {
  return cachedBuffer(language + '\n' + text, signal, () =>
    synthesize(context, language, text, false, signal, background),
  )
}
