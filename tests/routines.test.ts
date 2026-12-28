import { afterEach, expect, it, vi } from 'vitest'
import { sanitizeSession } from '../api/coach'
import { flowById, flows, poses, type FlowId } from '../src/catalog'
import { formatMinutes } from '../src/duration'
import { beat, snapshot } from '../src/engine/coaching'
import { adaptedSeatedIds, comfortMode, practicePlan, recommendedFlow } from '../src/engine/comfort'
import { boundaryLine, lineEnded, pulse, TRANSITION_MS } from '../src/engine/conductor'
import { guidedLines } from '../src/engine/guidedLines'
import { instructorVariation } from '../src/engine/instructorPlayer'
import {
  advance, extendHold, flip, hasNextSide, initial, repeat, sessionFlow, targetMs, tick,
  tickPreview, updatePlan,
} from '../src/engine/sessionMachine'
import { practiceSummary, recentSessions, saveSession } from '../src/practiceHistory'
import { recapStats } from '../src/shareCard'
import { practicing } from './sessionFixture'

const routines = [
  {
    id: 'desk-reset', name: 'One-Minute Desk Reset', steps: ['seated-namaste', 'seated-cactus'],
    sides: [25, 25], elapsed: '50 s', seconds: 60, card: '1 min', next: 'evening-unwind',
  },
  {
    id: 'evening-unwind', name: 'Gentle Evening Unwind',
    steps: ['seated-namaste', 'seated-cactus', 'seated-side-stretch', 'seated-namaste'],
    sides: [35, 25, 25, 25, 40], elapsed: '2 min 30 s', seconds: 190, card: '3 min', next: 'desk-reset',
  },
  {
    id: 'balance-basics', name: 'Standing Balance Basics', steps: ['mountain', 'five-pointed-star', 'tree'],
    sides: [25, 20, 15, 15], elapsed: '1 min 15 s', seconds: 95, card: '2 min', next: 'balance-strength',
  },
] as const
const protections = ['shoulder-gentle', 'knee-gentle', 'back-gentle', 'balance-support']
afterEach(() => vi.unstubAllGlobals())

it('recognizes only the catalog and the explicit stretch-first adaptation by sequence', () => {
  expect(new Set(flows.map(flow => flow.id)).size).toBe(9)
  for (const flow of flows) {
    expect(initial([...flow.ids]).flowId).toBe(flow.id)
    expect(sessionFlow(initial(flow.id))).toBe(flow.name)
  }
  expect(initial(adaptedSeatedIds(comfortMode(['back-gentle']))).flowId).toBe('desk')
  expect(sessionFlow(initial([12, 11, 10]))).toBe('Custom practice')
  expect(sessionFlow(initial([10]))).toBe('Seated Calm Breath')
  expect(targetMs(initial([10]))).toBe(20000)
})

// Finish every hold with live observations. Close the real release and
// introduction boundaries separately so none of the pause becomes hold time.
function complete(id: FlowId, tags: string[] = []) {
  let s = practicing(id, false, tags)
  const sides = []
  let now = 0
  while (s.lifecycle.phase === 'active') {
    const live = { cue: null, score: 100, steadyCue: null, cueKey: null, guardrails: tags, framing: 'full' }
    const seconds = targetMs(s) / 1000
    sides.push(seconds)
    expect(sanitizeSession(snapshot(s, beat(s, live), live))).toMatchObject({
      flow: flowById(id).name, targetSec: seconds, remainingSec: seconds,
    })
    for (let t = 0; t <= seconds * 1000; t += 250) s = tick(s, now + t, 100)
    expect(s.lifecycle.phase).toBe('completing')
    now += seconds * 1000 + 1500
    const resting = lineEnded(s, now)
    const closing = !hasNextSide(s) && s.index === s.ids.length - 1
    now += TRANSITION_MS + (id === 'evening-unwind' ? 3000 : 0)
    expect(pulse(resting, now - 1)).toBe(resting)
    expect(boundaryLine(resting, now - 1)).toBeNull()
    const ready = pulse(resting, now)
    expect(boundaryLine(ready, now)).toBe(closing ? 'session_complete' : 'intro')
    now += 1000
    s = lineEnded(ready, now)
  }
  expect(s.lifecycle.phase).toBe('done')
  return { s, sides }
}

it.each(routines)('keeps the $name clock, history, coach and recommendation in sync', routine => {
  const { id, name, steps, seconds, card, next } = routine
  const flow = flowById(id)
  expect(flow.goal).toBeTruthy()
  expect(flow.holdSeconds).toHaveLength(flow.ids.length)
  expect(flow.ids.map(i => poses[i].slug)).toEqual(steps)
  const { s, sides } = complete(id)
  expect(sides).toEqual(routine.sides)
  expect(s.completed).toBe(steps.length)
  expect(s.estimatedSeconds).toBe(seconds)
  expect(formatMinutes(s.estimatedSeconds)).toBe(card)
  expect(recapStats(s)[1]).toEqual([routine.elapsed, 'Practice time'])
  expect(sessionFlow(s)).toBe(name)

  let value = '[]'
  vi.stubGlobal('localStorage', { getItem: () => value, setItem: (_: string, json: string) => { value = json } })
  saveSession(s)
  expect(recentSessions()[0]).toMatchObject({ flow: name, duration: s.elapsed, poses: s.completed })
  expect(sanitizeSession({ recentSessions: practiceSummary() })).toMatchObject({
    recentSessions: [{ flow: name, practiceSec: s.elapsed / 1000, completedPoses: s.completed }],
  })

  for (const key of [id, name]) {
    expect(recommendedFlow(key, [], s.poseMetrics, s.completed).id).toBe(next)
    expect(recommendedFlow(key, [], s.poseMetrics, s.completed - 1)).toBe(flow)
    expect(recommendedFlow(key, [])).toBe(flow)
    const first = steps[0]
    const metric = s.poseMetrics[first]!
    for (const change of [{ correctionsFixed: 2 }, { practiceMs: metric.practiceMs - 1000 }]) {
      const metrics = { ...s.poseMetrics, [first]: { ...metric, ...change } }
      expect(recommendedFlow(key, [], metrics, s.completed)).toBe(flow)
    }
  }
})

