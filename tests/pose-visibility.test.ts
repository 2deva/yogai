import { expect, it } from 'vitest'
import { languages, type Language } from '../src/catalog'
import { beat, localIntent, snapshot } from '../src/engine/coaching'
import { evaluatePose, inspectFraming } from '../src/engine/poseEvaluator'
import { observedAlignment, tick } from '../src/engine/sessionMachine'
import { cueKeyFor, cueText } from '../src/voice/cues'
import { guideCaption } from '../src/voice/sessionGuide'
import { fixture, position } from './poseFixtures'
import { practicing } from './sessionFixture'

it('asks for the missing landmarks until the head, shoulders and arms or hips are in frame', () => {
  const p = fixture('mountain')
  const inspect = () => inspectFraming(p)
  p[0].y = -0.1
  expect(inspect()).toEqual({ framing: 'none', prompt: 'Bring your head into view.' })
  p[11].visibility = 0
  expect(inspect().prompt).toMatch(/head and shoulders/)
  p[0].y = 0.1
  expect(inspect().prompt).toMatch(/both shoulders/)
  p[11].visibility = 1
  for (const i of [13, 14, 15, 16, 23]) p[i].visibility = 0
  expect(inspect()).toEqual({ framing: 'none', prompt: 'Show your elbows, hands or both hips.' })
  p[13].visibility = 1
  expect(inspect().framing).toBe('none')
  p[16].visibility = 1
  expect(inspect()).toEqual({ framing: 'upper', prompt: '' })
  p[13].visibility = p[16].visibility = 0
  p[23].visibility = 1
  p[27].y = 1.2
  expect(inspect()).toEqual({ framing: 'upper', prompt: '' })
})

it.each(['full', 'upper'] as const)('leaves Namaste unverified with one or both wrists missing in %s framing', framing => {
  const p = fixture('seated-namaste').slice(0, framing === 'upper' ? 23 : 33)
  const state = practicing([10])
  const check = () => evaluatePose('seated-namaste', p, 'RIGHT', undefined, [], framing)
  expect(check().score).toBe(100)
  p[15].y = 1.1
  expect(check()).toMatchObject({ score: null, isAligned: false, primaryCueKey: 'Show both hands at chest level' })
  p[16].visibility = 0.3
  const { score, primaryCueKey: cue, partial } = check()
  expect(inspectFraming(p).framing).toBe(framing)
  expect(score).toBeNull()
  expect(observedAlignment(tick(state, 500, score, partial)).alignment).toBeNull()
  expect(cueKeyFor(cue, score)).toBe('show_hands')
  for (const language of Object.keys(languages) as Language[]) {
    const live = { language, cue, score, partial, framing, guardrails: [], steadyCue: null, cueKey: null }
    const feedback = beat(state, live)
    const caption = guideCaption(state, { ...live, beat: feedback })
    expect(caption.text).toBe(cueText('show_hands', language))
    const snap = snapshot(state, feedback, live)
    expect(localIntent('Am I doing it right?', snap, language)).toMatchObject({ text: caption.text })
  }
})

it('requires joined wrists near the chest even when the shoulders are level', () => {
  const p = fixture('seated-namaste').slice(0, 23)
  for (const [x, y] of [[0.9, -3], [0.1, 0], [0.1, -6]]) {
    p[15] = position(x, y)
    p[16] = position(-x, y)
    const result = evaluatePose('seated-namaste', p, 'RIGHT', undefined, [], 'upper')
    expect(result.score).toBeLessThan(100)
    expect(result.primaryCueKey).toBe('Bring your palms together at your chest')
  }
})

function chairAt(degrees: number) {
  const p = fixture('chair').map(q => ({ ...q, z: 0 }))
  const depth = (p[23].y - p[11].y) * Math.tan(degrees * Math.PI / 180)
  for (const i of [11, 12, 13, 14, 15, 16]) p[i].z = -depth
  return p
}

