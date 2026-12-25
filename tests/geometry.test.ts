import { describe, it, expect } from 'vitest'
import {
  containRect,
  projectContain,
  screenX,
  shouldFlipDemo,
} from '../src/engine/mirrorMath'
import { evaluatePose, smooth, type Point } from '../src/engine/poseEvaluator'
import { poses, type Slug } from '../src/catalog'
it('centers a tall video in a wide box before reflection', () => {
  expect(containRect(100, 200, 500, 200)).toEqual({
    x: 200,
    y: 0,
    width: 100,
    height: 200,
  })
  const p = projectContain({ x: 0.2, y: 0.6 }, 100, 200, 500, 200)
  expect(p).toEqual({ x: 220, y: 120 })
  expect(screenX(p.x, 500)).toBe(280)
})
it('centers wide video vertically', () => {
  expect(containRect(200, 100, 100, 200)).toEqual({
    x: 0,
    y: 75,
    width: 100,
    height: 50,
  })
  expect(projectContain({ x: 0.3, y: 0.4 }, 200, 100, 100, 200)).toEqual({
    x: 30,
    y: 95,
  })
})
it('matches only asymmetric clips to the requested side', () => {
  expect(poses.filter((p) => shouldFlipDemo(p, 'LEFT')).length).toBe(5)
  expect(poses.some((p) => shouldFlipDemo(p, 'RIGHT'))).toBe(false)
  expect(shouldFlipDemo({ activeScreenSide: 'LEFT' }, 'RIGHT')).toBe(true)
})
function fixture(slug: Slug) {
  const p: Point[] = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    visibility: 1,
  }))
  const set = (i: number, x: number, y: number) =>
    (p[i] = { x, y, visibility: 1 })
  const lean =
    slug === 'triangle'
      ? -4
      : ['chair', 'standing-side-bend'].includes(slug)
        ? -1.8
        : 0
  for (const i of [0, 1]) {
    const sign = i ? -1 : 1,
      x = sign + lean
    set(23 + i, sign, 0)
    set(11 + i, x, -4)
    set(25 + i, sign, 3)
    set(27 + i, sign, 6)
    set(13 + i, x, -2)
    set(15 + i, x, 0)
    if (
      ['raised-arms', 'warrior-i', 'chair', 'standing-side-bend'].includes(slug)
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
  }
  if (slug === 'tree') {
    set(26, -3, 2)
    set(28, 0, 3)
  }
  return p
}
describe.each(poses)('$slug', ({ slug, activeScreenSide }) => {
  it('accepts aligned geometry', () => {
    const p = fixture(slug)
    expect(evaluatePose(slug, p)).toMatchObject({
      score: 100,
      isAligned: true,
      primaryCueKey: null,
    })
    if (activeScreenSide) {
      expect(evaluatePose(slug, p, 'LEFT').isAligned).toBe(false)
      const reflected = p.map((_, i) => ({
        ...p[i % 2 ? i + 1 : i - 1],
        x: -(p[i % 2 ? i + 1 : i - 1]?.x ?? 0),
      }))
      expect(evaluatePose(slug, reflected, 'LEFT').isAligned).toBe(true)
    }
  })
  it('cues a visible error', () => {
    const p = fixture(slug)
    const joint =
      slug === 'raised-arms'
        ? 15
        : slug === 'standing-side-bend'
          ? 11
          : slug === 'chair'
            ? 25
            : 26
    p[joint] = { x: 9, y: 12 }
    const result = evaluatePose(slug, p)
    expect(result.isAligned).toBe(false)
    expect(result.primaryCueKey).toBeTruthy()
  })
  it('does not correct hidden joints', () => {
    const p = fixture(slug)
    p[23].visibility = 0.54
    expect(evaluatePose(slug, p).score).toBeNull()
    expect(evaluatePose(slug, []).primaryCueKey).toBeNull()
  })
})
it('smooths positions while keeping current confidence', () => {
  expect(
    smooth([{ x: 0, y: 0 }], [{ x: 10, y: 20, visibility: 0.55 }])[0],
  ).toMatchObject({ x: 3.5, y: 7, visibility: 0.55 })
  expect(
    smooth([{ x: 0, y: 0 }], [{ x: 10, y: 20, visibility: 0.2 }])[0].x,
  ).toBe(10)
})
it('allows a shallower Warrior II bend only with knee comfort enabled', () => {
  const p = fixture('warrior-ii')
  p[26] = { x: -2.25, y: 1.5 }
  p[28] = { x: -2.25, y: 5 }
  const strict = evaluatePose('warrior-ii', p)
  expect(strict.primaryCueKey).toBe('Adjust your knee bend')
  expect(evaluatePose('warrior-ii', p, 'RIGHT', undefined, [])).toEqual(strict)
  expect(
    evaluatePose('warrior-ii', p, 'RIGHT', undefined, ['knee-gentle'])
      .isAligned,
  ).toBe(true)
})