it.each(routines)('retains $name and applies protections separately, together and after start', ({ id, name }) => {
  for (let bits = 1; bits < 16; bits++) {
    const tags = protections.filter((_, i) => bits & (1 << i))
    const plan = practicePlan(id, tags)
    const state = updatePlan(initial(id), tags)
    expect(state).toMatchObject(plan)
    expect(sessionFlow(state)).toBe(name)
    expect(state.comfort.guardrails).toEqual(tags)
    expect(state.adaptationReason).not.toBe('')
    const slugs = state.ids.map(i => poses[i].slug)
    const { shoulders, knees, back, balance } = state.comfort
    if (shoulders) {
      const slug = id === 'balance-basics' ? 'five-pointed-star' : 'seated-cactus'
      expect(slugs).toContain(slug)
      expect(instructorVariation(slug, state.comfort)).toBe('low')
      expect(guidedLines(slug, 'en-IN', tags).setup).not.toBe(guidedLines(slug, 'en-IN').setup)
      expect(state.adaptationReason).toContain('shoulder comfort')
    }
    if (back) {
      expect(state.adaptationReason).toContain(id === 'evening-unwind' ? 'smaller side stretch' : 'upright')
      expect(slugs).not.toContain('standing-side-bend')
    }
    if (id === 'balance-basics') {
      const supported = balance || knees
      expect(slugs).toEqual(['mountain', 'five-pointed-star', supported ? 'mountain' : 'tree'])
      expect(state.swaps).toHaveLength(supported ? 1 : 0)
      expect(hasNextSide({ ...state, index: 2 })).toBe(!supported)
      expect(formatMinutes(state.estimatedSeconds)).toBe(supported ? '1 min' : '2 min')
      if (balance) expect(state.adaptationReason).toContain('both feet grounded')
      if (knees) expect(state.adaptationReason).toContain('knee bend')
    } else {
      expect(slugs.every(slug => slug.startsWith('seated-'))).toBe(true)
      if (balance) expect(state.adaptationReason).toContain('balance holds')
      if (knees) expect(state.adaptationReason).toContain('deep knee bends')
    }
    expect(updatePlan(state, [])).toMatchObject(practicePlan(id, []))
  }
})

it.each(['balance-support', 'knee-gentle'])('resets Tree safely on either side when %s arrives', tag => {
  const tree = advance(advance(initial('balance-basics'), true), true)
  for (const s of [tree, flip(tree)]) {
    const adapted = updatePlan({ ...s, practice: { LEFT: 4000, RIGHT: 15000 } }, [tag])
    expect(adapted).toMatchObject({
      ids: [0, 2, 0], flowId: 'balance-basics', completed: 2, side: 'RIGHT',
      practice: { LEFT: 0, RIGHT: 0 }, estimatedSeconds: 75,
    })
    expect(targetMs(adapted)).toBe(15000)
    expect(updatePlan(adapted, []).ids).toEqual(tree.ids)
  }
  const { s } = complete('balance-basics', [tag])
  expect(s.poseMetrics.tree).toBeUndefined()
  expect(s.poseMetrics.mountain?.practiceMs).toBe(40000)
  expect(recommendedFlow(sessionFlow(s), [tag], s.poseMetrics, s.completed).id).toBe('desk-reset')
})

it('requires both sides, full observations and unrestricted balance before a harder standing flow', () => {
  const { s } = complete('balance-basics')
  const tree = s.poseMetrics.tree!
  for (const change of [{ upperSamples: 1 }, { sides: { RIGHT: tree.sides!.RIGHT } }]) {
    const metrics = { ...s.poseMetrics, tree: { ...tree, ...change } }
    expect(recommendedFlow(s.flowId, [], metrics, s.completed).id).toBe('balance-basics')
  }
  for (const tag of protections) {
    const next = recommendedFlow(s.flowId, [tag], s.poseMetrics, s.completed)
    expect(next.id).toBe(tag === 'shoulder-gentle' ? 'balance-basics' : 'desk-reset')
  }
})

it('keeps evening pauses and repeat or extend commands separate from credited time', () => {
  const s = practicing('evening-unwind', true)
  expect(targetMs(extendHold(s))).toBe(45000)
  expect(targetMs(repeat(extendHold(s)))).toBe(35000)
  const done = tickPreview({ ...s, last: 0, practice: { LEFT: 0, RIGHT: 34500 } }, 500)
  expect(done.lifecycle.phase).toBe('completing')
  const release = lineEnded(done, 1500)
  expect(pulse(release, 1500 + TRANSITION_MS).index).toBe(0)
  expect(pulse(release, 4500 + TRANSITION_MS)).toMatchObject({ index: 1, elapsed: 500 })
})
