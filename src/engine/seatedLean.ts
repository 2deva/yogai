import type { Side } from './mirrorMath'

// Positive angles and offsets point to the student's right. All horizontal
// distances use camera widths, independent of the size of the visible card.
type LeanSample = {
  nose: number
  span: number
  slope: number
  overShoulders: number
  hips?: { tilt: number; overHips: number }
}

function average(frames: LeanSample[]): LeanSample {
  const mean = (value: (sample: LeanSample) => number) =>
    frames.reduce((sum, sample) => sum + value(sample), 0) / frames.length
  return {
    nose: mean(s => s.nose),
    span: mean(s => s.span),
    slope: mean(s => s.slope),
    overShoulders: mean(s => s.overShoulders),
    hips: frames.every(s => s.hips) ? {
      tilt: mean(s => s.hips!.tilt),
      overHips: mean(s => s.hips!.overHips),
    } : undefined,
  }
}

// One reference per camera, shared across the seated entries and both sides.
// Only the evidence for a particular movement expires when the side changes.
export function seatedLeanTracker() {
  let reference: LeanSample | undefined
  const neutral: LeanSample[] = []
  let since = 0, count = 0, last = -Infinity, aspect = 0
  let previousEntry: number | undefined, previousSide: Side | undefined
  return (
    frame: LeanSample | undefined, now: number, ratio: number,
    entry: number, side: Side, minimum: number,
  ) => {
    if (Math.abs(ratio - aspect) > 0.05) {
      reference = undefined
      neutral.length = 0
      aspect = ratio
    }
    if (!frame || now <= last || now - last > 300 ||
        entry !== previousEntry || side !== previousSide) {
      count = 0
      neutral.length = 0
    }
    last = now
    previousEntry = entry
    previousSide = side
    if (!frame) return NaN
    if (!reference) {
      // Reject a moving start, then freeze the neutral reference. An uneven
      // resting shoulder line must never become evidence of a side stretch.
      const first = neutral[0]
      if (!first || Math.abs(frame.slope - first.slope) > 2 ||
          Math.abs(frame.nose - first.nose) > 0.04 * first.span ||
          Math.abs((frame.hips?.tilt ?? 0) - (first.hips?.tilt ?? 0)) > 2) {
        neutral.length = 0
        since = now
      }
      neutral.push(frame)
      if (neutral.length >= 3 && now - since >= 250) {
        reference = average(neutral)
        neutral.length = 0
        count = 0
      }
      return 0
    }

    const sign = side === 'RIGHT' ? 1 : -1
    // A single moving shoulder cannot move the nose or change its scale.
    const minTravel = 0.03 * reference.span
    const travel = sign * (frame.nose - reference.nose)
    // Head travel relative to the body rules out sliding sideways. With
    // cropped hips, the head must also finish on the requested side of the
    // shoulders. Their resting slope alone is not a reliable vertical.
    const change = sign * (frame.hips && reference.hips
      ? frame.hips.tilt - reference.hips.tilt : frame.slope - reference.slope)
    const relativeTravel = sign * (frame.hips && reference.hips
      ? frame.hips.overHips - reference.hips.overHips : frame.overShoulders - reference.overShoulders)
    const angle = sign * (frame.hips?.tilt ?? frame.slope)
    const towardSide = frame.hips ? angle >= minimum : sign * frame.overShoulders >= minTravel
    if (!minimum || !towardSide || change < minimum || travel < minTravel ||
        relativeTravel < minTravel || angle > 32 || change > 32) {
      count = 0
      return angle > 32 || change > 32 ? Math.max(angle, change) : 0
    }
    if (!count) since = now
    return ++count >= 3 && now - since >= 180 ? change : 0
  }
}
