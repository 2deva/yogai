import type { Side } from './mirrorMath'

// Positive angles and offsets point to the student's right. Head offsets
// use shoulder widths so a laptop crop and a full view share thresholds.
type LeanSample = {
  slope: number
  head: number
  hips?: { tilt: number; head: number }
}

function average(frames: LeanSample[]): LeanSample {
  const mean = (value: (sample: LeanSample) => number) =>
    frames.reduce((sum, sample) => sum + value(sample), 0) / frames.length
  return {
    slope: mean(s => s.slope),
    head: mean(s => s.head),
    hips: frames.every(s => s.hips) ? {
      tilt: mean(s => s.hips!.tilt),
      head: mean(s => s.hips!.head),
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
          Math.abs(frame.head - first.head) > 0.04 ||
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
    // With hips, follow the head and torso together relative to the pelvis.
    // At a desk, the head must travel beyond the shoulder midpoint as the
    // shoulders tilt. A shrug or sliding the whole body sideways fails.
    const change = sign * (frame.hips && reference.hips
      ? frame.hips.tilt - reference.hips.tilt : frame.slope - reference.slope)
    const travel = sign * (frame.hips && reference.hips
      ? frame.hips.head - reference.hips.head : frame.head - reference.head)
    // Hips can come back into view after a cropped calibration. Keep their
    // absolute direction and maximum authoritative even without a baseline.
    const angle = sign * (frame.hips?.tilt ?? frame.slope)
    if (!minimum || change < minimum || travel < 0.03 ||
        (frame.hips && !reference.hips && angle < minimum) || angle > 32 || change > 32) {
      count = 0
      return angle > 32 || change > 32 ? Math.max(angle, change) : 0
    }
    if (!count) since = now
    return ++count >= 3 && now - since >= 180 ? change : 0
  }
}
