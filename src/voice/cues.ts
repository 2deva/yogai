import { tts } from './sarvamClient'
import type { Language } from '../catalog'
const keys: Record<string, string> = {
  'Adjust your knee bend': 'adjust_knee',
  'Straighten your leg': 'straighten_leg',
  'Relax your arms': 'relax_arms',
  'Reach out at shoulder height': 'shoulder_height',
  'Reach higher': 'reach_higher',
  'Straighten your elbows': 'straighten_elbows',
  'Lift your wrists': 'lift_wrists',
  'Step your feet wider': 'widen_stance',
  'Adjust your torso angle': 'adjust_torso',
  'Lean toward your left': 'lean_left',
  'Lean toward your right': 'lean_right',
  'Lift your left foot': 'lift_left_foot',
  'Lift your right foot': 'lift_right_foot',
  'Reach one hand down and the other up': 'triangle_arms',
}
export function cueKeyFor(primaryCueKey: string | null, score: number | null) {
  return score === null
    ? 'step_into_view'
    : primaryCueKey === null
      ? 'aligned'
      : (keys[primaryCueKey] ?? '')
}
// url present: pre-cached bulbul:v4-pro mp3 (en-IN, hi-IN, te-IN).
// text only: native-script translation, spoken on demand by live /api/tts (bulbul:v4-pro) and cached in memory.
type Entry = { url?: string; text: string }
type Manifest = Record<string, Record<string, Entry>>
let manifest: Promise<Manifest> | undefined
const buffers = new Map<string, Promise<AudioBuffer>>()
const decode = (context: AudioContext, bytes: ArrayBuffer) =>
  context.decodeAudioData(bytes)
function cached(id: string, load: () => Promise<AudioBuffer>) {
  let buffer = buffers.get(id)
  if (!buffer) {
    buffer = load()
    buffers.set(id, buffer)
    buffer.catch(() => buffers.delete(id))
  }
  return buffer
}
export async function playCue(
  context: AudioContext,
  language: string,
  key: string,
  play: (buffer: AudioBuffer, text: string) => Promise<void>,
) {
  manifest ??= fetch('/audio/cues/manifest.json').then((r) => r.json())
  const entry = (await manifest)[language]?.[key]
  if (!entry?.text) return
  const url = entry.url
  const buffer = await cached(url ?? language + '/' + key, async () => {
    if (url) return decode(context, await (await fetch(url)).arrayBuffer())
    const result = await tts(entry.text, language as Language)
    if (!result.audios?.length) throw Error('cue unavailable')
    return decode(
      context,
      Uint8Array.from(atob(result.audios[0]), (c) => c.charCodeAt(0)).buffer,
    )
  })
  await play(buffer, entry.text)
}
