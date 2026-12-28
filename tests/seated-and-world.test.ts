import { describe, expect, it } from 'vitest'
import { flows, languages, poses, type Slug } from '../src/catalog'
import { detectFraming, evaluatePose, smooth, type Point } from '../src/engine/poseEvaluator'
import { advance, flip, gestureDetector, recordRecovery, repeat, tick } from '../src/engine/sessionMachine'
import { recapStats } from '../src/shareCard'
import { cueKeyFor, cueText } from '../src/voice/cues'
import { fixture, gentleLean, observedSeatedPose, position, raisedLean, reflectBody } from './poseFixtures'
import { finishHold, practicing } from './sessionFixture'

const seated = ['seated-namaste', 'seated-side-stretch', 'seated-cactus'] as const

function lowArms(slug: typeof seated[number]) {
  if (slug === 'seated-side-stretch') return gentleLean()
  const p = fixture(slug)
  for (const i of [0, 1]) {
    p[13 + i] = { ...p[11 + i], y: position(0, -2).y }
    p[15 + i] = slug === 'seated-cactus'
      ? position(i ? -2.5 : 2.5, -1.5)
      : position(i ? -1 : 1, 0)
  }
  return p
}

describe.each(seated)('%s at a desk', slug => {
  it('scores visible form with the hips and legs below the frame', () => {
    const p = (slug === 'seated-side-stretch' ? raisedLean() : fixture(slug)).slice(0, 23)
    expect(detectFraming(p)).toBe('upper')
    const result = observedSeatedPose(slug, p, 'RIGHT', [], 'upper')
    expect(result).toMatchObject({ score: 100, partial: true, isAligned: false, primaryCueKey: null })
    expect(result.jointFeedback.every(rule => rule.ids.every(id => id < 25))).toBe(true)
    expect(result.jointFeedback.filter(rule => rule.ids.includes(23)).every(rule => rule.ok === null)).toBe(true)
  })

  it('accepts the hands-down modification without a cue to lift either arm', () => {
    const p = lowArms(slug)
    expect(evaluatePose(slug, p).score).toBeLessThan(100)
    expect(observedSeatedPose(slug, p, 'RIGHT', [], 'upper', true).score).toBe(100)
  })

  it('respects the shoulder ceiling even when hips are cropped', () => {
    const p = (slug === 'seated-namaste' ? fixture(slug) : lowArms(slug)).slice(0, 23)
    const evaluate = () => observedSeatedPose(slug, p, 'RIGHT', ['shoulder-gentle'], 'upper')
    expect(evaluate().score).toBe(100)
    p[15] = position(1, -6)
    expect(evaluate().primaryCueKey).toBe('Keep your arms at or below shoulder height')
    p[15].y = -0.1
    p[13] = position(1, -6)
    expect(evaluate().primaryCueKey).toBe('Keep your arms at or below shoulder height')
  })
})

describe.each(['seated-side-stretch', 'seated-cactus'] as const)('%s with low arms', slug => {
  it.each([false, true])('requires observable movement at a desk (easier = %s)', easier => {
    const tags = easier ? [] : ['shoulder-gentle']
    const check = (p: Point[]) => observedSeatedPose(slug, p, 'RIGHT', tags, 'upper', easier)
    const idle = check(fixture('mountain').slice(0, 23))
    expect(idle.score).toBeLessThan(100)
    expect(idle.primaryCueKey).toBe(slug === 'seated-side-stretch' ? 'Lean toward your right' : 'Open your chest gently')
    const p = lowArms(slug).slice(0, 23)
    expect(check(p).score).toBe(100)
    const essential = slug === 'seated-side-stretch' ? [0, 11, 12] : [11, 12, 13, 14, 15, 16]
    for (const id of essential) {
      const cropped = p.map((pt, i) => i === id ? { ...pt, y: 1.05 } : pt)
      expect(check(cropped).score).toBeNull()
    }
    const id = poses.findIndex(pose => pose.slug === slug)
    let s = practicing([id], false, tags)
    for (let t = 0; t <= 3000; t += 500) s = tick(s, t, idle.score, idle.partial)
    expect(s.upper.total).toBe(0)
    expect(s.poseMetrics[slug]).toMatchObject({ practiceMs: 3000, alignedMs: 0 })
    for (let t = 3500; t <= 5000; t += 500) s = tick(s, t, null, true)
    expect(s.elapsed).toBe(3000)
    expect(s.upperHeld.RIGHT).toBe(0)
  })
})

it.each(['LEFT', 'RIGHT'] as const)('requires a %s lean with hands low, with or without visible hips', side => {
  const right = lowArms('seated-side-stretch')
  for (const end of [23, 33]) {
    const check = (p: Point[]) => observedSeatedPose('seated-side-stretch', p.slice(0, end), side,
      ['shoulder-gentle'], end === 23 ? 'upper' : 'full')
    const left = reflectBody(right)
    expect(check(side === 'RIGHT' ? right : left).score).toBe(100)
    const opposite = check(side === 'RIGHT' ? left : right)
    expect(opposite.score).toBeLessThan(100)
    expect(opposite.primaryCueKey).toBe('Lean toward your ' + side.toLowerCase())
  }
})

