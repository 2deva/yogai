import type { Language } from '../catalog'
import manifest from '../../public/audio/cues/manifest.json'
import { postureCues } from './postureCues'
import { cachedBuffer, cachedSpeech } from './speechAudio'

export { cueKeyFor, isLimitCue } from '../engine/formCues'

// Speech and captions share the same source, including cues without an MP3.
type Entry = { url?: string; text: string }
const cues: Record<string, Record<string, Entry>> = Object.fromEntries(
  Object.entries(manifest).map(([code, entries]) =>
    [code, { ...postureCues[code as keyof typeof postureCues], ...entries }]),
)
export function cueText(key: string, language: string): string | undefined {
  return cues[language]?.[key]?.text ?? cues['en-IN'][key]?.text
}

function loadClip(context: AudioContext, url: string, signal?: AbortSignal, background = false) {
  return cachedBuffer(url, signal, async () => {
    const response = await fetch(url, { signal, priority: background ? 'low' : 'auto' })
    if (!response.ok) throw Error('Cue unavailable')
    const data = await response.arrayBuffer()
    signal?.throwIfAborted()
    return context.decodeAudioData(data)
  })
}
// Fetch/decode only. No voice ticket, AudioContext.resume or source node.
export async function prefetchCue(context: AudioContext, language: Language, key: string, signal: AbortSignal) {
  const entry = cues[language]?.[key]
  if (!entry) return
  if (entry.url) return loadClip(context, entry.url, signal, true)
  return cachedSpeech(context, language, entry.text, signal, true, 'cue')
}
export async function playCue(
  context: AudioContext,
  language: string,
  key: string,
  play: (buffer: AudioBuffer, text: string) => Promise<void>,
  signal?: AbortSignal,
) {
  const code = cues[language]?.[key] ? language as Language : 'en-IN'
  const entry = cues[code][key]
  if (!entry?.text) return
  const synthesize = () => cachedSpeech(context, code, entry.text, signal, false, 'cue')
  const buffer = entry.url
    ? await loadClip(context, entry.url, signal).catch(synthesize)
    : await synthesize()
  signal?.throwIfAborted()
  await play(buffer, entry.text)
}
