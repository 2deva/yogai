import type { Slug } from '../src/catalog'
import { evaluatePose, type Framing, type Point } from '../src/engine/poseEvaluator'
import { seatedLeanTracker } from '../src/engine/seatedLean'
import type { Side } from '../src/engine/mirrorMath'

// Preserve the angles while placing each figure inside a normalized video frame.
export function position(x: number, y: number): Point {
  return { x: 0.5 + x / 24, y: (y + 10) / 24, visibility: 1 }
}
export function handsOnHips(points: Point[]) {
  for (const i of [0, 1]) {
    points[13 + i] = position(i ? -2 : 2, -2)
    points[15 + i] = { ...points[23 + i] }
  }
}
// Reverse both camera x and anatomical left/right landmark indices.
export function reflectBody(p: Point[]) {
  return p.map((q, i) => {
    const from = i < 11 ? q : p[i % 2 ? i + 1 : i - 1]
    return { ...from, x: 1 - from.x }
  })
}
// Rotate the head, shoulders and lowered arms about the pelvis in image
// pixels. The same physical angle projects differently on a wide webcam.
export function gentleLean(side: Side = 'RIGHT', degrees = 8, ratio = 1) {
  const p = fixture('mountain')
  const angle = (side === 'RIGHT' ? 1 : -1) * degrees * Math.PI / 180
  const c = Math.cos(angle), s = Math.sin(angle)
  for (const q of p.slice(0, 23)) {
    const x = (q.x - 0.5) * ratio, y = q.y - p[23].y
    q.x = 0.5 + (x * c + y * s) / ratio
    q.y = p[23].y + y * c - x * s
  }
  return p
}

export function raisedLean(side: Side = 'RIGHT', degrees = 8, ratio = 1) {
  const p = gentleLean(side, degrees, ratio)
  const i = side === 'RIGHT' ? 0 : 1
  const shoulder = p[11 + i]
  const reach = (i ? 1 : -1) * 0.02 / ratio
  p[13 + i] = { ...shoulder, x: shoulder.x + reach, y: shoulder.y - 0.08 }
  p[15 + i] = { ...shoulder, x: shoulder.x + reach * 2, y: shoulder.y - 0.16 }
  return p
}

// A settled neutral entry followed by three new camera samples at 10 Hz.
export function observedSeatedPose(
  slug: Slug, p: Point[], side: Side, guardrails: readonly string[], framing: Framing, easier = false,
) {
  const lean = seatedLeanTracker()
  const observe = (points: Point[], now: number) =>
    evaluatePose(slug, points, side, undefined, guardrails, framing, { easier, observation: { lean, now, entry: 0 } })
  const neutral = fixture('mountain').slice(0, p.length)
  for (const now of [0, 100, 200, 300]) observe(neutral, now)
  observe(p, 400)
  observe(p, 500)
  return observe(p, 600)
}
export function fixture(slug: Slug) {
  const p: Point[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.1,
    visibility: 1,
  }))
  const set = (i: number, x: number, y: number) =>
    (p[i] = position(x, y))
  const lean =
    slug === 'triangle'
      ? -4
      : ['standing-side-bend', 'seated-side-stretch'].includes(slug)
        ? -1.8
        : 0
  for (const i of [0, 1]) {
    const sign = i ? -1 : 1,
      x = sign + lean
    set(23 + i, sign, 0)
    // The forward hinge in front-facing Chair shortens the projected torso.
    set(11 + i, x, slug === 'chair' ? -2.5 : -4)
    set(25 + i, sign, 3)
    set(27 + i, sign, 6)
    set(13 + i, x, -2)
    set(15 + i, x, 0)
    if (
      ['raised-arms', 'warrior-i', 'chair'].includes(slug) ||
      (['standing-side-bend', 'seated-side-stretch'].includes(slug) && i === 0)
    ) {
      set(13 + i, x + lean / 2, -6)
      set(15 + i, x + lean, -8)
    }
    if (['warrior-ii', 'five-pointed-star'].includes(slug)) {
      set(13 + i, x + sign * 2, -4)
      set(15 + i, x + sign * 4, -4)
    }
    if (slug === 'five-pointed-star') {
      set(25 + i, sign * 2, 3)
      set(27 + i, sign * 3, 6)
    }
    if (
      slug === 'goddess' ||
      slug === 'chair' ||
      (i && slug.startsWith('warrior'))
    ) {
      set(25 + i, sign * 4, 1.5)
      set(27 + i, sign * 4, 5)
    }
    if (slug === 'triangle') set(15 + i, x, -4 - sign * 4)
    if (slug === 'seated-namaste') set(15 + i, sign * 0.15, -3)
    if (slug === 'seated-cactus') {
      set(13 + i, x + sign * 2, -4)
      set(15 + i, x + sign * 2, -6)
    }
  }
  if (slug === 'tree') {
    set(26, -3, 2)
    set(28, 0, 3)
  }
  return p
}
