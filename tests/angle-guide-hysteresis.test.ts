import { expect, it } from 'vitest'
import { guideTracker } from '../src/engine/angleGuide'
import { evaluatePoseFrame, type Point } from '../src/engine/poseEvaluator'
import { fixture } from './poseFixtures'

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
  expect(at(320, p, depth)).toMatchObject([{ kind: 'stick', ids: [23, 25, 27], opacity: 1 }])
  p[25].x -= 0.05
  expect(at(370, p, depth)).toMatchObject(ring)
  expect(at(470, p)).toMatchObject(ring)
  expect(at(570, p, depth)).toMatchObject(ring)
})
