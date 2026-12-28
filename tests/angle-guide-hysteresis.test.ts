import { expect, it } from 'vitest'
import { guideTargets, guideTracker } from '../src/engine/angleGuide'
import { screenX } from '../src/engine/mirrorMath'
import { evaluatePoseFrame, maskOutsideFrame, smooth, type Point } from '../src/engine/poseEvaluator'
import { seatedLeanTracker } from '../src/engine/seatedLean'
import { fixture, gentleLean, position, reflectBody } from './poseFixtures'

function warriorTracker() {
  const track = guideTracker()
  return (now: number, pose: Point[], world?: Point[], preferredCue?: string) => {
    const frame = evaluatePoseFrame('warrior-ii', pose, 'RIGHT', world, [], 'full')
    const points = pose.map(p => ({ ...p, x: p.x * 720, y: p.y * 720 }))
    return track(frame, points, 720, 720, now, 'warrior', preferredCue)
  }
}

function oneArmLow() {
  const low = fixture('warrior-ii'), down = fixture('mountain')
  for (const i of [13, 15]) low[i] = down[i]
  return low
}

// A 12 Hz cap can sample every 100 ms when camera frames and refreshes don't coincide.
it.each([10, 12, 18])('tolerates three aligned frames at %i Hz and requires a sustained miss after fading out', hz => {
  const at = warriorTracker()
  const aligned = fixture('warrior-ii'), low = oneArmLow()
  let index = 0
  const sample = (pose: Point[]) => at(index++ * 1000 / hz, pose)

  for (let i = 0; i < 5; i++) sample(low)
  expect(sample(low)).toMatchObject([{ opacity: 1 }])
  expect(sample(aligned)).toMatchObject([{ opacity: 1 }])
  expect(sample(aligned)).toMatchObject([{ opacity: 1 }])
  expect(sample(aligned)[0]?.opacity).toBeGreaterThanOrEqual(0.5)
  expect(sample(low)).toMatchObject([{ opacity: 1 }])

  for (let i = 0; i < 7; i++) sample(aligned)
  expect(sample(aligned)).toEqual([])
  for (const pose of [low, low, aligned, low, low]) expect(sample(pose)).toEqual([])
  for (let i = 0; i < 3; i++) sample(low)
  expect(sample(low)).toMatchObject([{ opacity: 1 }])
})

it('holds the steady arm correction through a knee wobble and clears it as soon as the cue changes', () => {
  const at = warriorTracker()
  const low = oneArmLow()
  const depth = low.map(p => ({ ...p, z: 0 }))
  depth[25].z = 0.035
  const arm = [{ kind: 'stick', ids: [23, 11, 13], opacity: 1 }]
  const spoken = 'Reach out at shoulder height'
  for (const t of [0, 100, 200]) at(t, low)
  expect(at(300, low, depth, spoken)).toMatchObject(arm)
  expect(at(350, low, undefined, spoken)).toMatchObject(arm)
  expect(at(400, low, depth, spoken)).toMatchObject(arm)
  expect(at(450, low, depth)).toEqual([])
  expect(at(720, low, depth)).toMatchObject([{ kind: 'ring', ids: [23, 25, 27], opacity: 1 }])
})

it('does not blink or leave a stale stick as the same knee moves in and out of a depth-only error', () => {
  const at = warriorTracker()
  const p = fixture('warrior-ii')
  const depth = p.map(q => ({ ...q, z: 0 }))
  depth[25].z = 0.035
  const ring = [{ kind: 'ring', ids: [23, 25, 27], opacity: 1 }]
  expect(at(0, p, depth)).toEqual([])
  expect(at(270, p, depth)).toMatchObject(ring)
  p[25].x += 0.05
  expect(at(320, p, depth)).toMatchObject(ring)
  p[25].x -= 0.05
  expect(at(370, p, depth)).toMatchObject(ring)
  expect(at(470, p)).toMatchObject(ring)
  expect(at(570, p, depth)).toMatchObject(ring)
})

it.each([10, 12, 18])('keeps mirrored Warrior I and II bends on the front side through 175° at %i Hz', hz => {
  for (const slug of ['warrior-i', 'warrior-ii'] as const) {
    for (const side of ['RIGHT', 'LEFT'] as const) {
      const track = guideTracker()
      const active = side === 'RIGHT' ? 1 : 0
      const angles: number[] = []
      let pose: Point[] = []
      for (let i = 0; i < 4 * hz; i++) {
        const raw = fixture(slug)
        raw[26] = position(-2.5, 3)
        raw[28] = position(-4, 6)
        raw[26].x += [0.005, 0.006, 0.0085, 0.005][Math.floor(i / hz)]
        pose = smooth(pose, maskOutsideFrame(active ? raw : reflectBody(raw)))
        const frame = evaluatePoseFrame(slug, pose, side, undefined, [], 'full')
        expect(frame.result.primaryCueKey).toBe('Bend your front knee a little more')
        const points = pose.map(q => ({ x: q.x * 720, y: q.y * 720 }))
        const hints = track(frame, points, 720, 720, i * 1000 / hz, slug)
        if (i * 1000 / hz < 300) continue
        angles.push(frame.checks[0].angle!.value)
        const hip = points[23 + active], knee = points[25 + active]
        expect(hints).toMatchObject([{ kind: 'stick', from: hip, opacity: 1 }])
        const mirrored = screenX(hints[0].to.x, 720)
        expect(mirrored > screenX(hip.x, 720)).toBe(!!active)
        expect(mirrored > screenX(knee.x, 720)).toBe(!!active)
      }
      expect(Math.max(...angles)).toBeGreaterThan(176)
      expect(Math.min(...angles)).toBeLessThan(174)
    }
  }
})

