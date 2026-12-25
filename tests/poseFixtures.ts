import type { Slug } from '../src/catalog'
import type { Point } from '../src/engine/poseEvaluator'

// Preserve the angles while placing each figure inside a normalized video frame.
export function position(x: number, y: number): Point {
  return { x: 0.5 + x / 24, y: (y + 10) / 24, visibility: 1 }
}
// Reverse both camera x and anatomical left/right landmark indices.
export function reflectBody(p: Point[]) {
  return p.map((q, i) => {
    const from = i < 11 ? q : p[i % 2 ? i + 1 : i - 1]
    return { ...from, x: 1 - from.x }
  })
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
