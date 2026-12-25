import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { flows, languages, poses, type Language } from '../src/catalog'
import { InstructorVideo } from '../src/InstructorVideo'
import { recommendedFlow, swapLabel } from '../src/engine/comfort'
import { instructorModification, type InstructorState } from '../src/engine/instructorPlayer'
import { guidedLines } from '../src/engine/guidedLines'
import { evaluatePose } from '../src/engine/poseEvaluator'
import { flip, hasNextSide, initial, updatePlan } from '../src/engine/sessionMachine'
import { fixture } from './poseFixtures'

const both = ['shoulder-gentle', 'balance-support']

it('applies both substitutions to every guided flow and single pose, and undoes them on clear', () => {
  for (const requested of [...flows.map(flow => flow.ids), ...poses.map((_, i) => [i])]) {
    const s = initial(requested, false, both)
    const slugs = s.ids.map(id => poses[id].slug)
    expect(slugs).not.toContain('tree')
    expect(slugs).not.toContain('raised-arms')
    expect(s.ids).toHaveLength(requested.length)
    expect(updatePlan(s, [])).toMatchObject({ ids: requested, swaps: [], adaptationReason: '' })
  }
  const changed = initial([6, 1], false, both)
  expect(changed.ids.map(id => poses[id].slug)).toEqual(['mountain', 'five-pointed-star'])
  expect(changed.swaps.map(swapLabel)).toEqual(['Raised Arms → Five-Pointed Star', 'Tree → Mountain'])
  expect(changed.adaptationReason).toMatch(/Tree.*Mountain.*both feet grounded/)
  expect(hasNextSide(changed)).toBe(false)
})

it('resets both sides of Tree if a balance restriction arrives on the left', () => {
  const tree = flip(initial([6]))
  const adapted = updatePlan({ ...tree, practice: { LEFT: 7000, RIGHT: 20000 } }, ['balance-support'])
  expect(adapted).toMatchObject({ ids: [0], side: 'RIGHT', practice: { LEFT: 0, RIGHT: 0 } })
  expect(updatePlan(adapted, []).ids).toEqual([6])
})

const raised = poses.filter(pose => !['mountain', 'tree', 'seated-namaste'].includes(pose.slug))
it.each(raised)('matches the $slug overlay with the spoken shoulder variation on either side', pose => {
  const id = poses.indexOf(pose)
  const s = initial([id], false, ['shoulder-gentle'])
  const cleared = updatePlan(s, [])
  for (const side of ['RIGHT', 'LEFT'] as const) {
    for (const language of Object.keys(languages) as Language[]) {
      const state: InstructorState = {
        pose, side, comfort: s.comfort, language, entry: 0, paused: false, phase: 'active', reuseClip: false,
      }
      const setup = guidedLines(pose.slug, language, s.comfort.guardrails, side).setup
      expect(instructorModification(state)).toBe(setup)
      expect(setup).not.toBe(guidedLines(pose.slug, language, cleared.comfort, side).setup)
      expect(instructorModification({ ...state, comfort: cleared.comfort })).toBeUndefined()
      if (language === 'en-IN') {
        const html = renderToStaticMarkup(createElement(InstructorVideo, state))
        expect(html).toContain('Comfort modification')
        expect(html).toContain(setup)
        expect(renderToStaticMarkup(createElement(InstructorVideo, {
          ...state, comfort: cleared.comfort,
        }))).not.toContain('Comfort modification')
      }
    }
  }
  // Lowering the arms may never trigger a conflicting minimum-reach cue.
  const p = fixture(pose.slug)
  for (const i of [0, 1]) {
    p[13 + i] = { ...p[11 + i], y: p[11 + i].y + 0.05 }
    p[15 + i] = { ...p[11 + i], y: p[11 + i].y + 0.1 }
  }
  const check = () => evaluatePose(pose.slug, p, 'RIGHT', undefined, s.comfort)
  expect(check().isAligned).toBe(true)
  p[15].y = p[11].y - 0.08
  expect(check().primaryCueKey).toBe('Keep your arms at or below shoulder height')
})

it('refreshes spoken setup, video instructions and scoring even when a seated clip stays the same', () => {
  const s = initial([12])
  const modified = updatePlan(s, ['shoulder-gentle'])
  expect(modified.lifecycle.entry).toBeGreaterThan(s.lifecycle.entry)
  expect(modified.adaptationReason).toContain('shoulder comfort')
  const body = fixture('seated-cactus')
  const score = (state: typeof s) => evaluatePose('seated-cactus', body, 'RIGHT', undefined, state.comfort)
  expect(score(modified).primaryCueKey).toBe('Keep your arms at or below shoulder height')
  expect(score(updatePlan(modified, [])).isAligned).toBe(true)
})

it('offers an appropriate next flow and keeps it compatible with active comfort preferences', () => {
  const [desk, beginner] = flows
  expect(recommendedFlow(desk.name, [])).toBe(beginner)
  expect(recommendedFlow(beginner.name, []).name).toBe('Strength & Mobility')
  for (const restriction of ['knee-gentle', 'back-gentle', 'balance-support'])
    expect(recommendedFlow(beginner.name, [restriction])).toBe(desk)
  const shoulders = ['shoulder-gentle']
  const next = recommendedFlow(desk.name, shoulders)
  expect(initial(next.ids, false, shoulders).ids).toEqual([0, 2, 5, 8, 0])
})
