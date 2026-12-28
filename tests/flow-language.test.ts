import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { Home } from '../src/Home'
import { flows, poses, type Language } from '../src/catalog'
import { coachLanguage } from '../src/engine/coachLanguage'
import { SETTLE_MS, SILENCE_MS, TRANSITION_MS } from '../src/engine/conductor'
import { flowCopy } from '../src/engine/scripts/flows'
import { guidedLines } from '../src/engine/guidedLines'
import { initial, targetMs } from '../src/engine/sessionMachine'
import { BREATH_GAP_MS } from '../src/voice/playback'
import { guideCaption, upcomingLines } from '../src/voice/sessionGuide'
import { studio } from './guideFixture'

const ids = ['desk-reset', 'evening-unwind', 'balance-basics'] as const
const scripts: Record<Exclude<Language, 'unknown'>, RegExp> = {
  'en-IN': /\p{Script=Latin}/u,
  'hi-IN': /\p{Script=Devanagari}/u,
  'te-IN': /\p{Script=Telugu}/u,
  'ta-IN': /\p{Script=Tamil}/u,
  'kn-IN': /\p{Script=Kannada}/u,
  'ml-IN': /\p{Script=Malayalam}/u,
  'bn-IN': /\p{Script=Bengali}/u,
  'gu-IN': /\p{Script=Gujarati}/u,
  'mr-IN': /\p{Script=Devanagari}/u,
  'pa-IN': /\p{Script=Gurmukhi}/u,
  'od-IN': /\p{Script=Oriya}/u,
}
const codes = Object.keys(scripts) as (keyof typeof scripts)[]

it('defaults to the catalog names and goals before language detection', () => {
  for (const id of ids) {
    const { name, goal } = flows.find(flow => flow.id === id)!
    expect(flowCopy(id, 'unknown')).toMatchObject({ name, goal })
    expect(flowCopy(id, 'unknown')).toEqual(flowCopy(id, 'en-IN'))
  }
})

it.each(codes)('shows distinct %s routine cards below the original seated start', language => {
  const html = renderToStaticMarkup(createElement(Home, { language, start: () => {} }))
  const buttons = html.match(/<button\b[\s\S]*?<\/button>/g)!
  expect(buttons[0]).toContain('Try seated coaching')
  expect(html).not.toMatch(/<select|Auto-detect|Two beginner poses|Mountain → Raised Arms/)
  const names = flows.map(flow => flowCopy(flow.id, language).name)
  expect(new Set(names).size).toBe(flows.length)
  const cards = buttons.filter(button => button.includes('class="flow tone'))
  expect(cards).toHaveLength(flows.length)
  const descriptions = cards.map(card => {
    const badge = card.match(/<span class="flow-badge" lang="([^"]+)">([^<]+)<\/span>/)
    expect(badge?.[1]).toBe(language)
    expect(badge?.[2]).toMatch(scripts[language])
    if (language !== 'en-IN') expect(badge?.[2]).not.toMatch(/[a-z]/i)
    return badge?.[2]
  })
  expect(new Set(descriptions).size).toBe(flows.length)
  for (const id of ids) {
    const { name, goal, announcement } = flowCopy(id, language)
    for (const text of [name, goal, announcement]) {
      expect(text).toMatch(scripts[language])
      if (language !== 'en-IN') expect(text).not.toMatch(/[a-z]/i)
    }
    expect(announcement).toContain(name)
    expect(html.indexOf(name)).toBeGreaterThan(html.indexOf('Guided flows'))
    const card = buttons.find(button => button.includes(name))
    expect(card).toContain(goal)
  }
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it.each(ids.flatMap(id => codes.map(language => [id, language] as const)))(
  'speaks and captions the %s opening and measured or preview ending in %s',
  async (id, language) => {
    const { name, announcement } = flowCopy(id, language)
    const copy = coachLanguage(language)
    for (const preview of [false, true]) {
      const guardrails = preview ? ['shoulder-gentle', 'balance-support'] : []
      const state = initial(id, preview, guardrails)
      const h = studio(state, language)
      const setup = guidedLines(poses[state.ids[0]].slug, language, guardrails).setup
      const intro = upcomingLines(state, h.view())[0].text
      expect(intro).toContain(announcement)
      expect(intro).toContain(setup)
      await h.step()
      await h.step(SETTLE_MS)
      expect(h.heard).toEqual([intro])
      expect(guideCaption(h.state(), h.view()).text).toBe(intro)
      h.end()

      // Resume at the last completed hold, including both sides of Tree.
      const index = state.ids.length - 1
      const last = { ...h.state(), index, completed: index }
      const both = !!poses[last.ids[index]].activeScreenSide
      last.practice = { RIGHT: targetMs(last), LEFT: both ? targetMs(last) : 0 }
      if (both) last.side = 'LEFT'
      last.lifecycle = { ...last.lifecycle, phase: 'completing', entry: index, since: performance.now() }
      h.store.setState(last)
      const closing = upcomingLines(last, h.view()).at(-1)!.text
      expect(closing).toContain(name)
      expect(closing).toContain((preview ? copy.previewRecap : copy.recap)(state.ids.length))
      await h.step(Math.max(SILENCE_MS, BREATH_GAP_MS))
      expect(h.heard.at(-1)).toBe(guidedLines(poses[last.ids[index]].slug, language, guardrails, last.side).release)
      h.end()
      await h.step(TRANSITION_MS + last.releasePauseSeconds * 1000)
      expect(h.heard.at(-1)).toBe(closing)
      expect(guideCaption(h.state(), h.view()).text).toBe(closing)
      h.end()
      expect(h.state().lifecycle.phase).toBe('done')
      h.guide.close()
    }
  },
)
