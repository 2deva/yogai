import type { Side } from './mirrorMath'
import { MAX_FRAME_GAP_MS, RECOVERY_MS } from './reinforcement'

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

// Each camera remembers the specific joints that crossed the ceiling. A
// hidden wrist can neither recover nor erase a violation on the other arm.
function armLimitTracker() {
  const pending = new Map<number, { since: number; last: number } | null>()
  return (id: number, safe: boolean | null, now: number) => {
    const previous = pending.get(id)
    if (previous === undefined && safe !== false) return false
    if (!safe) pending.set(id, null)
    else if (!previous || now < previous.last || now - previous.last > MAX_FRAME_GAP_MS)
      pending.set(id, { since: now, last: now })
    else if (now - previous.since >= RECOVERY_MS) pending.delete(id)
    else previous.last = now
    return pending.has(id)
  }
}

// One reference per camera, shared across the seated entries and both sides.
// Only the evidence for a particular movement expires when the side changes.
export function seatedLeanTracker() {
  let reference: LeanSample | undefined
  const neutral: LeanSample[] = []
  let since = 0, count = 0, last = -Infinity, aspect = 0, firstChange = 0
  let previousEntry: number | undefined, previousSide: Side | undefined
  function observe(
    frame: LeanSample | undefined, now: number, ratio: number,
    entry: number, side: Side, minimum: number,
  ) {
    if (Math.abs(ratio - aspect) > 0.05) {
      reference = undefined
      neutral.length = 0
      aspect = ratio
    }
    if (!frame || now <= last || now - last > MAX_FRAME_GAP_MS ||
        entry !== previousEntry || side !== previousSide) {
      count = 0
      neutral.length = 0
    }
    last = now
    previousEntry = entry
    previousSide = side
    if (!frame) return NaN
    const sign = side === 'RIGHT' ? 1 : -1
    // Resting shoulder asymmetry alone is never a reason to reject a
    // reference. Check the visible torso, or the head at desk distance.
    const centered = frame.hips ? Math.abs(frame.hips.tilt) <= 2
      : Math.abs(frame.overShoulders) <= 0.06 * frame.span
    // A small opposite lean can still fit inside that head tolerance.
    // If the head and shoulders both started on the other side and finish
    // centered and level, collect a new neutral instead of scoring the return.
    // Crossing this position briefly must not erase a valid resting slope.
    const recenter = reference && minimum && !frame.hips && centered &&
      sign * reference.slope <= -minimum && sign * reference.overShoulders < 0 &&
      Math.abs(frame.slope) <= 0.5
    if (!reference || recenter) {
      count = 0
      if (!centered) {
        neutral.length = 0
        return 0
      }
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
      }
      return 0
    }

    neutral.length = 0
    const minTravel = 0.03 * reference.span
    const travel = sign * (frame.nose - reference.nose)
    const change = sign * (frame.hips && reference.hips
      ? frame.hips.tilt - reference.hips.tilt : frame.slope - reference.slope)
    const relativeTravel = sign * (frame.hips && reference.hips
      ? frame.hips.overHips - reference.hips.overHips : frame.overShoulders - reference.overShoulders)
    const angle = sign * (frame.hips?.tilt ?? frame.slope)
    // Without hips, require head travel relative to the shoulders AND
    // independent travel of the shoulder midpoint. Subtracting half the
    // span change excludes apparent translation from just one moving joint.
    const midpointTravel = travel - relativeTravel
    const supported = frame.hips ? angle >= minimum
      : sign * frame.overShoulders >= minTravel && midpointTravel >= 2 * minTravel &&
        midpointTravel > Math.abs(frame.span - reference.span) / 2 + 1e-6
    if (!minimum || !supported || change < minimum || travel < minTravel ||
        relativeTravel < minTravel || angle > 32 || change > 32) {
      count = 0
      return angle > 32 || change > 32 ? Math.max(angle, change) : 0
    }
    // Smoothing an excessive bend passes through the allowed range. Only
    // confirm a settled angle, never a few samples in transit to 40°.
    if (!count || Math.abs(change - firstChange) > 2) {
      firstChange = change
      count = 0
      since = now
    }
    return ++count >= 3 && now - since >= 180 ? change : 0
  }
  return {
    observe,
    get restingSlope() { return neutral.length ? undefined : reference?.slope },
    armLimit: armLimitTracker(),
  }
}
