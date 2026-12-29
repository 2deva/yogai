import type { Slug } from '../catalog'
import { adaptedPose, armVariation, comfortMode, type ComfortMode } from './comfort'
import type { Side } from './mirrorMath'
import type { seatedLeanTracker } from './seatedLean'
export type Point = { x: number; y: number; z?: number; visibility?: number }
export const visible = (p?: Point) =>
  !!p && Number.isFinite(p.x + p.y) && (p.visibility ?? 1) >= 0.55
export type Framing = 'full' | 'upper' | 'none'
// A landmark counts as "in frame" only when it is confident AND inside the image.
// MediaPipe still estimates off-screen joints (y > 1 or y < 0) with high visibility,
// so visibility alone would wrongly report ankles that are below the frame.
export const inFrame = (p?: Point, margin = 0.02) =>
  visible(p) &&
  p!.x >= margin &&
  p!.x <= 1 - margin &&
  p!.y >= margin &&
  p!.y <= 1 - margin
// Three framing tiers so practice works close to a laptop or phone:
//  full  - head, shoulders, hips, knees and ankles all in frame
//  upper - head, shoulders and hips in frame, or head, shoulders and the arms
//          (elbows/wrists) when the hips sit just below the frame
//  none  - head, shoulders or enough of the arms/hips are missing
export function inspectFraming(raw: Point[]): { framing: Framing; prompt: string } {
  const head = inFrame(raw[0])
  const shoulders = inFrame(raw[11]) && inFrame(raw[12])
  if (!head || !shoulders) return {
    framing: 'none',
    prompt: !head && !shoulders ? 'Bring your head and shoulders into view.'
      : !head ? 'Bring your head into view.' : 'Show both shoulders.',
  }
  const hips = inFrame(raw[23]) && inFrame(raw[24])
  const knees = inFrame(raw[25]) && inFrame(raw[26])
  const ankles = inFrame(raw[27]) && inFrame(raw[28])
  if (hips && knees && ankles) return { framing: 'full', prompt: '' }
  const arms = [13, 14, 15, 16].filter((i) => inFrame(raw[i])).length >= 2
  return hips || arms
    ? { framing: 'upper', prompt: '' }
    : { framing: 'none', prompt: 'Show your elbows, hands or both hips.' }
}
export const detectFraming = (raw: Point[]) => inspectFraming(raw).framing
// Poses whose defining checks are in the legs.
export const legPoses: readonly string[] = [
  'tree', 'goddess', 'chair', 'warrior-i', 'warrior-ii',
]
export const alignmentLabel = (partial: boolean) =>
  partial ? 'Upper-body alignment' : 'Alignment'

