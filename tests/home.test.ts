import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { adaptationQuestion, Home, trial, voiceExample } from '../src/Home'
import { flows, languages, poses } from '../src/catalog'
import { localIntent, snapshot, beat } from '../src/engine/coaching'
import { adaptedSeatedIds, comfortMode } from '../src/engine/comfort'
import { sessionFlow } from '../src/practiceHistory'
import { hasNextSide, initial } from '../src/engine/sessionMachine'
import { cueText } from '../src/voice/cueLibrary'
import { practicing } from './sessionFixture'

const markup = renderToStaticMarkup(createElement(Home, { start: () => {} }))
const hero = markup.split('</section>')[0]

it('features both short beginner flows first and rounds all nine estimates', () => {
  const cards = markup.split('class="flow tone').slice(1).map(card => card.split('</button>')[0])
  expect(cards.map(card => card.match(/<h3 lang="en-IN">([^<]+)<\/h3>/)?.[1].replaceAll('&amp;', '&'))).toEqual([
    'Desk & Seated Calm', 'Beginner Standing Surya',
    'Morning Energizer', 'Balance & Strength', 'Strength & Mobility', 'Full 10-Asana Flow',
    'One-Minute Desk Reset', 'Gentle Evening Unwind', 'Standing Balance Basics',
  ])
  expect(cards[0]).toContain('Try right at your laptop - no standing needed')
  expect(cards.map(card => card.match(/>\s*(Seated|Standing)\s*</)?.[1])).toEqual([
    'Seated', 'Standing', 'Standing', 'Standing', 'Standing', 'Standing', 'Seated', 'Seated', 'Standing',
  ])
  expect(cards.map(card => card.match(/\d+ min/)?.[0])).toEqual([
    '2 min', '2 min', '3 min', '3 min', '2 min', '5 min', '1 min', '3 min', '2 min',
  ])
  for (const card of cards) {
    expect(card).toMatch(/<span class="flow-badge" lang="en-IN">[^<]+<\/span>/)
    expect(card).toContain('preserveAspectRatio="xMidYMid meet"')
  }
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

it('features the seated instructor without loading any practice videos on Home', () => {
  const portrait = hero.match(/<img\b[^>]*>/)?.[0] ?? ''
  expect(portrait).toContain('src="/poses/seated-namaste.jpg"')
  expect(portrait).toContain('width="720"')
  expect(portrait).toContain('height="720"')
  expect(portrait).toMatch(/fetchpriority="high"/i)
  expect(markup).not.toMatch(/<video|\.mp4/)
})

it('explains live posture checks, pose guidance and hands-free coaching in the hero', () => {
  expect(hero).toContain('Your live AI yoga coach')
  expect(hero).toContain('Find your <em>flow.</em>')
  expect(hero).toContain('Your camera checks your posture in real time.')
  expect(hero).toContain('A live pose guide shows you what to adjust.')
  expect(hero).toContain('Get hands-free voice coaching in 11 languages.')
  expect(hero).toContain('In practice, ask')
  expect(hero).toContain('Your coach answers in the language you speak.')
})

it('keeps the beginner trial and comfort notes accessible on Home', () => {
  expect(trial).toBe(flows[0].ids)
  expect(trial.map(id => poses[id].slug)).toEqual(['seated-namaste', 'seated-side-stretch', 'seated-cactus'])
  expect(hero).toContain('Try seated coaching')
  expect(markup).not.toContain('Two beginner poses')
  expect(hero).toContain('Stay seated. We’ll ask for camera and microphone access.')
  expect(markup).not.toContain('Mountain → Raised Arms')
  expect(markup).toContain('Adapt yoga to your comfort')
  expect(markup).toContain('adjust poses around pain or injury')
  expect(markup).toContain('PDF, photo or voice note')
  expect(markup).toContain('Share what to avoid')
  expect(markup).toContain('Try a sample')
  expect(markup).toContain('22 Indian languages + English')
  expect(markup).not.toContain('Hindi sample')
  const supported = markup.split('class="note-languages"')[1].split('</details>')[0]
  expect(supported.match(/<bdi lang=/g)).toHaveLength(23)
  expect(supported).toContain('sat-IN')
  expect(supported).toContain('mni-IN')
  expect([...markup.matchAll(/<q lang="([^"]+)"/g)].map(match => match[1])).toEqual([
    'en-IN', 'hi-IN', 'te-IN', 'ta-IN', 'kn-IN', 'ml-IN', 'bn-IN', 'gu-IN', 'mr-IN', 'pa-IN', 'od-IN',
  ])
  expect(hero).toMatch(/<q lang="en-IN"[^>]*>Am I doing the pose correctly\?<\/q>/)
  expect(hero).toMatch(/<q lang="te-IN"[^>]*>ఈ ఆసనం సరిగ్గా చేస్తున్నానా\?<\/q>/)
  expect(markup).not.toContain('Auto-detect')
  expect(markup).not.toContain('<select')
  expect(markup).toContain('<details class="note-languages">')
})

it('groups all single poses by posture for quick practice', () => {
  const groups = markup.split('Quick practice')[1].split(/<h3\b[^>]*>/).slice(1)
  expect(groups).toHaveLength(2)
  expect(groups[0]).toMatch(/^Seated<\/h3>/)
  expect(groups[1]).toMatch(/^Standing<\/h3>/)
  for (const pose of poses) {
    const posture = pose.slug.startsWith('seated-') ? 'Seated' : 'Standing'
    const group = groups.find(html => html.startsWith(posture + '</h3>'))
    expect(group).toContain(pose.name)
    expect(group).toContain('/poses/' + pose.slug + '.jpg')
  }
})

it('starts with the screen language independently of the voice selection and exposes only that question to readers', () => {
  expect(Object.keys(voiceExample).sort()).toEqual(Object.keys(languages).filter(c => c !== 'unknown').sort())
  for (const language of Object.keys(voiceExample) as (keyof typeof voiceExample)[]) {
    const html = renderToStaticMarkup(createElement(Home, { start: () => {}, language, voiceLanguage: 'bn-IN' }))
    const question = voiceExample[language]
    const quotes = [...html.matchAll(/<q lang="([^"]+)"([^>]*)>([^<]+)<\/q>/g)]
    expect(quotes).toHaveLength(11)
    expect([quotes[0][1], quotes[0][3]]).toEqual([language, question])
    expect(quotes.filter(([, , attrs]) => !attrs.includes('aria-hidden="true"'))).toEqual([quotes[0]])
    expect(html).not.toMatch(/<select|Voice language/)
    expect(html).not.toContain('Auto-detect')
    const s = practicing(trial)
    const live = {
      cue: 'Bring your palms together at your chest', score: 50,
      guardrails: [], framing: 'upper', language, steadyCue: null, cueKey: null,
    }
    const context = snapshot(s, beat(s, live), live)
    const answer = { kind: 'answer', text: cueText('palms_together', language) }
    expect(localIntent(question, context, language)).toEqual(answer)
    expect(localIntent(question, context)).toEqual(answer)
  }
})

it('retains the full question cycle when the screen language has no voice examples', () => {
  const html = renderToStaticMarkup(createElement(Home, { start: () => {}, language: 'ks-IN', voiceLanguage: 'ta-IN' }))
  const codes = [...html.matchAll(/<q lang="([^"]+)"/g)].map(match => match[1])
  expect(codes[0]).toBe('en-IN')
  expect(codes.sort()).toEqual(Object.keys(voiceExample).sort())
  expect(html).not.toMatch(/Voice language|Auto-detect/)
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
