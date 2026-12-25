import type { Language } from '../catalog'
import manifest from '../../public/audio/cues/manifest.json'
import { cachedSpeech } from './speechAudio'

const keys: Record<string, string> = {
  'Bend your front knee a little more': 'adjust_knee',
  'Straighten your front knee slightly': 'ease_front_knee',
  'Bend your left knee a little more': 'bend_left_knee',
  'Bend your right knee a little more': 'bend_right_knee',
  'Straighten your left knee slightly': 'ease_left_knee',
  'Straighten your right knee slightly': 'ease_right_knee',
  'Straighten your back leg': 'straighten_leg',
  'Straighten your leg': 'straighten_one_leg',
  'Keep your arms at or below shoulder height': 'limit_shoulders',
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

// Speech and captions share the same source, including cues without an MP3.
type Entry = { url?: string; text: string }
const cues: Record<string, Record<string, Entry>> = manifest
export function cueText(key: string, language: string): string | undefined {
  return cues[language]?.[key]?.text ?? cues['en-IN'][key]?.text
}

const clips = new Map<string, Promise<AudioBuffer>>()
function loadClip(context: AudioContext, url: string) {
  let buffer = clips.get(url)
  if (!buffer) {
    buffer = fetch(url).then(async (response) => {
      if (!response.ok) throw Error('Cue unavailable')
      return context.decodeAudioData(await response.arrayBuffer())
    })
    clips.set(url, buffer)
    buffer.catch(() => clips.delete(url))
  }
  return buffer
}
export async function playCue(
  context: AudioContext,
  language: string,
  key: string,
  play: (buffer: AudioBuffer, text: string) => Promise<void>,
) {
  const code = cues[language]?.[key] ? language as Language : 'en-IN'
  const entry = cues[code][key]
  if (!entry?.text) return
  const synthesize = () => cachedSpeech(context, code, entry.text)
  const buffer = entry.url
    ? await loadClip(context, entry.url).catch(synthesize)
    : await synthesize()
  await play(buffer, entry.text)
}
