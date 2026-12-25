import type { Slug } from '../catalog'
import type { Side } from './mirrorMath'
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
//  none  - shoulders (or head) not visible
export function detectFraming(raw: Point[]): Framing {
  const head = inFrame(raw[0])
  const shoulders = inFrame(raw[11]) && inFrame(raw[12])
  if (!head || !shoulders) return 'none'
  const hips = inFrame(raw[23]) && inFrame(raw[24])
  const knees = inFrame(raw[25]) && inFrame(raw[26])
  const ankles = inFrame(raw[27]) && inFrame(raw[28])
  if (hips && knees && ankles) return 'full'
  const arms = [13, 14, 15, 16].filter((i) => inFrame(raw[i])).length >= 2
  return hips || arms ? 'upper' : 'none'
}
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
      z: mix(a.z ?? 0, p.z ?? 0),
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
export function evaluatePose(
  slug: Slug,
  normalized: Point[] = [],
  side: Side = 'RIGHT',
  world?: Point[],
  guardrails: readonly string[] = [],
  framing?: Framing,
  { aspectRatio = 1, easier = false } = {},
) {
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
  const joints =
    ['chair', 'warrior-i'].includes(slug) && world?.length
      ? world
      : p
  const rules: { cue: string; ids: number[]; ok: boolean | null }[] = []
  function rule(
    cue: string,
    ids: number[],
    test: () => boolean | number,
    min = 0,
    max = 180,
    aboveMaxCue = cue,
  ) {
    let ok: boolean | null = null
    if (ids.every((i) => visible(p[i]) && visible(joints[i]))) {
      const n = test()
      if (typeof n === 'boolean') ok = n
      else if (Number.isFinite(n)) {
        ok = n >= min - 1e-6 && n <= max + 1e-6
        if (n > max + 1e-6) cue = aboveMaxCue
      }
    }
    const result = { cue, ids, ok }
    rules.push(result)
    return result
  }
  function bend(
    cue: string,
    i: number,
    j: number,
    k: number,
    min: number,
    max = 180,
  ) {
    rule(cue, [i, j, k], () => angle(joints[i], joints[j], joints[k]), min, max)
  }
  const gentleKnee = easier || guardrails.includes('knee-gentle')
  const gentleShoulder = guardrails.includes('shoulder-gentle')
  const balance = easier || guardrails.includes('balance-support')
  const back = easier || guardrails.includes('back-gentle') ? 8 : 0
  const both = [0, 1]
  const kneeChecks: number[] = []
  let deepKnee: string | undefined
  function knee(i: number, min: number, max = 180) {
    const ids = [23 + i, 25 + i, 27 + i]
    kneeChecks.push(rules.length)
    const warrior = slug === 'warrior-i' || slug === 'warrior-ii'
    if (max === 180) {
      bend(
        warrior ? 'Straighten your back leg' : 'Straighten your leg',
        ids[0], ids[1], ids[2],
        min - (gentleKnee || (balance && slug === 'tree') ? 10 : 0),
      )
      return
    }
    const which = warrior ? 'front' : i ? 'right' : 'left'
    // A gentler bend permits a larger angle without asking someone already
    // below the lower limit to sink any deeper.
    const upper =
      slug === 'tree'
        ? balance ? 155 : max
        : easier ? 165 : gentleKnee ? max + 20 : max
    const ease = 'Straighten your ' + which + ' knee slightly'
    const check = rule(
      ease,
      ids,
      () => angle(joints[ids[0]], joints[ids[1]], joints[ids[2]]),
      min, upper,
      'Bend your ' + which + ' knee a little more',
    )
    // Ease an over-bent knee before asking for more bend on the other side.
    if (check.ok === false && check.cue === ease) deepKnee ??= ease
  }
  function limitArms() {
    both.forEach((i) =>
      rule(
        'Keep your arms at or below shoulder height',
        [11 + i, 13 + i, 15 + i],
        () => Math.min(p[13 + i].y, p[15 + i].y) >= p[11 + i].y - 0.02,
      ),
    )
  }
  function arm(i: number, min: number, max = 180) {
    if (gentleShoulder && min >= 130) return
    if (gentleShoulder && min > 0) min = 35
    const cue = max <= 40
      ? 'Relax your arms'
      : max < 130 ? 'Reach out at shoulder height' : 'Reach higher'
    const hip = 23 + i, shoulder = 11 + i, elbow = 13 + i
    if (framing === 'upper' && !visible(p[hip])) {
      // At laptop distance only evaluate the visible arm's direction relative
      // to vertical. Never infer an off-screen hip from the world skeleton.
      rule(cue, [shoulder, elbow], () => {
        const dx = p[elbow].x - p[shoulder].x
        const dy = p[elbow].y - p[shoulder].y
        return dx || dy ? Math.atan2(Math.abs(dx), dy) * 180 / Math.PI : NaN
      }, min, max)
      return
    }
    bend(cue, hip, shoulder, elbow, min, max)
  }
  const torso = [11, 12, 23, 24]
  const dx = () => (p[11].x + p[12].x - p[23].x - p[24].x) / 2
  const dy = () => (p[23].y + p[24].y - p[11].y - p[12].y) / 2
  const length = () => Math.hypot(dx(), dy())
  const tilt = (min: number, max: number, directed = false) =>
    rule(
      directed
        ? 'Lean toward your ' + side.toLowerCase()
        : 'Adjust your torso angle',
      torso,
      () =>
        length()
          ? (Math.atan2(directed ? dx() * (a ? -1 : 1) : Math.abs(dx()), dy()) *
              180) /
            Math.PI
          : NaN,
      min - back,
      max + back,
    )
  const wide = () =>
    rule(
      'Step your feet wider',
      [...torso, 27, 28],
      () =>
        Math.abs(p[27].x - p[28].x) >
        length() * (easier ? 0.7 : balance && slug === 'five-pointed-star' ? 0.9 : 1.2),
    )
  if (gentleShoulder) limitArms()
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
        rule('Reach out at shoulder height', [11, 12, 15, 16], () =>
          both.some((i) => p[15 + i].y <= p[11 + i].y + 0.02),
        )
        break
      }
      both.forEach((i) => {
        arm(i, 145)
        bend('Straighten your elbows', 11 + i, 13 + i, 15 + i, 145)
        rule(
          'Lift your wrists',
          [11 + i, 15 + i],
          () => p[15 + i].y < p[11 + i].y,
        )
      })
      break
    case 'five-pointed-star':
      both.forEach((i) => {
        arm(i, easier ? 0 : 75, 105)
        knee(i, 150)
      })
      wide()
      break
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
    case 'tree':
      knee(b, 150)
      knee(a, 35, 105)
      rule(
        'Lift your ' + side.toLowerCase() + ' foot',
        [...torso, 27, 28],
        () => p[27 + b].y - p[27 + a].y > length() * (balance ? -0.05 : 0.1),
      )
      break
    case 'triangle':
      both.forEach((i) => knee(i, 145))
      tilt(30, 70, true)
      if (gentleShoulder) break
      rule(
        'Reach one hand down and the other up',
        [11, 12, 15, 16],
        () =>
          p[15 + a].y > p[11 + a].y &&
          p[15 + b].y < p[11 + b].y &&
          angle(
            p[15],
            { x: (p[11].x + p[12].x) / 2, y: (p[11].y + p[12].y) / 2 },
            p[16],
          ) >= 140,
      )
      break
    case 'chair':
      // Both knees bend in Chair. Picking only the nearer leg can hide an
      // over-bend on the other side while asking for a deeper squat.
      both.forEach((i) => knee(i, 95, 145))
      tilt(10, 50)
      both.forEach((i) => arm(i, 130))
      break
    case 'warrior-i':
      knee(a, 90, 135)
      knee(b, 140)
      if (!easier) both.forEach((i) => arm(i, 135))
  }
  // Close-up mode: score only the checks whose landmarks are visible and skip
  // (never penalize) checks that need off-screen knees or ankles.
  const partial = framing === 'upper'
  const seen = rules.filter((r) => r.ok !== null)
  const missingLegs =
    legPoses.includes(slug) && kneeChecks.some((i) => rules[i].ok === null)
  const observable =
    framing !== 'none' && !missingLegs && seen.length > 0 &&
    (partial || seen.length === rules.length)
  const failed = rules.filter((r) => r.ok === false)
  const scored = partial ? seen : rules
  return {
    framing,
    partial,
    score: observable
      ? Math.round(100 * (1 - failed.length / scored.length))
      : null,
    isAligned: observable && !partial && !failed.length,
    primaryCueKey: observable ? (deepKnee ?? failed[0]?.cue ?? null) : null,
    side,
    jointFeedback: rules,
  }
}
