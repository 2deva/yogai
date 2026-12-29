import type { Side } from './mirrorMath'
import { MAX_FRAME_GAP_MS, RECOVERY_MS } from './reinforcement'

// Positive angles and offsets point to the student's right. All projected
// distances use camera widths, independent of the size of the visible card.
type LeanSample = {
  nose: number
  span: number
  headHeight: number
  slope: number
  overShoulders: number
  upperTilts?: { head: number; arms: number }
  hips?: { tilt: number; overHips: number }
}

function validSample(frame: LeanSample) {
  return frame.headHeight > 0 && frame.span > 0 &&
    Number.isFinite(frame.nose + frame.overShoulders + frame.slope + frame.headHeight + frame.span) &&
    (!frame.hips || Number.isFinite(frame.hips.tilt + frame.hips.overHips))
}

function average(frames: LeanSample[]): LeanSample {
  const mean = (value: (sample: LeanSample) => number) =>
    frames.reduce((sum, sample) => sum + value(sample), 0) / frames.length
  return {
    nose: mean(s => s.nose),
    span: mean(s => s.span),
    headHeight: mean(s => s.headHeight),
    slope: mean(s => s.slope),
    overShoulders: mean(s => s.overShoulders),
    upperTilts: frames.every(s => s.upperTilts) ? {
      head: mean(s => s.upperTilts!.head),
      arms: mean(s => s.upperTilts!.arms),
    } : undefined,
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
    entry: number, side: Side, minimum: number, maximum = 32,
  ) {
    if (frame && !validSample(frame)) frame = undefined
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
    const start = reference ?? frame
    const minTravel = 0.03 * start.span
    const change = sign * (frame.hips && start.hips
      ? frame.hips.tilt - start.hips.tilt : frame.slope - start.slope)
    const relativeTravel = sign * (frame.hips && start.hips
      ? frame.hips.overHips - start.hips.overHips : frame.overShoulders - start.overShoulders)
    const angle = sign * (frame.hips?.tilt ?? frame.slope)
    const excessive = angle > maximum || change > maximum
    // Moving away can shorten both span and head height. Require the head
    // and shoulders to tilt past upright, as well as away from their
    // resting angles. Uniform scaling cannot change either angle.
    const current = frame.upperTilts, resting = start.upperTilts
    const tilted = (tilt: number, baseline: number) =>
      sign * tilt >= minimum && sign * (tilt - baseline) > 2
    const pastUpright = current && resting &&
      tilted(current.head, resting.head) && tilted(current.arms, resting.arms)
    const recenter = minimum && !frame.hips && current && !pastUpright && !excessive &&
      change >= minimum && relativeTravel >= minTravel
    // A seated entry with raised or hidden arms may have no lower reference.
    if (!reference || recenter || (!frame.hips && current && !resting)) {
      count = 0
      // Allow one extra head-travel threshold only on a return.
      const centered = frame.hips ? Math.abs(frame.hips.tilt) <= 2
        : Math.abs(frame.overShoulders) <= 0.06 * frame.span + (recenter ? minTravel : 0)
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
    const travel = sign * (frame.nose - reference.nose)
    // Without hips, require head travel relative to the shoulders AND
    // independent travel of the shoulder midpoint. Subtracting half the
    // span change excludes apparent translation from just one moving joint.
    const midpointTravel = travel - relativeTravel
    const supported = frame.hips ? angle >= minimum
      : pastUpright && sign * frame.overShoulders >= 0.03 * frame.span && midpointTravel >= 2 * minTravel &&
        midpointTravel > Math.abs(frame.span - reference.span) / 2 + 1e-6
    if (!minimum || !supported || change < minimum || travel < minTravel ||
        relativeTravel < minTravel || excessive) {
      count = 0
      return excessive ? Math.max(angle, change) : 0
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
