import { visible, type evaluatePoseFrame, type Point, type PoseCheck } from './poseEvaluator'

type Frame = ReturnType<typeof evaluatePoseFrame>
type Target = { ids: number[]; to: Point } & (
  | { kind: 'stick' | 'reference'; from: Point }
  | { kind: 'ring'; radius: number }
)
export type Guide = Target & { opacity: number }

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const mix = (a: Point, b: Point, t = 0.5) => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
const rad = Math.PI / 180
const along = (p: Point, length: number, angle: number) => ({
  x: p.x + length * Math.cos(angle), y: p.y + length * Math.sin(angle),
})
const bearing = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x)
const degreesBetween = (difference: number) => Math.acos(Math.cos(difference)) / rad
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(max, x))
const inside = (p: Point, w: number, h: number, pad = 0) =>
  visible(p) && p.x >= pad && p.x <= w - pad && p.y >= pad && p.y <= h - pad

// Input is the same unmirrored, cover-cropped CSS pixel space as the skeleton.
// The evaluator alone decides what failed. A projected angle is a direction
// hint, never an additional test for alignment.
export function guideTargets(frame: Frame, p: Point[], w: number, h: number, preferredCue?: string | null) {
  return resolveGuide(frame, p, w, h, preferredCue).targets
}

function resolveGuide(frame: Frame, p: Point[], w: number, h: number, preferredCue?: string | null) {
  if (frame.result.framing === 'none') return { cue: null, targets: [] }
  // Choose the instruction before testing drawability. A hidden correction
  // must clear the old guide even if another failed check is easy to draw.
  const cue = preferredCue && frame.checks.some(r => r.ok === false && r.cue === preferredCue)
    ? preferredCue : frame.result.primaryCueKey
  const failed = frame.checks.filter(r => r.ok === false && r.cue === cue)
  return { cue, targets: failed.length ? targetsForCue(frame, failed, p, w, h) : [] }
}

