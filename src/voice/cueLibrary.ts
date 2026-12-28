import manifest from '../../public/audio/cues/manifest.json'
import { coachReplies } from '../engine/scripts/coachReplies'
import { postureCues } from './postureCues'

// Speech and captions share the same source, including cues without an MP3.
type Entry = { url?: string; bytes?: number; text: string }
export const cues: Record<string, Record<string, Entry>> = Object.fromEntries(
  Object.entries(manifest).map(([code, entries]) =>
    [code, {
      ...postureCues[code as keyof typeof postureCues],
      keep_feet_down: { text: coachReplies[code as keyof typeof coachReplies].balance },
      ...entries,
    }]),
)
export function cueText(key: string, language: string): string | undefined {
  return cues[language]?.[key]?.text ?? cues['en-IN'][key]?.text
}

// Keep the full warning first. The bundled arms-at-sides recording is
// also usable offline while the shorter line is available only as text.
export function warningClips(key: string, language: string) {
  if (key !== 'limit_shoulders') return [key, 'release_gently']
  return cues[language]?.lower_arms?.url
    ? [key, 'lower_arms'] : [key, 'lower_arms', 'relax_arms']
}
