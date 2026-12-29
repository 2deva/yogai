import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { CustomRoutine, RoutinePreview } from '../src/CustomRoutine'
import type { HomeMic } from '../src/Dictation'
import { poses } from '../src/catalog'
import { fallbackRoutine } from '../src/engine/routinePlan'

it('localizes the preview and keeps the generated title and goal in the request language', () => {
  const plan = fallbackRoutine('5 minutes', 'te-IN', ['knee-gentle'])
  const t = vi.fn((source: string) => '[' + source + ']')
  const html = renderToStaticMarkup(createElement(RoutinePreview, { plan, start: vi.fn(), t }))
  expect(html).toContain('aria-label="[Routine poses]"')
  expect(html).toContain('[Start routine]')
  expect(html).toContain('[Gentle knees]')
  for (const id of plan.poseIndices) expect(html).toContain('[' + poses[id].name + ']')
  for (const content of [plan.title, plan.goal]) {
    expect(t).not.toHaveBeenCalledWith(content)
    expect(html).toContain('lang="te-IN" dir="auto">' + content + '<')
  }
})

it.each([
  ['opening', 'Cancel', 'Waiting for microphone…'],
  ['recording', 'Stop recording', 'Listening for up to 15 seconds. Tap to stop.'],
  ['sending', 'Writing…', 'Writing your request…'],
] as const)('localizes the request field and microphone controls while %s', (phase, label, status) => {
  const mic: HomeMic = {
    capture: { controller: new AbortController(), purpose: 'routine', phase },
    cancel: vi.fn(), speak: vi.fn(),
  }
  const html = renderToStaticMarkup(createElement(CustomRoutine, {
    mic, guardrails: [], language: 'unknown', start: vi.fn(), t: source => '[' + source + ']',
  }))
  expect(html).toContain('placeholder="[A gentle break at my desk]"')
  expect(html).toContain('aria-label="[What would you like to practise?]"')
  expect(html).toContain('aria-label="[' + label + ']"')
  expect(html).toContain('[' + status + ']')
})