function targetsForCue({ result, slug }: Frame, failed: PoseCheck[], p: Point[], w: number, h: number) {
  const targets: Target[] = []
  const seen = (i: number) => inside(p[i], w, h)
  if (!seen(11) || !seen(12)) return targets
  const active = result.side === 'RIGHT' ? 1 : 0
  const centre = mix(p[11], p[12])
  const span = Math.abs(p[11].x - p[12].x)
  const hips = () => mix(p[23], p[24])
  const pad = Math.max(6, Math.min(w, h) * 0.018)
  const radius = clamp(span * 0.19, pad * 1.8, pad * 4)
  function ring(ids: number[], to: Point) {
    if (inside(to, w, h, radius + pad / 2)) targets.push({ kind: 'ring', ids, to, radius })
  }
  function line(ids: number[], from: Point, to: Point, kind: 'stick' | 'reference' = 'stick') {
    if (!inside(from, w, h)) return
    // Keep the end marker in view, shortening the hint without rotating it.
    const fit = (start: number, end: number, size: number) =>
      end < pad ? (pad - start) / (end - start)
      : end > size - pad ? (size - pad - start) / (end - start) : 1
    const t = Math.min(1, fit(from.x, to.x, w), fit(from.y, to.y, h))
    const tip = mix(from, to, t)
    if (t > 0 && inside(tip, w, h) && distance(from, tip) >= 2 * pad)
      targets.push({ kind, ids, from, to: tip })
  }
  function arm(i: number, ids: number[], direction: number) {
    const shoulder = p[11 + i], elbow = p[13 + i], wrist = p[15 + i]
    const length = seen(13 + i)
      ? distance(shoulder, elbow) + (seen(15 + i) ? distance(elbow, wrist) : 0)
      : distance(shoulder, wrist)
    line(ids, shoulder, along(shoulder, length, direction))
  }
  for (const { kind, cue, ids, angle, minimum, restingSlope, failedWrists } of failed) {
    // A single visible wrist or elbow can trigger a limit even when the
    // other is hidden. The reference itself needs only the shoulders.
    if (kind === 'shoulderLimit' || kind === 'levelShoulders' || kind === 'lowerShoulder') {
      const y = kind === 'shoulderLimit' ? Math.max(...failed.map(r => p[r.ids[0]].y)) : centre.y
      line(ids, { x: w * 0.06, y }, { x: w * 0.94, y }, 'reference')
      break
    }
    if (!ids.every(seen)) continue
    const limb = ids.find(id => id >= 13 && id <= 16)
    const i = limb && limb % 2 === 0 ? 1 : 0
    const out = i ? -1 : 1
    const shoulder = p[11 + i], elbow = p[13 + i], wrist = p[15 + i]
    switch (kind) {
      case 'hinge':
        // Mark the hips for a forward hinge or the chest for a lift.
        // A directional line would suggest leaning sideways.
        ring(ids, angle && angle.value > angle.max ? mix(centre, hips(), 0.25) : hips())
        break
      case 'upright': {
        const base = hips()
        line(ids, base, { x: base.x, y: centre.y - span * 0.4 }, 'reference')
        break
      }
      case 'lean': {
        // After a camera rotation, wait for the new upright reference.
        if (!angle || cue === 'Sit tall') break
        const sign = active ? -1 : 1
        const degrees = angle.value > angle.max ? angle.max - 6 : angle.min + 5
        if (ids.includes(23)) {
          const hip = p[23 + active]
          line(ids, hip, along(hip, distance(hips(), centre), -Math.PI / 2 + sign * degrees * rad))
        } else {
          // The tracker measures change from rest. Its signed slope is
          // positive toward anatomical right, whichever side is active.
          const high = p[12 - active]
          // Stay inside both the absolute and relative comfort limits.
          const slope = Math.min(degrees - sign * (restingSlope ?? 0), angle.max - 1)
          line(ids, high, { x: high.x + sign * span, y: high.y + span * Math.tan(slope * rad) })
        }
        break
      }
      case 'arm': {
        if (!angle) break
        // Match the scorer's hip-to-shoulder axis or its vertical fallback.
        // Prefer level arms whenever horizontal is inside the allowed range.
        const down = ids.length === 3 ? bearing(shoulder, p[ids[0]]) : Math.PI / 2
        const projected = degreesBetween(down - bearing(shoulder, elbow))
        if (angle.value < angle.min ? projected >= angle.min : projected <= angle.max) {
          ring(ids, elbow)
          break
        }
        const horizontal = (i ? Math.PI - down : down) / rad
        const degrees = angle.max <= 40 ? 10 : angle.min > 90 ? 175 : horizontal
        arm(i, ids, down - out * rad * clamp(degrees, angle.min, angle.max))
        break
      }
      case 'armsLevel':
        // The easier check passes as soon as either wrist is level.
        arm(0, [11, 15], 0)
        arm(1, [12, 16], Math.PI)
        break
      case 'openArms':
        arm(i, ids, i ? Math.PI - 18 * rad : 18 * rad)
        break
      case 'elbow':
        if (angle && degreesBetween(bearing(elbow, shoulder) - bearing(elbow, wrist)) >= angle.min)
          ring(ids, elbow)
        else line(ids, elbow, along(elbow, distance(elbow, wrist), bearing(shoulder, elbow)))
        break
      case 'knee': {
        if (!angle) break
        const [hip, knee, ankle] = ids.map(id => p[id])
        const shin = bearing(knee, ankle)
        const diff = bearing(knee, hip) - shin
        const projected = degreesBetween(diff)
        // Never direct a lateral bend for a front-facing squat, or rotate a
        // visible limb the wrong way when depth reverses the projected error.
        const frontSquat = slug === 'chair' && (!seen(23) || !seen(24) || span > 0.45 * distance(hips(), centre))
        const straighten = angle.value < angle.min
        if (frontSquat || (straighten ? projected >= angle.min : projected <= angle.max)) {
          ring(ids, knee)
          break
        }
        const front = (slug === 'warrior-i' || slug === 'warrior-ii') && ids[1] === 25 + active
        const outward = ids[1] === 26 ? -1 : 1
        // The sign of the projected joint angle is unstable near extension.
        // In Warrior the requested side chooses the bend, provided the
        // observed hips and feet establish that stance in the image.
        const direction = front || projected > 175 || projected < 5 ? outward : Math.sign(Math.sin(diff))
        const target = straighten ? angle.min + 5 : angle.max - 5
        const tip = along(hip, distance(hip, knee), shin + Math.PI + direction * target * rad)
        if (front) {
          const rearHip = 24 - active, rearAnkle = 28 - active
          const margin = Math.max(pad, distance(hip, ankle) * 0.1)
          if (!seen(rearHip) || !seen(rearAnkle) ||
              outward * (hip.x - p[rearHip].x) <= 0 ||
              outward * (ankle.x - p[rearAnkle].x) < margin ||
              outward * (ankle.x - hip.x) < -margin || ankle.y - knee.y < margin ||
              outward * (tip.x - hip.x) <= 0 || (!straighten && outward * (tip.x - knee.x) <= 0)) {
            ring(ids, knee)
            break
          }
        }
        // Move the thigh toward the bend, keeping the foot planted.
        line(ids, hip, tip)
        break
      }
      case 'palms':
        // A single elbow can still fail this cue after the other hand is lost.
        if (seen(15) && seen(16)) ring([11, 12, 15, 16], { x: centre.x, y: centre.y + span * 0.42 })
        return targets
      case 'handsOnHips':
        ring(ids, { x: p[23 + i].x, y: p[23 + i].y - distance(hips(), centre) * 0.13 })
        break
      case 'cactusElbow':
        ring(ids, { x: shoulder.x + out * distance(shoulder, elbow), y: shoulder.y })
        break
      case 'cactusWrist':
        ring(ids, along(elbow, distance(elbow, wrist), bearing(shoulder, elbow) - out * Math.PI / 2))
        break
      case 'lowElbow':
        if (Math.abs(elbow.x - shoulder.x) > 0.5 * span || elbow.y < shoulder.y + 0.25 * span) {
          ring(ids, { x: shoulder.x + out * span * 0.12, y: shoulder.y + span * 0.72 })
          break
        }
        // The tucked elbow is already low enough. Guide just the wrist.
      case 'lowWrist':
        ring(ids, { x: elbow.x + out * span * 0.6, y: Math.max(shoulder.y + span * 0.2, elbow.y - span * 0.15) })
        break
      case 'wristUp':
        ring(ids, { x: shoulder.x, y: shoulder.y - span * 0.8 })
        break
      case 'triangleArms': {
        // When both heights are correct, only the spread failed. Highlight
        // both hands without suggesting a change to either hand's height.
        if (failedWrists?.length) {
          for (const id of failedWrists) {
            const side = id - 15
            arm(side, [11 + side, id], side === active ? Math.PI / 2 : -Math.PI / 2)
          }
        } else {
          ring([11, 15], p[15])
          ring([12, 16], p[16])
        }
        break
      }
      case 'grounded': {
        const raised = p[27].y < p[28].y ? 27 : 28
        ring(ids, { x: p[raised].x, y: Math.max(p[27].y, p[28].y) })
        break
      }
      case 'foot': {
        if (minimum === undefined) break
        const standing = p[28 - active], length = distance(hips(), centre)
        const lift = minimum > 0 ? minimum + 0.12 : 0
        ring(ids, { x: standing.x + (active ? -1 : 1) * length * 0.15, y: standing.y - length * lift })
        break
      }
      case 'stance': {
        if (minimum === undefined) break
        const mid = mix(p[27], p[28])
        const half = distance(hips(), centre) * (minimum + 0.08) / 2
        ring([27], { x: mid.x + half, y: p[27].y })
        ring([28], { x: mid.x - half, y: p[28].y })
        break
      }
      default:
        kind satisfies never
    }
    if (targets.length >= (kind === 'knee' ? 1 : 2)) break
  }
  return targets
}

