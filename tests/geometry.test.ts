import { describe, it, expect } from 'vitest'
import {
  containRect,
  projectContain,
  screenX,
  shouldFlipDemo,
} from '../src/engine/mirrorMath'
import { evaluatePose, smooth } from '../src/engine/poseEvaluator'
import { poses } from '../src/catalog'
import { fixture, position } from './poseFixtures'
import { cueKeyFor } from '../src/voice/cues'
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
it('matches each asymmetric clip to the anatomical side shown in the mirror', () => {
  for (const pose of poses) {
    const flipLeft = shouldFlipDemo(pose, 'LEFT')
    const flipRight = shouldFlipDemo(pose, 'RIGHT')
    expect(Number(flipLeft) + Number(flipRight)).toBe(Number(!!pose.activeScreenSide))
  }
})
function reflectBody(p: ReturnType<typeof fixture>) {
  return p.map((q, i) => {
    const from = i < 11 ? q : p[i % 2 ? i + 1 : i - 1]
    return { ...from, x: 1 - from.x }
  })
}
it.each(['LEFT', 'RIGHT'] as const)('matches the Side Bend source and raised arm to the mirrored %s lean', (side) => {
  const pose = poses.find((p) => p.slug === 'standing-side-bend')!
  // The unflipped clip leans screen-left with only the screen-right arm up.
  const right = fixture(pose.slug)
  const p = side === 'RIGHT' ? right : reflectBody(right)
  const mirroredShoulders = screenX((p[11].x + p[12].x) / 2, 1)
  const mirroredHips = screenX((p[23].x + p[24].x) / 2, 1)
  const leansRight = mirroredShoulders > mirroredHips
  expect(leansRight).toBe(side === 'RIGHT')
  expect(shouldFlipDemo(pose, side)).toBe(leansRight)
  expect(evaluatePose(pose.slug, p, side).isAligned).toBe(true)
  const raisedElbow = leansRight ? 13 : 14
  p[raisedElbow] = p[raisedElbow + 10]
  expect(evaluatePose(pose.slug, p, side).primaryCueKey).toBe('Reach higher')
})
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
      const reflected = reflectBody(p)
      expect(evaluatePose(slug, reflected, 'LEFT').isAligned).toBe(true)
    }
  })
  it('cues a visible error', () => {
    const p = fixture(slug)
    const joint =
      slug === 'raised-arms' || slug === 'seated-namaste' || slug === 'seated-cactus'
        ? 15
        : slug === 'standing-side-bend' || slug === 'seated-side-stretch'
          ? 11
          : slug === 'chair'
            ? 25
            : 26
    p[joint] = position(9, 12)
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
  p[26] = position(-2.25, 1.5)
  p[28] = position(-2.25, 5)
  const strict = evaluatePose('warrior-ii', p)
  expect(strict.primaryCueKey).toBe('Bend your front knee a little more')
  expect(evaluatePose('warrior-ii', p, 'RIGHT', undefined, [])).toEqual(strict)
  expect(
    evaluatePose('warrior-ii', p, 'RIGHT', undefined, ['knee-gentle'])
      .isAligned,
  ).toBe(true)
})

// Rotate the shin about the knee to produce the requested interior angle.
function setKnee(points: ReturnType<typeof fixture>, side: 0 | 1, degrees: number) {
  const hip = points[23 + side]
  const knee = points[25 + side]
  const direction = Math.atan2(hip.y - knee.y, hip.x - knee.x)
  const angle = direction + (side ? 1 : -1) * degrees * Math.PI / 180
  points[27 + side] = {
    x: knee.x + 0.14 * Math.cos(angle),
    y: knee.y + 0.14 * Math.sin(angle),
  }
}
it.each(['warrior-i', 'warrior-ii'] as const)(
  '%s distinguishes a 70° front knee from a too-straight 165° bend',
  (slug) => {
    const p = fixture(slug)
    setKnee(p, 1, 70)
    for (const guardrails of [[], ['knee-gentle']]) {
      const deep = evaluatePose(slug, p, 'RIGHT', undefined, guardrails)
      expect(deep.primaryCueKey).toBe('Straighten your front knee slightly')
      expect(cueKeyFor(deep.primaryCueKey, deep.score)).toBe('ease_front_knee')
    }
    setKnee(p, 1, 165)
    const shallow = evaluatePose(slug, p)
    expect(shallow.primaryCueKey).toBe('Bend your front knee a little more')
    expect(cueKeyFor(shallow.primaryCueKey, shallow.score)).toBe('adjust_knee')
    expect(evaluatePose(slug, p, 'RIGHT', undefined, [], 'full', { easier: true }).isAligned).toBe(true)
  },
)
it.each(['chair', 'goddess', 'tree'] as const)(
  '%s gives directional corrections for the affected knee rather than a front knee',
  (slug) => {
    const p = fixture(slug)
    const side = slug === 'tree' ? 1 : 0
    const label = side ? 'right' : 'left'
    setKnee(p, side, slug === 'tree' ? 30 : 70)
    const deep = evaluatePose(slug, p)
    expect(deep.primaryCueKey).toBe('Straighten your ' + label + ' knee slightly')
    setKnee(p, side, 170)
    expect(evaluatePose(slug, p).primaryCueKey).toBe('Bend your ' + label + ' knee a little more')
  },
)
it('uses the shoulder limit for Star and never calls for overhead arms', () => {
  const star = fixture('five-pointed-star')
  const adapted = () => evaluatePose('five-pointed-star', star, 'RIGHT', undefined, ['shoulder-gentle'])
  expect(adapted().isAligned).toBe(true)
  star[15] = { ...star[15], y: star[11].y - 0.13 }
  expect(adapted().primaryCueKey).toBe('Keep your arms at or below shoulder height')
  const armsDown = fixture('mountain')
  expect(evaluatePose('raised-arms', armsDown, 'RIGHT', undefined, ['shoulder-gentle']).isAligned).toBe(true)
})
it('accepts hands on hips for easier Star and Warrior I', () => {
  for (const slug of ['five-pointed-star', 'warrior-i'] as const) {
    const p = fixture(slug)
    for (const i of [0, 1]) {
      p[13 + i] = position(i ? -2 : 2, -2)
      p[15 + i] = p[23 + i]
    }
    expect(evaluatePose(slug, p).isAligned).toBe(false)
    expect(evaluatePose(slug, p, 'RIGHT', undefined, [], 'full', { easier: true }).isAligned).toBe(true)
  }
})
it.each(['goddess', 'chair'] as const)('%s prioritizes easing an over-bent knee when the other knee is too straight', (slug) => {
  const p = fixture(slug)
  setKnee(p, 0, 170)
  setKnee(p, 1, 70)
  const result = evaluatePose(slug, p)
  expect(result.primaryCueKey).toBe('Straighten your right knee slightly')
  expect(cueKeyFor(result.primaryCueKey, result.score)).toBe('ease_right_knee')
})
it('can coach visible arms in Mountain when hips are below a laptop camera', () => {
  const p = fixture('mountain')
  for (let i = 23; i < p.length; i++) p[i] = { ...p[i], y: 1.2 }
  const evaluate = () => evaluatePose('mountain', p, 'RIGHT', undefined, [], 'upper')
  expect(evaluate()).toMatchObject({ partial: true, isAligned: false, score: 100 })
  p[13] = position(3, -4)
  expect(evaluate().primaryCueKey).toBe('Relax your arms')
})
