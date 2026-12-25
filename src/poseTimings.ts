import type { Slug } from './catalog'

export type PoseClipTiming = {
  anchor: 'standing' | 'seated'
  enterEnd: number
  holdStart: number
  holdEnd: number
  releaseStart: number
  duration: number
}

// Seconds on the media timeline, independent of the student's hold timer.
// Each 24 fps clip starts and ends on its group's neutral frame. The hold
// window is the stable peak and matches itself at both ends, so the player
// can repeat only that interval while the live hold timer runs.
export const poseTimings: Record<Slug, PoseClipTiming> = {
  mountain:             { anchor: 'standing', enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8,   duration: 12.333 },
  'raised-arms':        { anchor: 'standing', enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8,   duration: 12.042 },
  'five-pointed-star':  { anchor: 'standing', enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8,   duration: 12.042 },
  'warrior-ii':         { anchor: 'standing', enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8,   duration: 12.042 },
  goddess:              { anchor: 'standing', enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8.1, duration: 12.042 },
  'standing-side-bend': { anchor: 'standing', enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8,   duration: 12.042 },
  tree:                 { anchor: 'standing', enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8,   duration: 12.042 },
  triangle:             { anchor: 'standing', enterEnd: 3.9, holdStart: 4,   holdEnd: 8, releaseStart: 8.1, duration: 12.042 },
  chair:                { anchor: 'standing', enterEnd: 4,   holdStart: 4.1, holdEnd: 8, releaseStart: 8.2, duration: 12.042 },
  'warrior-i':          { anchor: 'standing', enterEnd: 3.9, holdStart: 4,   holdEnd: 8, releaseStart: 8.2, duration: 12.042 },
  'seated-namaste':     { anchor: 'seated',   enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8,   duration: 12.042 },
  'seated-side-stretch':{ anchor: 'seated',   enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8,   duration: 12.042 },
  'seated-cactus':      { anchor: 'seated',   enterEnd: 4,   holdStart: 4,   holdEnd: 8, releaseStart: 8,   duration: 12.042 },
}

export function poseTiming(slug: string): PoseClipTiming {
  return Object.hasOwn(poseTimings, slug) ? poseTimings[slug as Slug] : poseTimings.mountain
}