it('allows a shallower Chair hinge for back comfort without asking for a deeper bend', () => {
  const check = (degrees: number, tags: string[]) =>
    evaluatePose('chair', chairAt(degrees), 'RIGHT', undefined, tags)
  expect(check(5, []).primaryCueKey).toBe('Lean forward slightly from your hips')
  expect(check(5, ['back-gentle']).score).toBe(100)
  for (const tags of [[], ['back-gentle']]) {
    expect(check(50, tags).score).toBe(100)
    expect(check(55, tags).primaryCueKey).toBe('Lift your chest a little')
  }
})

it('keeps visible Chair limits ahead of framing when one ankle is hidden', () => {
  const p = chairAt(60)
  p[28].visibility = 0
  // Knee protection substitutes Star, so exercise the actual Chair limits here.
  const tags = ['back-gentle']
  const state = practicing([8], false, tags)
  function check(key: string) {
    const { score, primaryCueKey: cue } = evaluatePose('chair', p, 'RIGHT', undefined, tags, 'upper')
    expect(score).toBeNull()
    expect(cueKeyFor(cue, score)).toBe(key)
    for (const language of Object.keys(languages) as Language[]) {
      const live = { language, cue, score, framing: 'upper', guardrails: tags, steadyCue: cue, cueKey: key }
      expect(beat(state, live)).toMatchObject({ speak: 'correction', cueKey: key, text: cueText(key, language) })
    }
  }
  check('chair_lift_chest')
  p[27] = { ...position(1, 4), z: 0 }
  check('ease_left_knee')
  p[25].visibility = 0
  check('chair_lift_chest')
  p[11].visibility = 0
  expect(evaluatePose('chair', p, 'RIGHT', undefined, tags, 'none').primaryCueKey).toBeNull()
})

it('accepts a centered Chair with a forward hinge and knee bends visible only in depth', () => {
  const p = fixture('chair')
  const world = chairAt(30)
  for (const i of [0, 1]) {
    for (const id of [25 + i, 27 + i]) {
      // The lower legs are directly below the hips in the camera projection.
      world[id].x = p[id].x = p[23 + i].x
      world[id].z = -3 / 24
    }
  }
  expect(evaluatePose('chair', p).isAligned).toBe(false)
  expect(evaluatePose('chair', p, 'RIGHT', world)).toMatchObject({ isAligned: true, score: 100 })
})

it.each(['world', 'image'] as const)('checks the forward Chair hinge using %s depth with no sideways shift', source => {
  const check = (angle: number) => source === 'world'
    ? evaluatePose('chair', chairAt(0), 'RIGHT', chairAt(angle))
    : evaluatePose('chair', chairAt(angle))
  const p = chairAt(30)
  expect(p[11].x + p[12].x).toBe(p[23].x + p[24].x)
  expect(check(30)).toMatchObject({ isAligned: true, score: 100 })
  for (const degrees of [-25, 0, 70]) {
    const result = check(degrees)
    expect(result.isAligned).toBe(false)
    const key = cueKeyFor(result.primaryCueKey, result.score)
    expect(key).toBe(degrees > 50 ? 'chair_lift_chest' : 'chair_hinge')
    for (const code of Object.keys(languages)) expect(cueText(key, code)).toBeTruthy()
  }
})

it('uses projected Chair foreshortening when depth is missing, without accepting a sideways lean', () => {
  const p = fixture('chair')
  const world = chairAt(0)
  world[11].z = NaN
  const check = () => evaluatePose('chair', p, 'RIGHT', world)
  expect(check().score).toBe(100)
  for (const i of [11, 12]) p[i].y = position(0, -4).y
  expect(check().primaryCueKey).toBe('Lean forward slightly from your hips')
  for (const i of [11, 12]) p[i].x += 0.08
  expect(check().primaryCueKey).toBe('Lean forward slightly from your hips')
  // Rotating an upright torso in the image shortens its vertical projection
  // but preserves its image length. It cannot stand in for a forward hinge.
  for (const i of [11, 12]) p[i] = position((i === 11 ? 1 : -1) + 1.8, -2.4)
  expect(check().primaryCueKey).toBe('Lean forward slightly from your hips')
  for (const i of [11, 12]) p[i] = position(i === 11 ? 1 : -1, -1)
  expect(check().primaryCueKey).toBe('Lift your chest a little')
})