// Mask before smoothing so a freshly lost landmark cannot linger in the frame.
// World coordinates are in metres and must never be bounds-checked as pixels.
export function maskOutsideFrame(points: Point[]) {
  return points.map((p) => (inFrame(p) ? p : { ...p, visibility: 0 }))
}
export function smooth(last: Point[], frame: Point[], alpha = 0.35) {
  return frame.map((p, i) => {
    const a = last[i]
    if (!visible(a) || !visible(p)) return p
    const mix = (x: number, y: number) => x + (y - x) * alpha
    return {
      ...p,
      x: mix(a.x, p.x),
      y: mix(a.y, p.y),
      // Missing depth must stay missing so the evaluator can use 2D.
      z: a.z !== undefined && Number.isFinite(a.z) && p.z !== undefined && Number.isFinite(p.z)
        ? mix(a.z, p.z) : p.z,
    }
  })
}
function angle(a: Point, b: Point, c: Point) {
  const x = a.x - b.x,
    y = a.y - b.y,
    z = (a.z ?? 0) - (b.z ?? 0),
    u = c.x - b.x,
    v = c.y - b.y,
    w = (c.z ?? 0) - (b.z ?? 0)
  const cos =
    (x * u + y * v + z * w) / (Math.hypot(x, y, z) * Math.hypot(u, v, w))
  return (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI
}
export type PoseCheck = {
  kind: 'arm' | 'knee' | 'elbow' | 'shoulderLimit' | 'handsOnHips' | 'upright' | 'lean'
    | 'hinge' | 'levelShoulders' | 'stance' | 'armsLevel' | 'wristUp' | 'openArms' | 'foot' | 'grounded'
    | 'triangleArms' | 'palms' | 'lowerShoulder' | 'lowElbow' | 'lowWrist' | 'cactusElbow' | 'cactusWrist'
  cue: string
  ids: number[]
  ok: boolean | null
  angle?: { value: number; min: number; max: number }
  // Stance width or foot height, as a fraction of torso length.
  minimum?: number
  // Signed neutral shoulder slope in degrees, positive toward the right.
  restingSlope?: number
  // Triangle wrist height failures. An empty list indicates spread alone.
  failedWrists?: number[]
  // A previous limit failure still needs a sustained, visible recovery.
  pendingLimit?: boolean
}

// Keep the coaching result independent of drawing data. The camera reads both
// from one evaluation, including a single sample of the seated movement tracker.
export function evaluatePose(...args: Parameters<typeof evaluatePoseFrame>) {
  return evaluatePoseFrame(...args).result
}

export function evaluatePoseFrame(
  requested: Slug,
  normalized: Point[] = [],
  side: Side = 'RIGHT',
  world?: Point[],
  guardrails: readonly string[] | ComfortMode = [],
  framing?: Framing,
  { aspectRatio = 1, easier = false, observation }: {
    aspectRatio?: number
    easier?: boolean
    observation?: { lean: ReturnType<typeof seatedLeanTracker>; now: number; entry: number; cameraAspect?: number }
  } = {},
) {
  // A restriction may have arrived after the camera queued this frame.
  // Score and draw only the pose the user can now practise.
  const comfort = comfortMode(guardrails)
  const slug = adaptedPose(requested, comfort)
  // Check bounds before applying aspect correction. In landscape a visible
  // wrist near the right edge can legitimately have a corrected x above 1.
  const p = normalized.map((q) => ({
    ...q,
    x: q.x * aspectRatio,
    z: 0,
    visibility: inFrame(q) ? q.visibility : 0,
  }))
  // Anatomical right points toward decreasing x in unmirrored camera space.
  const a = side === 'RIGHT' ? 1 : 0,
    b = 1 - a
  // Keep each angle in a single coordinate system. A missing or degenerate
  // world joint only affects angles that use it, never an image-space check.
  function measureAngle(ids: number[], measure: (points: Point[]) => number) {
    if (world && ids.every(i => visible(world[i]) && Number.isFinite(world[i].z))) {
      const degrees = measure(world)
      if (Number.isFinite(degrees)) return degrees
    }
    return measure(p)
  }
  const jointAngle = (i: number, j: number, k: number) =>
    measureAngle([i, j, k], q => angle(q[i], q[j], q[k]))
  const rules: PoseCheck[] = []
  function rule(
    kind: PoseCheck['kind'],
    cue: string,
    ids: number[],
    test: () => boolean | number,
    min = 0,
    max = 180,
    aboveMaxCue = cue,
  ) {
    let ok: boolean | null = null
    let angle: PoseCheck['angle']
    if (ids.every((i) => visible(p[i]))) {
      const n = test()
      if (typeof n === 'boolean') ok = n
      else if (Number.isFinite(n)) {
        angle = { value: n, min, max }
        ok = n >= min - 1e-6 && n <= max + 1e-6
        if (n > max + 1e-6) cue = aboveMaxCue
      }
    }
    const result: PoseCheck = { kind, cue, ids, ok, angle }
    rules.push(result)
    return result
  }
  function bend(
    kind: PoseCheck['kind'],
    cue: string,
    i: number,
    j: number,
    k: number,
    min: number,
    max = 180,
  ) {
    rule(kind, cue, [i, j, k], () => jointAngle(i, j, k), min, max)
  }
  const variation = armVariation(slug, comfort, easier)
  const gentleShoulder = !!variation
  const shallower = easier || comfort.back ? 8 : 0
  let missingMovement = false
  const both = [0, 1]
  const kneeChecks: number[] = []
  let deepKnee: string | undefined
  function knee(i: number, min: number, max = 180) {
    const ids = [23 + i, 25 + i, 27 + i]
    kneeChecks.push(rules.length)
    const warrior = slug === 'warrior-i' || slug === 'warrior-ii'
    if (max === 180 && !comfort.knees) {
      bend(
        'knee', warrior ? 'Straighten your back leg' : 'Straighten your leg',
        ids[0], ids[1], ids[2],
        min - (easier ? 10 : 0),
      )
      return
    }
    const which = warrior ? 'front' : i ? 'right' : 'left'
    // A gentler bend permits a larger angle without asking someone already
    // below the lower limit to sink any deeper.
    const upper = comfort.knees ? 180 : easier ? (slug === 'tree' ? 155 : 165) : max
    const ease = 'Straighten your ' + which + ' knee slightly'
    const check = rule(
      'knee', ease,
      ids,
      () => jointAngle(ids[0], ids[1], ids[2]),
      comfort.knees ? Math.max(145, min) : min, upper,
      comfort.knees ? ease : 'Bend your ' + which + ' knee a little more',
    )
    // Ease an over-bent knee before asking for more bend on the other side.
    if (check.ok === false && check.cue === ease) deepKnee ??= ease
  }
  const shoulderLimit = 'Keep your arms at or below shoulder height'
  const balanceLimit = 'Keep both feet on the ground'
  const bendLimit = 'Ease out of the side bend slightly'
  const hingeLimit = 'Lift your chest a little'
  function limitArms() {
    both.forEach(i => {
      const shoulder = 11 + i, arm = [13 + i, 15 + i]
      const seen = arm.filter(j => visible(p[j]))
      if (!seen.length || (framing !== 'upper' && seen.length < 2)) missingMovement = true
      // Any visible joint can violate the limit. Only a fully observed
      // arm can confirm recovery, even when scoring the visible upper body.
      const joints = arm.map(j => visible(p[shoulder]) && visible(p[j])
        ? p[j].y >= p[shoulder].y - 0.02 : null)
      const ok = joints.includes(false) ? false : joints.includes(null) ? null : true
      // Observe both even when the first is unsafe. A safe elbow cannot
      // resolve an earlier wrist violation, or vice versa.
      const pendingLimit = observation && arm
        .map((id, j) => observation.lean.armLimit(id, joints[j], observation.now))
        .includes(true)
      rules.push({ kind: 'shoulderLimit', cue: shoulderLimit, ids: [shoulder, ...arm], ok, pendingLimit })
    })
  }
  function arm(i: number, min: number, max = 180) {
    // Never ask for a high reach in a low-arm variation.
    if (gentleShoulder && max > 40) return
    const cue = max <= 40
      ? 'Relax your arms'
      : max < 130 ? 'Reach out at shoulder height' : 'Reach higher'
    const hip = 23 + i, shoulder = 11 + i, elbow = 13 + i
    if (framing === 'upper' && !visible(p[hip])) {
      // At laptop distance only evaluate the visible arm's direction relative
      // to vertical. Never infer an off-screen hip from the world skeleton.
      const ids = [shoulder, elbow]
      rule('arm', cue, ids, () => measureAngle(ids, q =>
        angle({ ...q[shoulder], y: q[shoulder].y + 1 }, q[shoulder], q[elbow]),
      ), min, max)
      return
    }
    bend('arm', cue, hip, shoulder, elbow, min, max)
  }
  const torso = [11, 12, 23, 24]
  const dx = () => (p[11].x + p[12].x - p[23].x - p[24].x) / 2
  const dy = () => (p[23].y + p[24].y - p[11].y - p[12].y) / 2
  const length = () => Math.hypot(dx(), dy())
  function handsOnHips(i: number) {
    const shoulder = 11 + i, elbow = 13 + i, wrist = 15 + i, hip = 23 + i
    const placement = rule('handsOnHips', 'Rest your hands on your hips', [...torso, elbow, wrist], () => {
      // A hanging wrist can project onto the hip. Look for a bent elbow
      // as well as a hand near the waist on the same side.
      const distance = Math.hypot(p[wrist].x - p[hip].x, p[wrist].y - p[hip].y)
      return length() > 0 && distance <= 0.4 * length() && jointAngle(shoulder, elbow, wrist) <= 155
    })
    if (placement.ok === null) missingMovement = true
  }
  const torsoTilt = (directed: boolean) =>
    length() ? Math.atan2(directed ? dx() * (a ? -1 : 1) : Math.abs(dx()), dy()) * 180 / Math.PI : NaN
  function tilt(min: number, max: number, directed = false) {
    const check = rule(
      directed ? 'lean' : 'upright',
      directed
        ? 'Lean toward your ' + side.toLowerCase()
        : 'Adjust your torso angle',
      torso,
      () => torsoTilt(directed),
      Math.max(0, min - shallower), max,
      directed ? bendLimit : 'Adjust your torso angle',
    )
    if (directed && check.ok === null) missingMovement = true
  }
  // Shoulder span is a visible scale reference even when the desk hides
  // both hips. Projected height and lean keep their on-screen direction.
  const span = () => Math.abs(p[11].x - p[12].x)
  const croppedStretch = framing === 'upper' && !torso.every(i => visible(p[i]))
  const calibratedStretch = slug === 'seated-side-stretch' &&
    (gentleShoulder || comfort.back || croppedStretch)
  const minimumLean = shallower ? 2 : gentleShoulder ? 3 : 7
  const maximumLean = comfort.back ? 20 : 32
  // Check the direction above and below the shoulders independently. The
  // midpoint of the ears (or eyes) is less sensitive to a turn of the nose.
  function upperBodyTilts() {
    const [left, right] = visible(p[7]) && visible(p[8]) ? [7, 8] : [2, 5]
    if (!visible(p[left]) || !visible(p[right])) return
    const headX = p[11].x + p[12].x - p[left].x - p[right].x
    const headY = p[11].y + p[12].y - p[left].y - p[right].y
    if (headY <= 0) return
    // Sum the vectors to lowered elbows and wrists so hands resting on the
    // thighs have more weight. Ignore raised or nearly level joints.
    let armX = 0, armY = 0
    for (const i of both) {
      const shoulder = p[11 + i]
      for (const j of [13 + i, 15 + i]) {
        if (!visible(p[j]) || p[j].y - shoulder.y <= 0.2 * span()) continue
        armX += p[j].x - shoulder.x
        armY += p[j].y - shoulder.y
      }
    }
    if (armY > 0) return {
      head: Math.atan2(headX, headY) * 180 / Math.PI,
      arms: Math.atan2(armX, armY) * 180 / Math.PI,
    }
  }
  let movement = 0
  if (observation && slug.startsWith('seated-')) {
    // Capture neutral even during Namaste and before a temporary request to
    // lower the arms. Only use image landmarks visible in the camera card.
    const headVisible = [0, 11, 12].every(i => visible(p[i])) && span() > 0
    // object-fit: cover centres the feed and may crop it horizontally.
    const cameraAspect = observation.cameraAspect ?? aspectRatio
    const width = Math.max(cameraAspect, aspectRatio)
    const sample = headVisible ? {
      nose: (aspectRatio / 2 - p[0].x) / width,
      span: span() / width,
      headHeight: ((p[11].y + p[12].y) / 2 - p[0].y) / width,
      slope: Math.atan2(p[12].y - p[11].y, span()) * 180 / Math.PI,
      overShoulders: ((p[11].x + p[12].x) / 2 - p[0].x) / width,
      upperTilts: upperBodyTilts(),
      hips: torso.every(i => visible(p[i])) ? {
        tilt: Math.atan2(-dx(), dy()) * 180 / Math.PI,
        overHips: ((p[23].x + p[24].x) / 2 - p[0].x) / width,
      } : undefined,
    } : undefined
    movement = observation.lean.observe(sample, observation.now, cameraAspect, observation.entry, side,
      calibratedStretch ? minimumLean : 0, maximumLean)
  }
  function chairHinge() {
    // Smaller z is closer to the camera. A forward hinge moves the shoulder
    // midpoint towards us even though it may stay directly above the hips in x.
    for (const q of [world, normalized]) {
      if (!q || !torso.every(i => visible(q[i]) && Number.isFinite(q[i].z))) continue
      const height = q[23].y + q[24].y - q[11].y - q[12].y
      const depth = q[23].z! + q[24].z! - q[11].z! - q[12].z!
      // World axes share units. Image z uses the width, whereas y uses height.
      const forward = q === world ? depth : depth * aspectRatio
      if (height || forward) return Math.atan2(forward, height) * 180 / Math.PI
    }
    // Without depth, estimate foreshortening relative to an upright torso
    // of roughly 1.5 shoulder widths. A sideways shift alone is not a hinge.
    const upright = 1.5 * span()
    if (!upright) return NaN
    if (dy() <= 0) return 90
    return Math.acos(Math.min(1, length() / upright)) * 180 / Math.PI
  }
  function sitTall() {
    rule('upright', 'Sit tall', torso, () => torsoTilt(false), 0, 12)
    rule('levelShoulders', 'Relax and level your shoulders', [11, 12], () =>
      Math.abs(p[11].y - p[12].y) <= span() * 0.2,
    )
  }
  function wide() {
    const minimum = easier ? 0.7 : comfort.balance && slug === 'five-pointed-star' ? 0.9 : 1.2
    const stance = rule(
      'stance', 'Step your feet wider', [...torso, 27, 28],
      () => Math.abs(p[27].x - p[28].x) > length() * minimum,
    )
    stance.minimum = minimum
    return stance
  }
  if (comfort.shoulders || gentleShoulder) limitArms()
  switch (slug) {
    case 'mountain':
      both.forEach((i) => {
        knee(i, 155)
        arm(i, 0, easier ? 105 : 40)
      })
      tilt(0, 12)
      break
    case 'raised-arms':
      if (gentleShoulder) break
      if (easier) {
        rule('armsLevel', 'Reach out at shoulder height', [11, 12, 15, 16], () =>
          both.some((i) => p[15 + i].y <= p[11 + i].y + 0.02),
        )
        break
      }
      both.forEach((i) => {
        arm(i, 145)
        bend('elbow', 'Straighten your elbows', 11 + i, 13 + i, 15 + i, 145)
        rule(
          'wristUp', 'Lift your wrists',
          [11 + i, 15 + i],
          () => p[15 + i].y < p[11 + i].y,
        )
      })
      break
    case 'five-pointed-star': {
      both.forEach((i) => {
        if (variation === 'hips') handsOnHips(i)
        else if (gentleShoulder) {
          const shoulder = 11 + i, elbow = 13 + i, wrist = 15 + i
          const opening = rule('openArms', 'Open your arms gently to the sides', [11, 12, elbow, wrist], () => {
            const outward = i ? -1 : 1
            return span() > 0 &&
              (p[elbow].x - p[shoulder].x) * outward >= 0.2 * span() &&
              (p[wrist].x - p[elbow].x) * outward >= 0.15 * span()
          })
          if (opening.ok === null) missingMovement = true
        } else arm(i, 75, 105)
        knee(i, 150)
      })
      // Both the stance and the arm placement define a modified Star.
      const stance = wide()
      if (gentleShoulder && stance.ok === null) missingMovement = true
      break
    }
    case 'warrior-ii':
      knee(a, 90, 130)
      knee(b, 150)
      both.forEach((i) => arm(i, 70, 110))
      tilt(0, 15)
      break
    case 'goddess':
      both.forEach((i) => knee(i, 95, 145))
      wide()
      tilt(0, 15)
      break
    case 'standing-side-bend':
      tilt(12, 35, true)
      if (!easier) arm(b, 140)
      break
    case 'tree': {
      knee(b, 150)
      knee(a, 35, 105)
      const minimum = easier ? -0.05 : 0.1
      const foot = rule(
        'foot', 'Lift your ' + side.toLowerCase() + ' foot',
        [...torso, 27, 28],
        () => p[27 + b].y - p[27 + a].y > length() * minimum,
      )
      foot.minimum = minimum
      break
    }
    case 'triangle': {
      both.forEach((i) => knee(i, 145))
      tilt(30, 70, true)
      if (gentleShoulder) break
      let failedWrists: number[] = []
      const arms = rule(
        'triangleArms', 'Reach one hand down and the other up',
        [11, 12, 15, 16],
        () => {
          const wrong = both.filter(i => i === a
            ? p[15 + i].y <= p[11 + i].y : p[15 + i].y >= p[11 + i].y)
          failedWrists = wrong.map(i => 15 + i)
          return !wrong.length && measureAngle([11, 12, 15, 16], q => angle(q[15], {
            x: (q[11].x + q[12].x) / 2,
            y: (q[11].y + q[12].y) / 2,
            z: (q[11].z! + q[12].z!) / 2,
          }, q[16])) >= 140
        },
      )
      if (arms.ok === false) arms.failedWrists = failedWrists
      break
    }
    case 'chair':
      // Both knees bend in Chair. Picking only the nearer leg can hide an
      // over-bend on the other side while asking for a deeper squat.
      both.forEach((i) => knee(i, 95, 145))
      rule('hinge', 'Lean forward slightly from your hips', torso, chairHinge,
        10 - shallower, 50, hingeLimit)
      both.forEach((i) => arm(i, 130))
      break
    case 'warrior-i':
      knee(a, 90, 135)
      knee(b, 140)
      if (variation === 'hips') both.forEach(handsOnHips)
      else both.forEach((i) => arm(i, 135))
      break
    case 'seated-namaste': {
      sitTall()
      if (easier) break
      const cue = 'Bring your palms together at your chest'
      rule('palms', cue, [11, 12, 15, 16], () => {
        const width = span()
        const centre = (p[11].x + p[12].x) / 2
        const top = (p[11].y + p[12].y) / 2
        return Math.hypot(p[15].x - p[16].x, p[15].y - p[16].y) <= 0.45 * width &&
          [15, 16].every(i =>
            Math.abs(p[i].x - centre) <= 0.35 * width &&
            p[i].y >= top - 0.1 * width && p[i].y <= top + 0.95 * width,
          )
      })
      // Hands extended straight towards the camera can also overlap in 2D.
      both.forEach(i => bend('palms', cue, 11 + i, 13 + i, 15 + i, 0, 145))
      break
    }
    case 'seated-side-stretch': {
      const cue = 'Lean toward your ' + side.toLowerCase()
      const restingSlope = observation?.lean.restingSlope
      const needsCenter = calibratedStretch && observation && restingSlope === undefined
      const lean = calibratedStretch
        ? rule('lean', needsCenter ? 'Sit tall' : cue, croppedStretch ? [0, 11, 12] : [0, ...torso],
          () => !croppedStretch && torsoTilt(true) > maximumLean ? torsoTilt(true) : movement,
          minimumLean, maximumLean, bendLimit)
        : rule('lean', cue, torso, () => torsoTilt(true), minimumLean, maximumLean, bendLimit)
      if (croppedStretch) lean.restingSlope = restingSlope
      if (lean.ok === null) missingMovement = true
      rule('lowerShoulder', 'Relax your lower shoulder', [11, 12], () => {
        const restingDifference = (a ? 1 : -1) * Math.tan((restingSlope ?? 0) * Math.PI / 180)
        return p[11 + a].y - p[11 + b].y >= (restingDifference - 0.12) * span()
      })
      if (!gentleShoulder) arm(b, 125)
      break
    }
    case 'seated-cactus':
      sitTall()
      // Level shoulders alone also describe a resting pose. Look for both
      // forearms opening away from the body with the elbows tucked low.
      if (![11, 12, 13, 14, 15, 16].every(i => visible(p[i]))) missingMovement = true
      both.forEach(i => {
        const shoulder = 11 + i, elbow = 13 + i, wrist = 15 + i
        if (gentleShoulder) {
          rule('lowElbow', 'Relax your arms', [11, 12, elbow, wrist], () =>
            Math.abs(p[elbow].x - p[shoulder].x) <= 0.5 * span() &&
            p[elbow].y >= p[shoulder].y + 0.25 * span() &&
            p[wrist].y >= p[shoulder].y + 0.1 * span(),
          )
          rule('lowWrist', 'Open your chest gently', [11, 12, elbow, wrist], () =>
            (p[wrist].x - p[elbow].x) * (i ? -1 : 1) > 0.1 * span() &&
            jointAngle(shoulder, elbow, wrist) <= 155,
          )
          return
        }
        rule('cactusElbow', 'Bring your elbows level with your shoulders', [11, 12, elbow], () =>
          Math.abs(p[elbow].y - p[shoulder].y) <= 0.28 * span(),
        )
        rule('cactusElbow', 'Open your chest gently', [11, 12, elbow], () =>
          (p[elbow].x - p[shoulder].x) * (i ? -1 : 1) > 0.2 * span(),
        )
        bend('cactusWrist', 'Bend your elbows to a right angle', shoulder, elbow, wrist, 75, 115)
        rule('cactusWrist', 'Lift your wrists', [elbow, wrist], () => p[wrist].y < p[elbow].y)
      })
      break
  }
  // Even poses primarily assessed at the arms or torso must respect a
  // visible knee limit. Avoid adding leg checks to seated desk practice.
  if (comfort.knees && !kneeChecks.length && !slug.startsWith('seated-'))
    both.forEach(i => knee(i, 145))
  if (comfort.balance && !slug.startsWith('seated-')) {
    // A visibly lifted ankle at or above the other knee contradicts the
    // grounded variation. Don't infer foot placement from a cropped frame.
    const feet = rule('grounded', balanceLimit, [25, 26, 27, 28], () =>
      p[27].y > p[26].y && p[28].y > p[25].y)
    if (feet.ok === null) missingMovement = true
  }
  // Close-up mode: score only the checks whose landmarks are visible and skip
  // (never penalize) checks that need off-screen knees or ankles.
  const partial = framing === 'upper'
  const seen = rules.filter((r) => r.ok !== null)
  const missingLegs =
    legPoses.includes(slug) && kneeChecks.some((i) => rules[i].ok === null)
  // Level shoulders alone cannot verify Namaste. The easier variation
  // deliberately rests hands on thighs, which may be below a desk.
  const missingPalms = slug === 'seated-namaste' && !easier && framing !== 'none' &&
    visible(p[11]) && visible(p[12]) && (!visible(p[15]) || !visible(p[16]))
  const observable =
    framing !== 'none' && !missingMovement && !missingLegs && !missingPalms && seen.length > 0 &&
    (partial || seen.length === rules.length)
  const failed = rules.filter((r) => r.ok === false)
  // A missing ankle can prevent scoring while a hinge or the other knee
  // is visibly over its limit. Only checks with observed joints can fail.
  const limit = failed[0]?.cue === shoulderLimit ? shoulderLimit
    : deepKnee ?? failed.find(r => r.cue === bendLimit || r.cue === hingeLimit || r.cue === balanceLimit)?.cue
  // Keep an unresolved limit in the denominator without claiming that a
  // hidden joint is still visibly failing. Practice can continue without
  // awarding perfect time or confirming recovery from an unknown observation.
  const scored = partial ? rules.filter(r => r.ok !== null || r.pendingLimit) : rules
  const passed = scored.filter(r => r.ok && !r.pendingLimit)
  const result = {
    framing,
    partial,
    score: observable
      ? Math.round(100 * passed.length / scored.length)
      : null,
    isAligned: observable && !partial && passed.length === scored.length,
    primaryCueKey: framing !== 'none' && limit ? limit
      : missingPalms ? 'Show both hands at chest level'
      : observable ? (failed[0]?.cue ?? null) : null,
    side,
    jointFeedback: rules.map(({ cue, ids, ok }) => ({ cue, ids, ok })),
  }
  return { result, checks: rules, slug }
}