it('recognizes a small but visible lean without requiring a deep stretch', () => {
  const p = gentleLean('RIGHT', 5)
  expect(observedSeatedPose('seated-side-stretch', p, 'RIGHT', ['shoulder-gentle'], 'full').score).toBe(100)
  expect(observedSeatedPose('seated-side-stretch', p, 'LEFT', ['shoulder-gentle'], 'full').score).toBeLessThan(100)
})

it('withholds credit for a lowered-arm Star when the stance is hidden', () => {
  const p = fixture('mountain').slice(0, 23)
  const result = evaluatePose('five-pointed-star', p, 'RIGHT', undefined, ['shoulder-gentle'], 'upper')
  expect(result.score).toBeNull()
})

it('tracks the seated hold on each side and keeps measured history across repeats and advances', () => {
  let s = practicing([11, 12])
  for (let t = 0; t <= 2000; t += 500) s = tick(s, t, 100)
  const cue = 'Lean toward your right'
  s = recordRecovery(s, cue)
  expect(s.upperHeld).toEqual({ RIGHT: 1000, LEFT: 0 })
  expect(s.held).toEqual({ RIGHT: 0, LEFT: 0 })
  expect(flip(flip(s)).upperHeld.RIGHT).toBe(1000)
  expect(repeat(s).upperHeld.RIGHT).toBe(0)
  const next = advance(s)
  expect(next.upperHeld.RIGHT).toBe(0)
  expect(next.poseMetrics['seated-side-stretch']).toEqual({
    samples: 5, points: 500, upperSamples: 5, alignedMs: 1000, practiceMs: 2000, recoveredCue: cue,
    sides: { RIGHT: { samples: 5, points: 500, upperSamples: 5, alignedMs: 1000, practiceMs: 2000 } },
    correctionsFixed: 1,
  })
})

it.each([
  ['standing-side-bend', 12, 35],
  ['triangle', 30, 70],
] as const)('%s distinguishes insufficient lean from an excessive bend and keeps the same depth limit', (slug, min, max) => {
  function check(degrees: number, gentle: boolean, cropped = false) {
    const p = fixture('mountain')
    const radians = degrees * Math.PI / 180
    for (const i of [0, 1]) {
      const x = (i ? -1 : 1) - 4 * Math.sin(radians)
      const y = -4 * Math.cos(radians)
      p[11 + i] = position(x, y)
      p[13 + i] = position(x, y + 2)
      p[15 + i] = position(x, y + 4)
    }
    // The temporary easier variation keeps these poses. Back protection
    // substitutes upright poses and is tested separately.
    return evaluatePose(slug, cropped ? p.slice(0, 23) : p, 'RIGHT', undefined,
      ['shoulder-gentle'], cropped ? 'upper' : 'full', { easier: gentle })
  }
  expect(check(min - 5, false).primaryCueKey).toBe('Lean toward your right')
  expect(check(min - 5, true).score).toBe(100)
  expect(check(max, true, true).score).toBeNull()
  for (const gentle of [false, true]) {
    expect(check(max, gentle).score).toBe(100)
    const deep = check(max + 5, gentle)
    expect(deep.score).toBeLessThan(100)
    expect(deep.primaryCueKey).toBe('Ease out of the side bend slightly')
    const key = cueKeyFor(deep.primaryCueKey, deep.score)
    for (const code of Object.keys(languages)) {
      const text = cueText(key, code)
      expect(text).toBeTruthy()
      if (code !== 'unknown' && code !== 'en-IN') expect(text).not.toMatch(/[a-z]/i)
    }
  }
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
    const body = slug === 'seated-side-stretch' ? raisedLean() : fixture(slug)
    const p = (side === 'LEFT' ? reflectBody(body) : body).slice(0, 23)
    const result = slug === 'seated-side-stretch'
      ? observedSeatedPose(slug, p, side, [], detectFraming(p))
      : evaluatePose(slug, p, side, worldPose(p), [], detectFraming(p))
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

it('requires calibrated body movement even with an overhead reach behind a desk', () => {
  for (const tags of [[], ['back-gentle']]) {
    const p = raisedLean('RIGHT', 0).slice(0, 23)
    const check = () => observedSeatedPose('seated-side-stretch', p, 'RIGHT', tags, 'upper')
    expect(check().primaryCueKey).toBe('Lean toward your right')
    p[12].y += 0.015
    expect(check().score).toBeLessThan(100)
    expect(check().primaryCueKey).toBe('Lean toward your right')
  }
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
