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
  // MP3 bytes can arrive during synthesis. Web Audio still needs a complete
  // clip to decode and budget its playback against the remaining hold.
  const encoded = result.audios?.[0]
  const bytes = result.audio ?? (encoded && Uint8Array.from(atob(encoded), c => c.charCodeAt(0)).buffer)
  if (!bytes || !bytes.byteLength) throw Error('Speech unavailable')
  const buffer = await context.decodeAudioData(bytes)
  signal?.throwIfAborted()
  return buffer
}

// Share decoded guidance across poses. In-flight work shares a cancellation
// signal, including when a background request is promoted to a spoken line.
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

const speechKey = (language: Language, text: string) => language + '\n' + text

// Recovery must never start another network request after the turn deadline.
export function decodedSpeech(language: Language, text: string) {
  return decoded.get(speechKey(language, text))
}

// Personal answers go straight to synthesize and are never cached.
export function cachedSpeech(context: AudioContext, language: Language, text: string, signal?: AbortSignal, background = false) {
  return cachedBuffer(speechKey(language, text), signal, () =>
    synthesize(context, language, text, false, signal, background),
  )
}
