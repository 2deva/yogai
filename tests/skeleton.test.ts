import { expect, it } from 'vitest'
import { evaluatePoseFrame, type PoseCheck } from '../src/engine/poseEvaluator'
import { failingEdges, skeletonEdges } from '../src/engine/skeleton'
import { fixture, position } from './poseFixtures'

const failure = (kind: PoseCheck['kind'], ids: number[]): PoseCheck =>
  ({ kind, ids, ok: false, cue: '' })

it.each(['warrior-ii', 'five-pointed-star'] as const)('%s keeps the torso green when arm lift fails', slug => {
  const p = fixture(slug), down = fixture('mountain')
  for (const id of [13, 14, 15, 16]) p[id] = down[id]
  const { checks, result } = evaluatePoseFrame(slug, p)
  const off = failingEdges(checks, result.side)
  expect(skeletonEdges.filter(edge => off.has(edge))).toEqual([[11, 13], [12, 14]])
  p[13] = fixture(slug)[13]
  expect([...failingEdges(evaluatePoseFrame(slug, p).checks, result.side)]).toEqual([[12, 14]])
})

it.each(['upright', 'lean', 'hinge'] as const)('%s colors all four torso edges only', kind => {
  expect(failingEdges([failure(kind, [11, 12, 23, 24])], 'LEFT'))
    .toEqual(new Set([[11, 23], [12, 24], [11, 12], [23, 24]]))
})

it('distinguishes shoulder leveling from the active lower shoulder and ignores missing checks', () => {
  const level = failure('levelShoulders', [11, 12])
  const lower = failure('lowerShoulder', [11, 12])
  expect([...failingEdges([level, { ...lower, ok: null }], 'RIGHT')]).toEqual([[11, 12]])
  expect([...failingEdges([lower, { ...level, ok: true }], 'RIGHT')]).toEqual([[12, 14]])
})

it('only colors the leg with a bent knee', () => {
  const p = fixture('five-pointed-star')
  p[26] = position(-5, 2)
  const { checks, result } = evaluatePoseFrame('five-pointed-star', p)
  expect([...failingEdges(checks, result.side)]).toEqual([[24, 26], [26, 28]])
})

it('uses both legs for stance and only the lifting leg for Tree despite shared reference points', () => {
  const ids = [11, 12, 23, 24, 27, 28]
  expect([...failingEdges([failure('stance', ids)], 'LEFT')])
    .toEqual([[23, 25], [25, 27], [24, 26], [26, 28]])
  expect([...failingEdges([failure('foot', ids)], 'LEFT')]).toEqual([[23, 25], [25, 27]])
})

it('uses the observed arm even when placement checks reference the whole torso or both shoulders', () => {
  const checks = [
    failure('handsOnHips', [11, 12, 23, 24, 13, 15]),
    failure('lowWrist', [11, 12, 14, 16]),
  ]
  expect([...failingEdges(checks, 'RIGHT')]).toEqual([[11, 13], [13, 15], [14, 16]])
})
