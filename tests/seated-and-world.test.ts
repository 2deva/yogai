import { describe, expect, it } from 'vitest'
import { flows, poses, type Slug } from '../src/catalog'
import { detectFraming, evaluatePose, smooth, type Point } from '../src/engine/poseEvaluator'
import { gestureDetector, tick } from '../src/engine/sessionMachine'
import { recapStats } from '../src/shareCard'
import { cueKeyFor, cueText } from '../src/voice/cues'
import { fixture, position, reflectBody } from './poseFixtures'
import { finishHold, practicing } from './sessionFixture'

const seated = ['seated-namaste', 'seated-side-stretch', 'seated-cactus'] as const

describe.each(seated)('%s at a desk', slug => {
  it('scores visible form with the hips and legs below the frame', () => {
    const p = fixture(slug).slice(0, 23)
    expect(detectFraming(p)).toBe('upper')
    const result = evaluatePose(slug, p, 'RIGHT', undefined, [], 'upper')
    expect(result).toMatchObject({ score: 100, partial: true, isAligned: false, primaryCueKey: null })
    expect(result.jointFeedback.every(rule => rule.ids.every(id => id < 25))).toBe(true)
    expect(result.jointFeedback.find(rule => rule.ids.includes(23))?.ok).toBeNull()
  })

  it('accepts the hands-down modification without a cue to lift either arm', () => {
    const p = fixture(slug)
    for (const i of [0, 1]) {
      p[13 + i] = position(i ? -1 : 1, -2)
      p[15 + i] = position(i ? -1 : 1, 0)
    }
    expect(evaluatePose(slug, p).score).toBeLessThan(100)
    expect(evaluatePose(slug, p, 'RIGHT', undefined, [], 'upper', { easier: true }).score).toBe(100)
  })

  it('respects the shoulder ceiling even when hips are cropped', () => {
    const p = fixture(slug === 'seated-namaste' ? slug : 'mountain').slice(0, 23)
    const evaluate = () => evaluatePose(slug, p, 'RIGHT', undefined, ['shoulder-gentle'], 'upper')
    expect(evaluate().score).toBe(100)
    p[15] = position(1, -6)
    expect(evaluate().primaryCueKey).toBe('Keep your arms at or below shoulder height')
    p[15].y = -0.1
    p[13] = position(1, -6)
    expect(evaluate().primaryCueKey).toBe('Keep your arms at or below shoulder height')
  })
})

it('keeps centered Namaste hands out of the shoulder gesture and permits a deliberate desk interruption', () => {
  const detect = gestureDetector()
  const p = fixture('seated-namaste')
  p[15] = position(-0.08, -3.8)
  p[16] = position(0.08, -3.8)
  expect(evaluatePose('seated-namaste', p).score).toBe(100)
  for (const t of [0, 500, 700, 1000]) expect(detect(p, t, true)).toBe(false)
  const cropped = p.slice(0, 23)
  cropped[15] = { ...cropped[12] }
  cropped[16] = position(-1, 0)
  expect(detect(cropped, 1200, true)).toBe(false)
  expect(detect(cropped, 1900, true)).toBe(true)
  expect(detect(cropped, 2600, true)).toBe(false)
})

it('completes all four desk holds without crediting full-body alignment on the recap or share card', () => {
  let s = practicing(flows[0].ids)
  let now = 0
  for (const [index, side] of [[0, 'RIGHT'], [1, 'RIGHT'], [1, 'LEFT'], [2, 'RIGHT']] as const) {
    expect(s).toMatchObject({ index, side })
    const slug = poses[s.ids[index]].slug
    const body = fixture(slug)
    const p = (side === 'LEFT' ? reflectBody(body) : body).slice(0, 23)
    const result = evaluatePose(slug, p, side, worldPose(p), [], detectFraming(p))
    expect(result).toMatchObject({ score: 100, partial: true })
    for (let t = 0; t <= 20000; t += 500) s = tick(s, now + t, result.score, result.partial)
    now += 20000
    expect(s.lifecycle.phase).toBe('completing')
    s = finishHold(s, now)
    now += 3500
  }
  expect(s).toMatchObject({ completed: 3, elapsed: 80000, lifecycle: { phase: 'done' } })
  expect(recapStats(s)).toEqual([
    ['3', 'Poses completed'], ['1 min 20 s', 'Practice time'],
    ['1 min 16 s', 'Upper-body hold'], ['100%', 'Upper-body alignment'],
    ['0', 'Corrections fixed'],
  ])
})

it.each([
  ['seated-namaste', 15, 3, -3, 'Bring your palms together at your chest'],
  ['seated-namaste', 11, 1, -5, 'Relax and level your shoulders'],
  ['seated-namaste', 23, 4, 0, 'Sit tall'],
  ['seated-side-stretch', 13, 0, -2, 'Reach higher'],
  ['seated-side-stretch', 12, -2.8, -5, 'Relax your lower shoulder'],
  ['seated-cactus', 13, 3, -2, 'Bring your elbows level with your shoulders'],
  ['seated-cactus', 13, 1.1, -4, 'Open your chest gently'],
  ['seated-cactus', 15, 5, -5, 'Bend your elbows to a right angle'],
  ['seated-cactus', 15, 3, -2, 'Lift your wrists'],
] as const)('%s gives one usable correction for landmark %i at (%i, %i)', (slug, id, x, y, cue) => {
  const p = fixture(slug)
  p[id] = position(x, y)
  const result = evaluatePose(slug, p.slice(0, 25), 'RIGHT', undefined, [], 'upper')
  expect(result.score).toBeLessThan(100)
  expect(result.primaryCueKey).toBe(cue)
  expect(cueText(cueKeyFor(result.primaryCueKey, result.score), 'en-IN')).toBeTruthy()
})

