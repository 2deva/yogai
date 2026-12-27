import { expect, it } from 'vitest'
import { flows, languages, poses, type Language } from '../src/catalog'
import { recommendedFlow } from '../src/engine/comfort'
import { poseName } from '../src/engine/guidedLines'
import { extendHold, recordRecovery, tick } from '../src/engine/sessionMachine'
import { practiceHighlight, sessionFlow } from '../src/practiceHistory'
import { cueText } from '../src/voice/cues'
import { finishHold, practicing } from './sessionFixture'

const palms = 'Bring your palms together at your chest'
const codes = Object.keys(languages).filter(code => code !== 'unknown') as Exclude<Language, 'unknown'>[]

it.each(['LEFT', 'RIGHT'] as const)('cannot offset an unaligned %s bend by extending the other side', weak => {
  const [desk, beginner] = flows
  let s = practicing(beginner.ids)
  let now = 0
  while (s.lifecycle.phase === 'active') {
    const bend = poses[s.ids[s.index]].slug === 'standing-side-bend'
    if (bend && s.side !== weak) s = extendHold(s)
    for (; s.lifecycle.phase === 'active'; now += 100)
      s = tick(s, now, bend && s.side === weak ? 50 : 100)
    s = finishHold(s, now)
    now += 4000
  }
  expect(s.completed).toBe(5)
  const bend = s.poseMetrics['standing-side-bend']!
  expect(bend).toMatchObject({ practiceMs: 50000, alignedMs: 29400 })
  expect(bend.points / bend.samples).toBeGreaterThan(75)
  expect(bend.sides?.[weak]).toMatchObject({ practiceMs: 20000, alignedMs: 0 })
  expect(recommendedFlow(sessionFlow(s), [], s.poseMetrics, s.completed)).toBe(desk)
})

function seatedRoutine(errors: number) {
  let s = practicing(flows[0].ids)
  let now = 0
  while (s.lifecycle.phase === 'active') {
    const start = now
    for (; s.lifecycle.phase === 'active'; now += 100) {
      const phase = (now - start) % 8000
      const correcting = s.index === 0 && now - start < errors * 8000
      s = tick(s, now, correcting && phase < 1600 ? 60 : 100)
      if (correcting && phase === 2200) s = recordRecovery(s, palms)
    }
    s = finishHold(s, now)
    now += 4000
  }
  return s
}

it('repeats the measured seated routine and focuses on palm placement after two recoveries', () => {
  const [desk, beginner] = flows
  for (const errors of [0, 1, 2]) {
    const s = seatedRoutine(errors)
    expect(s.completed).toBe(3)
    expect(s.elapsed).toBe(80000)
    expect(s.correctionsFixed).toBe(errors)
    const m = s.poseMetrics['seated-namaste']!
    expect(m.correctionsFixed ?? 0).toBe(errors)
    expect(m.points / m.samples).toBeGreaterThan(90)
    expect(m.alignedMs).toBeGreaterThan(10000)
    expect(recommendedFlow(sessionFlow(s), [], s.poseMetrics, s.completed)).toBe(errors > 1 ? desk : beginner)
    expect(recommendedFlow(sessionFlow(s), ['balance-support'], s.poseMetrics, s.completed)).toBe(desk)
    if (errors === 2)
      expect(practiceHighlight(s.poseMetrics)).toMatch(/Seated Calm Breath.*again.*palms together/)
  }
})

it.each(codes)('expresses actual recovery, aligned time and technique focus entirely in %s', language => {
  const name = poseName('seated-namaste', language)
  const cue = cueText('palms_together', language)!
  const lines = [0, 1, 2].map(errors => practiceHighlight(seatedRoutine(errors).poseMetrics, language)!)
  const metric = { practiceMs: 6000, samples: 10, points: 650, alignedMs: 0, upperSamples: 10 }
  const focus = practiceHighlight({ 'seated-namaste': metric }, language)!
  expect(focus).toContain('65%')
  expect(lines[0]).toContain(poseName('seated-side-stretch', language))
  expect(lines[1]).toContain(cue)
  expect(lines[2]).toContain(cue)
  expect(lines[1]).not.toBe(lines[2])
  for (const line of [lines[1], lines[2], focus]) expect(line).toContain(name)
  for (const line of [...lines, focus]) {
    if (language !== 'en-IN') expect(line).not.toMatch(/[a-z]/i)
  }
})

it('keeps mixed observations distinct from full-body holds and never counts preview recoveries', () => {
  const mixed = { practiceMs: 6000, samples: 10, points: 920, alignedMs: 4900, upperSamples: 1 }
  const line = practiceHighlight({ mountain: mixed })
  expect(line).toContain('observed alignment for 4 s')
  expect(line).not.toMatch(/full.body/i)
  const preview = practicing(flows[0].ids, true)
  expect(recordRecovery(preview, palms)).toBe(preview)
  expect(practiceHighlight(preview.poseMetrics)).toBeUndefined()
})
