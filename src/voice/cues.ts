import type { Language } from '../catalog'
import manifest from '../../public/audio/cues/manifest.json'
import { postureCues } from './postureCues'
import { cachedBuffer, cachedSpeech } from './speechAudio'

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
  'Open your arms gently to the sides': 'open_arms',
  'Rest your hands on your hips': 'hands_on_hips',
  'Relax your arms': 'relax_arms',
  'Reach out at shoulder height': 'shoulder_height',
  'Reach higher': 'reach_higher',
  'Straighten your elbows': 'straighten_elbows',
  'Lift your wrists': 'lift_wrists',
  'Step your feet wider': 'widen_stance',
  'Adjust your torso angle': 'adjust_torso',
  'Lean forward slightly from your hips': 'chair_hinge',
  'Lift your chest a little': 'chair_lift_chest',
  'Lean toward your left': 'lean_left',
  'Lean toward your right': 'lean_right',
  'Ease out of the side bend slightly': 'ease_side_bend',
  'Lift your left foot': 'lift_left_foot',
  'Lift your right foot': 'lift_right_foot',
  'Reach one hand down and the other up': 'triangle_arms',
  'Sit tall': 'sit_tall',
  'Relax and level your shoulders': 'level_shoulders',
  'Bring your palms together at your chest': 'palms_together',
  'Show both hands at chest level': 'show_hands',
  'Relax your lower shoulder': 'relax_lower_shoulder',
  'Bring your elbows level with your shoulders': 'elbows_level',
  'Bend your elbows to a right angle': 'bend_elbows',
  'Open your chest gently': 'open_chest',
}
// Visible movement limits still matter when other joints are out of view.
export function isLimitCue(key?: string | null) {
  return key === 'limit_shoulders' || key === 'chair_lift_chest' || !!key?.startsWith('ease_')
}

export function cueKeyFor(primaryCueKey: string | null, score: number | null) {
  const key = primaryCueKey === null ? 'aligned' : (keys[primaryCueKey] ?? '')
  if (score === null && key !== 'show_hands' && !isLimitCue(key)) return 'step_into_view'
  return key
}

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
  return cachedSpeech(context, language, entry.text, signal, true)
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
  const synthesize = () => cachedSpeech(context, code, entry.text, signal)
  const buffer = entry.url
    ? await loadClip(context, entry.url, signal).catch(synthesize)
    : await synthesize()
  signal?.throwIfAborted()
  await play(buffer, entry.text)
}
