import { expect, it } from 'vitest'
import { flows, languages, poses, type Language, type Slug } from '../src/catalog'
import { beat, snapshot } from '../src/engine/coaching'
import { comfortMode, eligiblePose, suggestedPoses } from '../src/engine/comfort'
import { guideTargets } from '../src/engine/angleGuide'
import { applicableCue, cueKeyFor } from '../src/engine/formCues'
import { gentleLean, guidedLines, variationReasons } from '../src/engine/guidedLines'
import { evaluatePoseFrame } from '../src/engine/poseEvaluator'
import { routinePlan } from '../src/engine/routinePlan'
import { hasNextSide, initial, updatePlan } from '../src/engine/sessionMachine'
import { cueText } from '../src/voice/cues'
import { fixture, observedSeatedPose, raisedLean } from './poseFixtures'
import { practicing } from './sessionFixture'

const substitutions = [
  ['knee-gentle', 'tree', 'mountain'],
  ['knee-gentle', 'chair', 'five-pointed-star'],
  ['knee-gentle', 'goddess', 'mountain'],
  ['knee-gentle', 'warrior-i', 'mountain'],
  ['knee-gentle', 'warrior-ii', 'five-pointed-star'],
  ['balance-support', 'tree', 'mountain'],
  ['shoulder-gentle', 'raised-arms', 'five-pointed-star'],
  ['back-gentle', 'standing-side-bend', 'mountain'],
  ['back-gentle', 'triangle', 'five-pointed-star'],
] as const
const tags = ['knee-gentle', 'shoulder-gentle', 'balance-support', 'back-gentle']
const voices = Object.keys(languages).filter(code => code !== 'unknown') as Exclude<Language, 'unknown'>[]
const id = (slug: Slug) => poses.findIndex(pose => pose.slug === slug)

it.each(substitutions)('%s replaces %s with %s at every entry point', (tag, from, to) => {
  const guardrails = [tag]
  const mode = comfortMode(guardrails)
  expect(eligiblePose(from, mode)).toBe(false)
  expect(eligiblePose(to, mode)).toBe(true)
  const single = initial([id(from)], false, guardrails)
  expect(single.ids).toEqual([id(to)])
  expect(hasNextSide(single)).toBe(false)
  expect(single.swaps).toMatchObject([{ from, to }])
  expect(single.adaptationReason).toContain(poses[id(from)].name)
  expect(updatePlan(single, []).ids).toEqual([id(from)])

  const custom = routinePlan({ title: 'Practice', goal: '', rationale: '' }, [from], 'ta-IN', guardrails, false)
  expect(custom.poseSlugs).toEqual([to])
  expect(initial(custom).ids).toEqual(single.ids)
  // A plan prepared before a later note arrived must adapt at start, too.
  expect(initial({ ...custom, poseIndices: [id(from)], guardrails: [] }, false, guardrails).ids).toEqual(single.ids)
  const containing = flows.filter(flow => flow.ids.includes(id(from)))
  expect(containing.length).toBeGreaterThan(0)
  for (const flow of containing) {
    for (const request of [flow.id, flow.ids]) {
      const state = initial(request, false, guardrails)
      expect(state.ids).not.toContain(id(from))
      expect(state.ids[flow.ids.indexOf(id(from))]).toBe(id(to))
      expect(updatePlan(initial(request), guardrails).ids).toEqual(state.ids)
    }
  }
})

it('keeps every combined replacement eligible and limits all visible standing knees', () => {
  for (let bits = 1; bits < 16; bits++) {
    const guardrails = tags.filter((_, i) => bits & (1 << i))
    const plan = initial('full', false, guardrails)
    const suggestions = suggestedPoses(plan.comfort)
    expect(suggestions.length).toBeGreaterThanOrEqual(2)
    expect(suggestions.every(slug => eligiblePose(slug, plan.comfort))).toBe(true)
    for (const [index, original] of plan.requestedIds.entries()) {
      const requested = poses[original].slug
      const expected = substitutions.find(([tag, from]) => guardrails.includes(tag) && from === requested)
      const slug = poses[plan.ids[index]].slug
      expect(slug).toBe(expected?.[2] ?? requested)
      expect(eligiblePose(slug, plan.comfort)).toBe(true)
      const frame = evaluatePoseFrame(requested, fixture('mountain'), 'RIGHT', undefined, plan.comfort, 'full')
      expect(frame.slug).toBe(slug)
      if (plan.comfort.knees) {
        const knees = frame.checks.filter(check => check.kind === 'knee')
        expect(knees).toHaveLength(2)
        for (const check of knees) {
          expect(check.angle?.min).toBeGreaterThanOrEqual(145)
          expect(check.angle?.max).toBe(180)
          expect(check.cue).toMatch(/^Straighten/)
        }
      }
      if (plan.comfort.shoulders)
        expect(frame.checks.filter(check => check.kind === 'shoulderLimit')).toHaveLength(2)
      if (plan.comfort.balance)
        expect(frame.checks.find(check => check.kind === 'grounded')?.ok).toBe(true)
    }
  }
})

