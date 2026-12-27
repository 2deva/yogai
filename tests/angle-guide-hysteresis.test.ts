import { expect, it } from 'vitest'
import { guideTracker } from '../src/engine/angleGuide'
import { evaluatePoseFrame, type Point } from '../src/engine/poseEvaluator'
import { fixture } from './poseFixtures'

function warriorTracker() {
  const track = guideTracker()
  return (now: number, pose: Point[], world?: Point[]) => {
    const frame = evaluatePoseFrame('warrior-ii', pose, 'RIGHT', world, [], 'full')
    const points = pose.map(p => ({ ...p, x: p.x * 720, y: p.y * 720 }))
    return track(frame, points, 720, 720, now, 'warrior')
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

it('keeps the same arm guide through a depth-only knee wobble and separates drawable corrections', () => {
  const at = warriorTracker()
  const low = oneArmLow()
  const depth = low.map(p => ({ ...p, z: 0 }))
  depth[25].z = 0.035
  const arm = [{ kind: 'stick', ids: [23, 11, 13], opacity: 1 }]
  for (const t of [0, 100, 200]) at(t, low, depth)
  expect(at(300, low, depth)).toMatchObject(arm)
  expect(at(350, low)).toMatchObject(arm)
  expect(at(400, low, depth)).toMatchObject(arm)

  // The same knee now visibly bends in the camera plane.
  low[25].x += 0.05
  expect(at(450, low, depth)).toEqual([])
  expect(at(720, low, depth)).toMatchObject([{ kind: 'stick', ids: [23, 25, 27], opacity: 1 }])
  low[25].x -= 0.05
  expect(at(770, low, depth)).toEqual([])
  expect(at(1040, low, depth)).toMatchObject(arm)
})