it('uses visible direction for seated leans even with a good 3D arm angle', () => {
  const p = fixture('seated-side-stretch')
  const world = worldPose(p)
  for (const i of [11, 12]) p[i].x += 0.15
  expect(evaluatePose('seated-side-stretch', p, 'RIGHT', world).primaryCueKey).toBe('Lean toward your right')
})

it('checks a lateral reach or shoulder tilt when a desk hides the hips', () => {
  const p = fixture('seated-side-stretch').slice(0, 23)
  const check = () => evaluatePose('seated-side-stretch', p, 'RIGHT', undefined, [], 'upper')
  p[13].x = p[11].x
  expect(check().primaryCueKey).toBe('Lean toward your right')
  p[12].y += 0.015
  expect(check().score).toBe(100)
})

// Rotate a reference pose away from the camera. Its unprojected angles
// remain unchanged, even with negative coordinates outside image bounds.
function worldPose(p: Point[]): Point[] {
  return p.map(({ x, y }) => ({
    x: (x - 0.5) * 0.6, y: y - 0.5, z: (x - 0.5) * 0.8, visibility: 1,
  }))
}

// Foreshortening a single limb can make a good angle fail in the image.
// Each fixture changes a joint without changing the pose's position checks.
const projected: Record<Slug, [id: number, x: number, y: number]> = {
  mountain: [25, 4, 3],
  'raised-arms': [13, 4, -4],
  'five-pointed-star': [25, 6, 3],
  'warrior-ii': [26, -2.5, 2.5],
  goddess: [25, 2.5, 2.5],
  'standing-side-bend': [13, -0.8, -2],
  tree: [26, -0.5, 1.5],
  triangle: [25, 4, 3],
  chair: [25, 2.5, 2.5],
  'warrior-i': [26, -2.5, 2.5],
  'seated-namaste': [13, 0.575, -3.5],
  'seated-side-stretch': [13, -0.8, -2],
  'seated-cactus': [15, 5, -5],
}

it.each(poses)('$slug uses the 3D joint angle and falls back only for unavailable joints', ({ slug }) => {
  const p = fixture(slug)
  const world = worldPose(p)
  // Keep the hips in place and advance the upper body in a centered Chair.
  if (slug === 'chair') {
    for (const i of [11, 12, 13, 14, 15, 16]) world[i].z! -= 0.06
  }
  const [id, x, y] = projected[slug]
  const original = evaluatePose(slug, p, 'RIGHT', world)
  expect(original.score).toBe(100)
  p[id] = position(x, y)
  expect(evaluatePose(slug, p, 'RIGHT', world)).toEqual(original)
  const planar = evaluatePose(slug, p)
  expect(planar.score).toBeLessThan(100)
  for (const bad of [{ visibility: 0 }, { z: undefined }, { z: NaN }]) {
    const partial = [...world]
    partial[id] = { ...world[id], ...bad }
    expect(evaluatePose(slug, p, 'RIGHT', partial)).toEqual(planar)
  }
})

it('keeps joint verdicts stable under camera tilt and perspective compression', () => {
  const p = fixture('warrior-ii')
  const world = worldPose(p)
  const projection = p.map(({ x, y }) => ({
    x: 0.5 + (x - 0.5) * 0.35 - (y - 0.5) * 0.6,
    y: 0.5 + (x - 0.5) * 0.26 + (y - 0.5) * 0.8,
  }))
  const jointRules = (points: Point[], metric?: Point[]) =>
    evaluatePose('warrior-ii', points, 'RIGHT', metric).jointFeedback.filter(r => r.ids.length === 3)
  expect(jointRules(projection, world)).toEqual(jointRules(p, world))
  expect(jointRules(projection)).not.toEqual(jointRules(p, world))
})

it('rejects a world-space fault even if its projection looks straight', () => {
  const p = fixture('raised-arms')
  const world = worldPose(p)
  world[15].z = 0.4
  expect(evaluatePose('raised-arms', p, 'RIGHT', world).primaryCueKey).toBe('Straighten your elbows')
  world[15] = world[13] // Degenerate world arm, usable 2D points.
  expect(evaluatePose('raised-arms', p, 'RIGHT', world).score).toBe(100)
})

it('keeps usable world angles when a different joint loses depth', () => {
  const p = fixture('mountain')
  const world = worldPose(p)
  const incomplete = [...world]
  incomplete[25] = { ...world[25], z: undefined }
  const frame = smooth(world, incomplete)
  expect(frame[25].z).toBeUndefined()
  p[25] = position(4, 3)
  p[26] = position(-4, 3)
  const result = evaluatePose('mountain', p, 'RIGHT', frame)
  expect(result.jointFeedback.filter(rule => rule.ok === false).map(rule => rule.ids))
    .toEqual([[23, 25, 27]])
  expect(evaluatePose('mountain', p, 'RIGHT', smooth(frame, world)).score).toBe(100)
})

it('checks Triangle arm spread in 3D while keeping the lower hand on the requested side', () => {
  const p = fixture('triangle')
  const world = worldPose(p)
  world[15].z = world[16].z = 0.35
  expect(evaluatePose('triangle', p, 'RIGHT', world).primaryCueKey)
    .toBe('Reach one hand down and the other up')
  const valid = worldPose(p)
  ;[p[15], p[16]] = [p[16], p[15]]
  expect(evaluatePose('triangle', p, 'RIGHT', valid).primaryCueKey)
    .toBe('Reach one hand down and the other up')
})