type Tracked = { shape: Target; since: number; lastSeen: number; directionSince?: number }
// At 10 camera samples per second three passing frames can span 300 ms.
// Keep the guide visible through that wobble, then finish fading it out.
const opacity = ({ since, lastSeen }: Tracked, now: number) =>
  clamp((lastSeen - since - 140) / 120, 0, 1) * clamp(1 - (now - lastSeen - 200) / 200, 0, 1)

// Debounce each limb independently. A wobble on one side must not blink the
// other target. Visibility loss, stale frames and a new instruction cut it off.
export function guideTracker() {
  let context = '', cue: string | null = null, last = -Infinity
  let previous = new Map<string, Tracked>()
  return (
    frame: Frame | undefined, points: Point[], w: number, h: number, now: number, entry: string,
    preferredCue?: string | null,
  ) => {
    const key = [entry, w, h, frame?.result.side].join('/')
    const { cue: current, targets: shapes } = frame
      ? resolveGuide(frame, points, w, h, preferredCue)
      : { cue: null, targets: [] }
    if (key !== context || now - last > 300 || now <= last || (current && (current !== cue || !shapes.length)) ||
        !frame || frame.result.framing === 'none' || (!current && frame.result.score === null)) {
      previous.clear()
    }
    const blend = 1 - Math.exp(-(now - last) / 90)
    context = key
    if (current) cue = current
    const next = new Map<string, Tracked>()
    for (let shape of shapes) {
      const id = shape.kind === 'reference' ? 'reference' : shape.ids.join(',')
      const old = previous.get(id)
      const knee = shape.ids[1] === 25 || shape.ids[1] === 26
      let directionSince: number | undefined
      // Drop a misleading direction immediately. Keep the ring on the
      // observed knee until a projected correction persists for 240 ms.
      if (knee && shape.kind === 'stick' && old?.shape.kind === 'ring') {
        directionSince = old.lastSeen === last ? old.directionSince ?? now : now
        if (now - directionSince < 240) shape = { ...old.shape, to: points[shape.ids[1]] }
      }
      if (old && old.shape.kind === shape.kind && !(knee && shape.kind === 'ring')) {
        const before = old.shape
        // Smooth direction and length, keeping the start attached to the joint.
        const tip = before.kind === 'ring' || shape.kind === 'ring' ? before.to : {
          x: before.to.x + shape.from.x - before.from.x,
          y: before.to.y + shape.from.y - before.from.y,
        }
        const to = mix(tip, shape.to, blend)
        if (inside(to, w, h, shape.kind === 'ring' ? shape.radius : 0)) shape.to = to
      }
      next.set(id, { shape, since: old?.since ?? now, lastSeen: now, directionSince })
    }
    for (const [id, mark] of previous) {
      if (next.has(id) || opacity(mark, now) <= 0 || !mark.shape.ids.every(i => inside(points[i], w, h))) continue
      // A shared "straighten your leg" cue can pass from one knee to the other.
      if (next.size && mark.shape.ids.some(i => i === 25 || i === 26)) continue
      if (next.size < 2) next.set(id, mark)
    }
    last = now
    previous = next
    return [...next.values()].map(mark => ({ ...mark.shape, opacity: opacity(mark, now) }))
      .filter(shape => shape.opacity > 0)
  }
}
