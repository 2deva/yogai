import type { Language } from '../catalog'
import { cues } from './cueLibrary'
import { cachedBuffer, cachedSpeech } from './speechAudio'

export { cueText, warningClips } from './cueLibrary'
export { cueKeyFor, isLimitCue } from '../engine/formCues'

function loadClip(context: AudioContext, url: string, bytes: number | undefined, signal?: AbortSignal, background = false) {
  return cachedBuffer(url, signal, async () => {
    const response = await fetch(url, { signal, priority: background ? 'low' : 'auto' })
    if (!response.ok) throw Error('Cue unavailable')
    const data = await response.arrayBuffer()
    signal?.throwIfAborted()
    // A prefix can decode cleanly even when the final words are missing.
    if (!data.byteLength || data.byteLength !== bytes) throw Error('Incomplete cue')
    return context.decodeAudioData(data)
  })
}
// Fetch/decode only. No voice ticket, AudioContext.resume or source node.
export async function prefetchCue(
  context: AudioContext, language: Language, key: string, signal?: AbortSignal, background = true,
) {
  const entry = cues[language]?.[key]
  if (!entry?.text) return
  const synthesize = () => cachedSpeech(context, language, entry.text, signal, background, 'cue')
  return entry.url
    ? loadClip(context, entry.url, entry.bytes, signal, background).catch(synthesize)
    : synthesize()
}
export async function playCue(
  context: AudioContext,
  language: string,
  key: string,
  play: (buffer: AudioBuffer, text: string) => Promise<void>,
  signal?: AbortSignal,
) {
  const code = cues[language]?.[key] ? language as Language : 'en-IN'
  const buffer = await prefetchCue(context, code, key, signal, false)
  signal?.throwIfAborted()
  if (buffer) await play(buffer, cues[code][key].text)
}
