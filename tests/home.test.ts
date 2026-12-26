import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { Home, trial, voiceExample } from '../src/Home'
import { flows, languages, poses } from '../src/catalog'
import { localIntent, snapshot, beat } from '../src/engine/coaching'
import { hasNextSide, initial } from '../src/engine/sessionMachine'

const markup = renderToStaticMarkup(createElement(Home, { start: () => {} }))

it('features both short beginner flows first and rounds all six estimates', () => {
  const cards = markup.split('class="flow tone').slice(1)
  expect(cards.map(card => card.match(/<h3>([^<]+)<\/h3>/)?.[1].replaceAll('&amp;', '&'))).toEqual([
    'Desk & Seated Calm', 'Beginner Standing Surya',
    'Morning Energizer', 'Balance & Strength', 'Strength & Mobility', 'Full 10-Asana Flow',
  ])
  expect(cards[0]).toContain('Try right at your laptop - no standing needed')
  expect(cards.map(card => card.match(/\d+ min/)?.[0])).toEqual(['2 min', '2 min', '3 min', '3 min', '2 min', '5 min'])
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
  expect(markup).toContain('Start live practice')
  expect(markup).not.toContain('Two beginner poses')
  expect(markup).not.toContain('Uses camera and microphone')
  expect(markup).not.toContain('Mountain → Raised Arms')
  expect(markup.indexOf('Sarvam Vision')).toBeLessThan(markup.indexOf('Guided flows'))
  expect(markup).toContain('Scan a comfort note')
  expect(markup).toContain('Try a sample')
  expect(markup).toContain('23 Indian languages')
  expect(markup).not.toContain('Hindi sample')
  const supported = markup.split('class="note-languages"')[1].split('</details>')[0]
  expect(supported.match(/<bdi lang=/g)).toHaveLength(23)
  expect(supported).toContain('sat-IN')
  expect(supported).toContain('mni-IN')
  expect(markup).toContain(voiceExample['te-IN'])
  expect(markup).toContain(voiceExample['en-IN'])
  const quick = markup.split('Quick practice')[1]
  for (const pose of poses) {
    expect(quick).toContain(pose.name)
    expect(quick).toContain('/poses/' + pose.slug + '.jpg')
  }
})

it('shows a working time question in every active coaching language without adding a selector', () => {
  expect(Object.keys(voiceExample).sort()).toEqual(Object.keys(languages).filter(c => c !== 'unknown').sort())
  for (const language of Object.keys(voiceExample) as (keyof typeof voiceExample)[]) {
    const html = renderToStaticMarkup(createElement(Home, { start: () => {}, language }))
    const question = voiceExample[language]
    expect(html).toContain(`<q lang="${language}">${question}</q>`)
    expect(html).not.toContain('<select')
    const s = initial(trial)
    const live = { cue: null, score: 100, guardrails: [], framing: 'upper', language, steadyCue: null, cueKey: null }
    expect(localIntent(question, snapshot(s, beat(s, live), live), language))
      .toMatchObject({ kind: 'answer', text: expect.stringContaining('20') })
  }
})
