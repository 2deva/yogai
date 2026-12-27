import type { Language } from '../catalog'
import { tts, type SpeechMode } from './sarvamClient'
import type { Playback, Ticket } from './playback'
import { plausibleSpeech, startMp3, supportsMp3Stream } from './mp3Stream'

async function speech(
  context: AudioContext,
  language: Language,
  text: string,
  mode: SpeechMode,
  signal?: AbortSignal,
  background = false,
) {
  const result = await tts(text, language, mode, signal, background)
  signal?.throwIfAborted()
  async function decode(response: typeof result) {
    const encoded = response.audios?.[0]
    const bytes = response.audio ? await response.audio.arrayBuffer()
      : encoded && Uint8Array.from(atob(encoded), c => c.charCodeAt(0)).buffer
    signal?.throwIfAborted()
    if (!bytes || !bytes.byteLength) throw Error('Speech unavailable')
    const buffer = await context.decodeAudioData(bytes)
    signal?.throwIfAborted()
    return buffer
  }
  async function recover() {
    signal?.throwIfAborted()
    return decode(await tts(text, language, mode, signal, background, true))
  }
  async function complete() {
    try {
      const buffer = await decode(result)
      if (mode === 'live' && result.audio && !plausibleSpeech(text, buffer.duration))
        throw Error('Incomplete speech')
      return buffer
    } catch (error) {
      if (!result.audio) throw error
      return recover()
    }
  }
  return { body: result.audio?.body, complete, recover }
}

// The conductor needs a complete decoded clip to budget guidance against
// the remaining hold. Personal responses are never added to that cache.
export async function synthesize(
  context: AudioContext, language: Language, text: string, live = false, signal?: AbortSignal, background = false,
) {
  return (await speech(context, language, text, live ? 'live' : 'guided', signal, background)).complete()
}

export async function playReply(
  player: Playback, ticket: Ticket, context: AudioContext, language: Language, text: string,
  signal: AbortSignal, onEnd: () => void,
) {
  const clip = await speech(context, language, text, 'live', signal)
  signal.throwIfAborted()
  let buffer: AudioBuffer
  if (clip.body && supportsMp3Stream()) {
    try {
      const stream = await startMp3(clip.body, signal)
      signal.throwIfAborted()
      return player.playStream(ticket, context, stream, text, onEnd, clip.recover)
    } catch {
      buffer = await clip.recover()
    }
  } else {
    buffer = await clip.complete()
  }
  return player.play(ticket, context, buffer, text, onEnd, () => !signal.aborted)
}

// Share decoded guidance across poses. In-flight work shares a cancellation
// signal, including when a background request is promoted to a spoken line.
const decoded = new Map<string, AudioBuffer>()
const pending = new Map<string, { signal?: AbortSignal; request: Promise<AudioBuffer> }>()
export function cachedBuffer(key: string, signal: AbortSignal | undefined, load: () => Promise<AudioBuffer>, retain = true) {
  if (signal?.aborted) return Promise.reject(signal.reason)
  const cached = decoded.get(key)
  if (cached) return Promise.resolve(cached)
  const previous = pending.get(key)
  if (previous && previous.signal === signal) return previous.request
  const request = load().then(buffer => {
    signal?.throwIfAborted()
    if (retain) decoded.set(key, buffer)
    return buffer
  }).finally(() => {
    if (pending.get(key)?.request === request) pending.delete(key)
  })
  pending.set(key, { signal, request })
  return request
}

const speechKey = (language: Language, text: string, mode: SpeechMode = 'guided') => mode + '\n' + language + '\n' + text

// Recovery must never start another network request after the turn deadline.
export function decodedSpeech(language: Language, text: string) {
  return decoded.get(speechKey(language, text))
}

export function cachedSpeech(
  context: AudioContext, language: Language, text: string, signal?: AbortSignal, background = false,
  mode: SpeechMode = 'guided',
) {
  // A personalized remark lives in its pose entry only. Don't accumulate
  // unique lines in the shared, reusable script cache across sessions.
  return cachedBuffer(speechKey(language, text, mode), signal, async () =>
    (await speech(context, language, text, mode, signal, background)).complete(),
    mode !== 'live',
  )
}
