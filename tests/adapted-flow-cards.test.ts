vi.mock('zustand', () => ({ useStore: (store: { getState(): unknown }) => store.getState() }))
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { Home } from '../src/Home'
import { preferences } from '../src/engine/guardrails'

afterEach(() => preferences.setState({ guardrails: [], summary: '', disclaimer: '' }))

function cards() {
  const markup = renderToStaticMarkup(createElement(Home, { start: () => {} }))
  return markup.split('class="flow tone').slice(1).map(card => card.split('</button>')[0])
}
const badge = (card: string) => card.match(/<span class="flow-badge" lang="[^"]+">([^<]+)<\/span>/)?.[1]

it('keeps the original flow descriptions when nothing is adapted', () => {
  expect(cards().map(badge)).toContain('Bend your knees and stretch your hips.')
})

it('describes the comfort adjustment instead of replaced knee bends', () => {
  preferences.setState({ guardrails: ['knee-gentle'], summary: '', disclaimer: '' })
  const all = cards()
  const strength = all.find(card => card.includes('Strength &amp; Mobility'))!
  expect(badge(strength)).toBe('Shallower knee bends')
  expect(all.map(badge)).not.toContain('Bend your knees and stretch your hips.')
  // Seated flows have no swaps, so their descriptions stay.
  expect(badge(all[0])).toBe('Try right at your laptop - no standing needed')
})

it('names each active adjustment when several protections swap poses', () => {
  preferences.setState({ guardrails: ['knee-gentle', 'shoulder-gentle'], summary: '', disclaimer: '' })
  const surya = cards().find(card => card.includes('Beginner Standing Surya'))!
  expect(badge(surya)).toBe('Shallower knee bends · Arms at or below shoulder height')
})
