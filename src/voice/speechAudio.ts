import type { Language } from '../catalog'
import { tts, type SpeechMode } from './sarvamClient'
import type { Playback, Ticket } from './playback'
import { completeMp3, startMp3, supportsMp3Stream } from './mp3Stream'

async function decode(context: AudioContext, response: Awaited<ReturnType<typeof tts>>, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const encoded = response.audios?.[0]
  const bytes = response.audio ? await response.audio.arrayBuffer()
    : encoded && Uint8Array.from(atob(encoded), c => c.charCodeAt(0)).buffer
  signal?.throwIfAborted()
  if (!bytes || !completeMp3(bytes, response.audio?.headers ?? 'json')) throw Error('Incomplete speech')
  const buffer = await context.decodeAudioData(bytes)
  signal?.throwIfAborted()
  return buffer
}

// Guidance and corrections require a complete response before the conductor
// budgets their decoded duration. Request the framed REST result up front.
async function speech(
  context: AudioContext,
  language: Language,
  text: string,
  mode: SpeechMode,
  signal?: AbortSignal,
  background = false,
) {
  return decode(context, await tts(text, language, mode, signal, background, true), signal)
}

export async function synthesize(
  context: AudioContext, language: Language, text: string, live = false, signal?: AbortSignal, background = false,
) {
  return speech(context, language, text, live ? 'live' : 'guided', signal, background)
}

export async function playReply(
  player: Playback, ticket: Ticket, context: AudioContext, language: Language, text: string,
  signal: AbortSignal, onEnd: (completed: boolean) => void, allowStreaming = true,
) {
  let buffer: AudioBuffer | undefined
  if (allowStreaming && supportsMp3Stream()) {
    const result = await tts(text, language, 'live', signal)
    signal.throwIfAborted()
    if (result.audio?.body) {
      // startMp3 rejects only before output. Once audible, the playback
      // owner can continue the identical recording or release to captions.
      const stream = await startMp3(result.audio.body, signal, result.audio.headers).catch(() => undefined)
      signal.throwIfAborted()
      if (stream) return player.playStream(ticket, context, stream, text, onEnd)
    } else buffer = await decode(context, result, signal)
  }
  buffer ??= await speech(context, language, text, 'live', signal)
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
  return cachedBuffer(speechKey(language, text, mode), signal, () =>
    speech(context, language, text, mode, signal, background),
    mode !== 'live',
  )
}