it.each(['LEFT', 'RIGHT'] as const)('checks both feet on a supported standing start with a lifted %s ankle', side => {
  const tags = ['balance-support']
  const mode = comfortMode(tags)
  expect(suggestedPoses(mode).every(slug => slug.startsWith('seated-'))).toBe(true)
  const ordinary = practicing([id('mountain')])
  ordinary.practice.RIGHT = 7000
  const changed = updatePlan(ordinary, tags)
  expect(changed.lifecycle.entry).toBeGreaterThan(ordinary.lifecycle.entry)
  expect(changed.adaptationReason).toContain('both feet grounded')
  const points = fixture('mountain')
  const evaluate = () => evaluatePoseFrame('mountain', points, side, undefined, tags, 'full')
  expect(evaluate().result.score).toBe(100)
  const [lifted, other] = side === 'RIGHT' ? [28, 27] : [27, 28]
  points[lifted].x = 0.5
  points[lifted].y = points[other - 2].y
  const frame = evaluate()
  expect(frame.result.score).toBeLessThan(100)
  expect(frame.result.primaryCueKey).toBe('Keep both feet on the ground')
  const screen = points.map(p => ({ x: p.x * 720, y: p.y * 720 }))
  expect(guideTargets(frame, screen, 720, 720)).toMatchObject([
    { kind: 'ring', to: { x: screen[lifted].x, y: screen[other].y } },
  ])
  for (const language of voices) {
    const reminder = cueText('keep_feet_down', language)!
    expect(guidedLines('mountain', language, tags).setup).toContain(reminder)
    const cue = frame.result.primaryCueKey
    const live = { language, cue, steadyCue: cue, cueKey: cueKeyFor(cue, frame.result.score), score: frame.result.score }
    expect(beat(changed, live)).toMatchObject({ text: reminder, speak: 'correction' })
  }
  points[lifted].visibility = 0
  expect(evaluatePoseFrame('mountain', points, side, undefined, tags, 'upper').result.score).toBeNull()
})

it.each(voices)('uses the substituted %s script and rejects stale cues after a protection changes', language => {
  for (const [tag, from, to] of substitutions) {
    for (const easier of [false, true]) {
      expect(guidedLines(from, language, [tag], 'RIGHT', easier))
        .toEqual(guidedLines(to, language, [tag], 'RIGHT', easier))
    }
  }
  for (const [tag, slug, cue] of [
    ['knee-gentle', 'tree', 'Bend your right knee a little more'],
    ['knee-gentle', 'warrior-ii', 'Bend your front knee a little more'],
    ['balance-support', 'tree', 'Lift your right foot'],
    ['back-gentle', 'triangle', 'Lean toward your right'],
    ['shoulder-gentle', 'standing-side-bend', 'Reach higher'],
  ] as const) {
    const state = practicing([id(slug)], false, [tag])
    state.practice.RIGHT = 6500
    const live = { cue, steadyCue: cue, cueKey: cueKeyFor(cue, 50), language, score: 50, guardrails: [], framing: 'full' }
    const feedback = beat(state, live)
    expect(feedback.speak).not.toBe('correction')
    expect(snapshot(state, feedback, live)).toMatchObject({ guardrails: [tag], topIssue: null })
  }
  const state = practicing([id('tree')], false, ['knee-gentle'])
  const cue = 'Straighten your right knee slightly'
  const live = { cue, steadyCue: cue, cueKey: 'ease_right_knee', language, score: 80, guardrails: [], framing: 'full' }
  expect(applicableCue(live.cueKey, 'mountain', undefined, state.comfort)).toBe(true)
  expect(beat(state, live)).toMatchObject({ speak: 'correction', text: cueText(live.cueKey, language) })
})

it.each(['LEFT', 'RIGHT'] as const)('introduces and enforces a smaller %s seated stretch for back comfort', side => {
  const slug = 'seated-side-stretch'
  const state = practicing([id(slug)])
  state.side = side
  state.practice[side] = 5000
  const tags = ['back-gentle']
  const adapted = updatePlan(state, tags)
  expect(adapted.lifecycle.entry).toBeGreaterThan(state.lifecycle.entry)
  expect(adapted.practice[side]).toBe(0)
  for (const language of voices) {
    const reminder = variationReasons[language][2]
    const lines = guidedLines(slug, language, tags, side)
    expect(lines.setup).toContain(reminder)
    expect(lines.modification).toContain(reminder)
    expect(gentleLean(slug, language, tags, side)).toContain(reminder)
  }
  for (const framing of ['full', 'upper'] as const) {
    const evaluate = (degrees: number, guardrails: string[]) => observedSeatedPose(
      slug, raisedLean(side, degrees).slice(0, framing === 'upper' ? 23 : 33), side, guardrails, framing,
    )
    expect(evaluate(6, tags).score).toBe(100)
    expect(evaluate(24, []).score).toBe(100)
    const result = evaluate(24, tags)
    expect(result.score).toBeLessThan(100)
    expect(result.primaryCueKey).toBe('Ease out of the side bend slightly')
    for (const language of voices) {
      const live = {
        framing, language, score: result.score, guardrails: tags, cue: result.primaryCueKey,
        steadyCue: result.primaryCueKey, cueKey: 'ease_side_bend',
      }
      const feedback = beat(adapted, live)
      const text = cueText('ease_side_bend', language)
      expect(feedback).toMatchObject({ speak: 'correction', text })
      expect(snapshot(adapted, feedback, live).howToSteps).toMatchObject({ setup: text, modification: text })
    }
  }
})
