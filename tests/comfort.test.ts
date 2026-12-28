import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { flows, languages, poses, type Language } from '../src/catalog'
import { InstructorVideo, PracticeModification } from '../src/InstructorVideo'
import { recommendedFlow, swapLabel } from '../src/engine/comfort'
import { instructorModification, type InstructorState } from '../src/engine/instructorPlayer'
import { guidedLines } from '../src/engine/guidedLines'
import { evaluatePose } from '../src/engine/poseEvaluator'
import { flip, hasNextSide, initial, updatePlan } from '../src/engine/sessionMachine'
import { fixture, gentleLean, handsOnHips, observedSeatedPose } from './poseFixtures'

const both = ['shoulder-gentle', 'balance-support']

it.each((Object.keys(languages) as Language[]).filter(code => code !== 'unknown'))(
  'gives portrait practice a persistent %s explanation separate from the instructor', language => {
    const render = (id: number, tags: string[], easier = false) => renderToStaticMarkup(
      createElement(PracticeModification, {
        pose: poses[id], side: 'LEFT', comfort: initial([id], false, tags).comfort, language, easier,
      }),
    )
    const shoulder = render(11, ['shoulder-gentle'])
    const back = render(11, ['back-gentle'])
    const easier = render(2, [], true)
    for (const html of [shoulder, back, easier]) {
      expect(html).toContain('class="comfort-modification" role="status" lang="' + language + '"')
      expect(html).not.toMatch(/<(video|svg|img)/)
      if (language !== 'en-IN') expect(html.replace(/<[^>]+>/g, '')).not.toMatch(/[a-z]/i)
    }
    expect(shoulder).toContain(guidedLines('seated-side-stretch', language, ['shoulder-gentle'], 'LEFT').setup)
    expect(easier).toContain(guidedLines('five-pointed-star', language, [], 'LEFT', true).modification)
    expect(back).not.toBe(shoulder)
    expect(render(11, [])).toBe('')
    expect(render(10, ['shoulder-gentle'])).toBe('')
  },
)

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
it.each(raised)('replaces the $slug recording with its spoken shoulder variation on either side', pose => {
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
        expect(html).not.toContain('<video')
        expect(html).toContain(`data-pose="${pose.slug}"`)
        expect(html).toContain(side === 'RIGHT' ? 'transform:none' : 'transform:scaleX(-1)')
        expect(html).toContain('Comfort modification')
        expect(html).toContain(setup)
        const original = renderToStaticMarkup(createElement(InstructorVideo, {
          ...state, comfort: cleared.comfort,
        }))
        expect(original).not.toContain('Comfort modification')
        expect(original).toContain('/poses/' + pose.slug + '.mp4')
      }
    }
  }
  // Open Star below the ceiling and lean into the seated stretch.
  const active = poses[s.ids[0]].slug
  const p = active === 'seated-side-stretch' ? gentleLean() : fixture(active)
  for (const i of [0, 1]) {
    if (active === 'five-pointed-star') {
      p[13 + i].y += 0.02
      p[15 + i].y += 0.04
      continue
    }
    p[13 + i] = { ...p[11 + i], y: p[11 + i].y + 0.05 }
    p[15 + i] = { ...p[11 + i], y: p[11 + i].y + 0.1 }
    if (pose.slug === 'seated-cactus') p[15 + i].x += (i ? -1 : 1) * 0.04
  }
  if (pose.slug === 'warrior-i') handsOnHips(p)
  const check = () => observedSeatedPose(pose.slug, p, 'RIGHT', s.comfort.guardrails, 'full')
  expect(check().isAligned).toBe(true)
  p[15].y = p[11].y - 0.08
  expect(check().primaryCueKey).toBe('Keep your arms at or below shoulder height')
})

it('refreshes spoken setup, demonstration and scoring for the same seated exercise', () => {
  const s = initial([12])
  const modified = updatePlan(s, ['shoulder-gentle'])
  expect(modified.lifecycle.entry).toBeGreaterThan(s.lifecycle.entry)
  expect(modified.adaptationReason).toContain('shoulder comfort')
  const body = fixture('seated-cactus')
  const score = (state: typeof s) => evaluatePose('seated-cactus', body, 'RIGHT', undefined, state.comfort)
  expect(score(modified).primaryCueKey).toBe('Keep your arms at or below shoulder height')
  expect(score(updatePlan(modified, [])).isAligned).toBe(true)
})

it('does not prime a restricted next clip during a neutral pose or transition', () => {
  const { comfort } = initial([10, 11], false, both)
  for (const phase of ['active', 'transition'] as const) {
    const html = renderToStaticMarkup(createElement(InstructorVideo, {
      pose: poses[10], nextPose: poses[11], comfort, side: 'RIGHT', entry: 0,
      phase, paused: false, reuseClip: false,
    }))
    expect(html).toContain('/poses/seated-namaste.mp4')
    expect(html).not.toContain('seated-side-stretch.mp4')
  }
})

it('requires completed poses and routine coverage before recommending progression', () => {
  const [desk, beginner] = flows
  const glimpse = { points: 1100, samples: 11, upperSamples: 0, alignedMs: 4000, practiceMs: 5000 }
  expect(recommendedFlow(beginner.name, [], { mountain: glimpse }, 0)).toBe(desk)
  expect(recommendedFlow(beginner.name, [], { mountain: glimpse }, 5)).toBe(desk)
  expect(recommendedFlow(beginner.name, [])).toBe(desk)
  expect(recommendedFlow(desk.name, [])).toBe(desk)
})

it('checks the weakest movement, both sides and the repeated Mountain before progression', () => {
  const [desk, beginner] = flows
  const stable = (seconds: number) => ({
    points: 950, samples: 10, upperSamples: 0, alignedMs: 800 * seconds, practiceMs: 1000 * seconds,
  })
  const strong = {
    mountain: stable(40), 'raised-arms': stable(20), chair: stable(15),
    'standing-side-bend': { ...stable(40), sides: { RIGHT: stable(20), LEFT: stable(20) } },
  }
  expect(recommendedFlow(beginner.name, [], strong, 5)).toBe(flows[4])
  expect(recommendedFlow(beginner.name, [], strong, 4)).toBe(desk)
  expect(recommendedFlow(beginner.name, [], { ...strong, mountain: stable(20) }, 5)).toBe(desk)
  expect(recommendedFlow(beginner.name, [], { ...strong, 'standing-side-bend': stable(40) }, 5)).toBe(desk)
  for (const weaker of [{ points: 520 }, { alignedMs: 2000 }, stable(10)]) {
    const sides = { RIGHT: stable(30), LEFT: { ...stable(20), ...weaker } }
    const partial = { ...strong, 'standing-side-bend': { ...stable(40), sides } }
    expect(recommendedFlow(beginner.name, [], partial, 5)).toBe(desk)
  }
  for (const upperSamples of [1, 10]) {
    const partial = { ...strong, chair: { ...stable(15), upperSamples } }
    expect(recommendedFlow(beginner.name, [], partial, 5)).toBe(beginner)
  }
  for (const tag of ['knee-gentle', 'balance-support', 'back-gentle'])
    expect(recommendedFlow(beginner.name, [tag], strong, 5)).toBe(desk)
  const adapted = { ...strong, 'five-pointed-star': stable(20) }
  expect(recommendedFlow(beginner.name, ['shoulder-gentle'], adapted, 5)).toBe(beginner)
})