it.each(['warrior-i', 'warrior-ii'] as const)('%s uses a knee ring for overlapping, crossed or cropped feet', slug => {
  for (const side of ['RIGHT', 'LEFT'] as const) {
    const pose = fixture('mountain')
    const frame = evaluatePoseFrame(slug, pose, side, undefined, [], 'full')
    const points = pose.map(q => ({ x: q.x * 720, y: q.y * 720 }))
    const active = side === 'RIGHT' ? 1 : 0, sign = active ? -1 : 1
    for (const offset of [0, 25, 500]) {
      points[28 - active].x = points[27 + active].x + sign * offset
      expect(guideTargets(frame, points, 720, 720)).toMatchObject([
        { kind: 'ring', to: points[25 + active] },
      ])
    }
  }
})

it.each([10, 12, 18])('keeps a knee ring through alternating world-only and projected misses at %i Hz', hz => {
  const at = warriorTracker()
  const depth = fixture('warrior-ii').map(q => ({ ...q, z: 0 }))
  depth[25].z = 0.035
  let time = 0, pose: Point[] = []
  function sample(offset: number) {
    const raw = fixture('warrior-ii')
    raw[25].x += offset
    pose = smooth(pose, maskOutsideFrame(raw))
    return at(time++ * 1000 / hz, pose, depth)
  }
  for (let i = 0; i < hz; i++) sample(0.05)
  expect(sample(0.05)).toMatchObject([{ kind: 'stick', opacity: 1 }])
  // Smoothing crosses the projected 150° threshold on alternate frames
  // while the back knee remains bent in the world observations.
  let previous = '', changes = 0
  for (let i = 0; i < 3 * hz; i++) {
    const hints = sample(i % 2 ? 0.05 : 0.017)
    const frame = evaluatePoseFrame('warrior-ii', pose, 'RIGHT', depth, [], 'full')
    const points = pose.map(q => ({ x: q.x * 720, y: q.y * 720 }))
    const current = guideTargets(frame, points, 720, 720)[0].kind
    if (current !== previous) changes++
    previous = current
    if (changes > 1 || current === 'ring') {
      expect(hints).toMatchObject([{ kind: 'ring', to: points[25], opacity: 1 }])
    }
  }
  expect(changes).toBeGreaterThan(2 * hz)
  for (let i = 0; i < hz; i++) sample(0.05)
  expect(sample(0.05)).toMatchObject([{ kind: 'stick', opacity: 1 }])
})

it.each([1, 16 / 9])('uses the calibrated shoulder line for both cropped lean directions at ratio %f', ratio => {
  const w = 720 * ratio
  for (const side of ['LEFT', 'RIGHT'] as const) {
    for (const comfort of ['shoulder-gentle', 'back-gentle']) {
      const active = side === 'RIGHT' ? 1 : 0
      const lean = seatedLeanTracker()
      const raw = fixture('mountain').slice(0, 23)
      raw[11 + active].y += 0.017
      const observe = (now: number, pose = raw) => evaluatePoseFrame(
        'seated-side-stretch', pose, side, undefined, [comfort], 'upper',
        { aspectRatio: ratio, observation: { lean, now, entry: 0 } },
      )
      const opposite = gentleLean(side === 'RIGHT' ? 'LEFT' : 'RIGHT', 8, ratio).slice(0, 23)
      const pending = observe(-100, opposite)
      expect(pending.result.primaryCueKey).toBe('Sit tall')
      expect(guideTargets(pending, opposite.map(q => ({ x: q.x * w, y: q.y * 720 })), w, 720)).toEqual([])
      for (let now = 0; now <= 500; now += 100) observe(now)
      const frame = observe(600)
      const points = raw.map(q => ({ x: q.x * w, y: q.y * 720 }))
      const high = points[12 - active], low = points[11 + active]
      const [target] = guideTargets(frame, points, w, 720)
      expect(frame.result.primaryCueKey).toBe('Lean toward your ' + side.toLowerCase())
      expect(target).toMatchObject({ kind: 'stick', from: high })
      expect(target.to.y).toBeGreaterThan(low.y)
      const tilt = (p: Point) => Math.atan2(p.y - high.y, Math.abs(p.x - high.x)) * 180 / Math.PI
      const required = frame.checks.find(rule => rule.kind === 'lean')!.angle!
      expect(tilt(target.to) - tilt(low)).toBeCloseTo(required.min + 5)
      const excessive = gentleLean(side, 40, ratio).slice(0, 23)
      excessive[11 + active].y += 0.017
      const ease = observe(700, excessive)
      const current = excessive.map(q => ({ x: q.x * w, y: q.y * 720 }))
      const [correction] = guideTargets(ease, current, w, 720)
      expect(ease.result.primaryCueKey).toBe('Ease out of the side bend slightly')
      expect(correction.to.y).toBeLessThan(current[11 + active].y)
      const start = current[12 - active]
      const correctedSlope = Math.atan2(correction.to.y - start.y, Math.abs(correction.to.x - start.x)) * 180 / Math.PI
      expect(correctedSlope).toBeLessThan(required.max)
      expect(correctedSlope - tilt(low)).toBeGreaterThan(required.min)
    }
  }
})
