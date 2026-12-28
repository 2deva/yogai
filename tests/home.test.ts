import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { adaptationQuestion, Home, trial, voiceExample } from '../src/Home'
import { flows, languages, poses } from '../src/catalog'
import { localIntent, snapshot, beat } from '../src/engine/coaching'
import { adaptedSeatedIds, comfortMode } from '../src/engine/comfort'
import { sessionFlow } from '../src/practiceHistory'
import { hasNextSide, initial } from '../src/engine/sessionMachine'

const markup = renderToStaticMarkup(createElement(Home, { start: () => {} }))

it('features both short beginner flows first and rounds all nine estimates', () => {
  const cards = markup.split('class="flow tone').slice(1)
  expect(cards.map(card => card.match(/<h3 lang="en-IN">([^<]+)<\/h3>/)?.[1].replaceAll('&amp;', '&'))).toEqual([
    'Desk & Seated Calm', 'Beginner Standing Surya',
    'Morning Energizer', 'Balance & Strength', 'Strength & Mobility', 'Full 10-Asana Flow',
    'One-Minute Desk Reset', 'Gentle Evening Unwind', 'Standing Balance Basics',
  ])
  expect(cards[0]).toContain('Try right at your laptop - no standing needed')
  expect(cards.map(card => card.match(/\d+ min/)?.[0])).toEqual([
    '2 min', '2 min', '3 min', '3 min', '2 min', '5 min', '1 min', '3 min', '2 min',
  ])
  for (const card of cards) expect(card).toContain('preserveAspectRatio="xMidYMid meet"')
})

it('queues both sides of each stretch and comes back to Mountain in Surya', () => {
  const slugs = (index: number) => flows[index].ids.map(id => poses[id].slug)
  expect(slugs(4)).toEqual(['chair', 'goddess', 'warrior-i', 'warrior-ii'])
  expect(slugs(0)).toEqual(['seated-namaste', 'seated-side-stretch', 'seated-cactus'])
  expect(slugs(1)).toEqual(['mountain', 'raised-arms', 'standing-side-bend', 'chair', 'mountain'])
  for (const [flow, index] of [[0, 1], [1, 2]]) {
    expect(hasNextSide({ ...initial(flows[flow].ids), index })).toBe(true)
  }
  expect(initial(flows[0].ids, false, ['shoulder-gentle']).ids).toEqual(flows[0].ids)
  expect(initial(flows[1].ids, false, ['shoulder-gentle']).ids).toEqual([0, 2, 5, 8, 0])
})

it('keeps the beginner trial, Vision and all single poses accessible on Home', () => {
  expect(trial).toBe(flows[0].ids)
  expect(trial.map(id => poses[id].slug)).toEqual(['seated-namaste', 'seated-side-stretch', 'seated-cactus'])
  expect(markup).toContain('Try seated coaching')
  expect(markup).not.toContain('Two beginner poses')
  expect(markup).toContain('Stay seated. We’ll ask for camera and microphone access.')
  expect(markup).not.toContain('Mountain → Raised Arms')
  expect(markup.indexOf('Scan a comfort note')).toBeLessThan(markup.indexOf('Guided flows'))
  expect(markup).toContain('Scan a comfort note')
  expect(markup).toContain('Try a sample')
  expect(markup).toContain('22 Indian languages + English')
  expect(markup).not.toContain('Hindi sample')
  const supported = markup.split('class="note-languages"')[1].split('</details>')[0]
  expect(supported.match(/<bdi lang=/g)).toHaveLength(23)
  expect(supported).toContain('sat-IN')
  expect(supported).toContain('mni-IN')
  expect(markup).toContain('<q lang="en-IN">How can I relax my shoulders?</q>')
  expect(markup).toContain('<q lang="te-IN">భుజాలను ఎలా సడలించాలి?</q>')
  expect(markup).not.toContain('Auto-detect')
  expect(markup).not.toContain('<select')
  expect(markup).toContain('<details class="note-languages">')
  const quick = markup.split('Quick practice')[1]
  for (const pose of poses) {
    expect(quick).toContain(pose.name)
    expect(quick).toContain('/poses/' + pose.slug + '.jpg')
  }
})

it('shows one contextual coaching question in the active voice language', () => {
  expect(Object.keys(voiceExample).sort()).toEqual(Object.keys(languages).filter(c => c !== 'unknown').sort())
  for (const language of Object.keys(voiceExample) as (keyof typeof voiceExample)[]) {
    const html = renderToStaticMarkup(createElement(Home, { start: () => {}, language }))
    const question = voiceExample[language]
    expect(html).toContain(`<q lang="${language}">${question}</q>`)
    expect(html.match(/<q lang=/g)).toHaveLength(1)
    expect(html).not.toContain('<select')
    const s = initial(trial)
    const live = { cue: null, score: 100, guardrails: [], framing: 'upper', language, steadyCue: null, cueKey: null }
    expect(localIntent(question, snapshot(s, beat(s, live), live), language)).toBeNull()
  }
})

it.each([
  ['shoulder-gentle', 'seated-side-stretch', 'shoulder comfort'],
  ['back-gentle', 'seated-side-stretch', 'back comfort'],
  ['knee-gentle', 'seated-namaste', 'deep knee bends'],
  ['balance-support', 'seated-namaste', 'balance holds'],
])('starts the seated adaptation for %s in a laptop frame', (tag, first, reason) => {
  const ids = adaptedSeatedIds(comfortMode([tag]))
  const state = initial(ids, false, [tag])
  expect(poses[state.ids[0]].slug).toBe(first)
  expect(state.ids.every(id => poses[id].slug.startsWith('seated-'))).toBe(true)
  expect(sessionFlow(state)).toBe(flows[0].name)
  expect(state.adaptationReason).toContain(reason)
  expect(trial).toEqual([10, 11, 12])
})

it('uses the active voice language for questions about actual adaptations', () => {
  for (const code of Object.keys(voiceExample) as (keyof typeof voiceExample)[]) {
    const state = initial([11], false, ['shoulder-gentle'])
    const live = { cue: null, score: 100, guardrails: state.comfort.guardrails, framing: 'upper', language: code, steadyCue: null, cueKey: null }
    const context = snapshot(state, beat(state, live), live)
    expect(context.adaptationReason).toContain('lower-arm')
    for (const seatedOnly of [true, false]) {
      const question = adaptationQuestion(code, seatedOnly)
      expect(question).toMatch(/\?$/)
      if (code !== 'en-IN') expect(question).not.toMatch(/[a-z]/i)
      // Contextual questions go to the conversational coach.
      expect(localIntent(question, context, code)).toBeNull()
    }
  }
  expect(adaptationQuestion('hi-IN', false)).toBe('आसन क्यों बदला?')
  expect(adaptationQuestion('te-IN', false)).toBe('ఈ ఆసనం ఎందుకు మార్చారు?')
})
