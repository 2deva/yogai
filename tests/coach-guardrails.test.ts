import { afterEach, expect, it, vi } from 'vitest'
import coach from '../api/coach'
import { chat } from '../server/sarvam'
import { languages, type Language } from '../src/catalog'
import { coachLanguage } from '../src/engine/coachLanguage'
import { guidedLines, inlineSideSwitch } from '../src/engine/guidedLines'
import { coachReplies } from '../src/engine/scripts/coachReplies'
import { feedbackLines } from '../src/engine/scripts/feedback'
import { respondToSpeech } from '../src/voice/conversation'
import { cues } from '../src/voice/cueLibrary'
import { studio } from './guideFixture'
import { practicing } from './sessionFixture'

vi.mock('../server/sarvam', async importOriginal => ({
  ...await importOriginal<typeof import('../server/sarvam')>(),
  endpoint: (_offline: object, handler: (request: Request) => Promise<object>) => async (request: Request) => {
    const result = await handler(request)
    return result instanceof Response ? result : Response.json(result)
  },
  chat: vi.fn(), prism: async () => ({}),
}))

afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

type Code = Exclude<Language, 'unknown'>
const codes = (Object.keys(languages) as Language[]).filter(code => code !== 'unknown')
const shoulder = ['shoulder-gentle']
const stretch = { pose: 'Seated Side Stretch', side: 'left', guardrails: shoulder, phase: 'active' }
const overhead = 'Lift both hands high overhead'

async function ask(
  language_code: Code, session: object, speech_text: string, caption_text = speech_text, extra = {},
) {
  vi.mocked(chat).mockResolvedValueOnce({ speech_text, caption_text, action: 'stop' })
  const result = await coach(new Request('https://localhost/api/coach', {
    method: 'POST',
    body: JSON.stringify({ text: 'What should I do with my hands?', language_code, session, ...extra }),
  }))
  expect(result.status).toBe(200)
  return result.json()
}

it.each(codes)('replaces contradictory %s speech and captions with the current guarded release', async code => {
  const unsafe = code === 'en-IN' ? overhead : guidedLines('raised-arms', code).setup
  const lines = guidedLines('seated-side-stretch', code, shoulder, 'LEFT')
  const session = { ...stretch, howToSteps: { setup: unsafe }, lastInstruction: unsafe, topIssue: 'Reach higher' }
  const reply = await ask(code, session, unsafe)
  expect(reply).toEqual({
    speech_text: lines.release, caption_text: lines.release, language_code: code, action: 'none',
  })
  const [system, input] = vi.mocked(chat).mock.calls[0]
  expect(system).toContain('shoulder-gentle')
  expect(system).toContain('hands resting on thighs')
  expect(system).toContain('approvedAnswers')
  expect(input).toMatchObject({
    approvedAnswers: { setup: lines.setup.slice(inlineSideSwitch(code, 'left').length) },
  })
  expect(JSON.stringify(input)).not.toContain(unsafe)
  expect(JSON.stringify(input)).not.toContain('Reach higher')
  const lead = feedbackLines(code).encouragement.support
  expect(await ask(code, session, lead + ' ' + unsafe, lead)).toEqual(reply)
  expect(await ask(code, session, overhead, lead)).toEqual(reply)
})

it.each(codes)('preserves safe %s movement, timing and encouragement and rejects the wrong side', async code => {
  const session = { ...stretch, remainingSec: 12 }
  const correct = guidedLines('seated-side-stretch', code, shoulder, 'LEFT')
  const setup = correct.setup.slice(inlineSideSwitch(code, 'left').length)
  for (const line of [
    setup, correct.breath, coachLanguage(code).time(12, true), feedbackLines(code).encouragement.support,
    coachReplies[code].patience, coachReplies[code].shoulders,
  ]) {
    expect(await ask(code, session, line, overhead)).toEqual({
      speech_text: line, caption_text: line, language_code: code, action: 'none',
    })
  }
  const wrongSide = guidedLines('seated-side-stretch', code, shoulder, 'RIGHT').setup
  expect((await ask(code, session, wrongSide)).speech_text).toBe(correct.release)
})

it.each(codes)('blocks contraindicated %s poses and unverified setup from stale sessions', async code => {
  for (const [slug, pose, tag] of [
    ['tree', 'Tree', 'balance-support'],
    ['tree', 'Tree', 'knee-gentle'],
    ['chair', 'Chair', 'knee-gentle'],
    ['triangle', 'Triangle', 'back-gentle'],
    ['raised-arms', 'Raised Arms', 'shoulder-gentle'],
  ] as const) {
    const unsafe = guidedLines(slug, code).setup
    const session = { pose, side: 'right', guardrails: [tag] }
    const reply = await ask(code, session, unsafe)
    const rest = cues[code].release_gently.text
    expect(reply).toMatchObject({ speech_text: rest, caption_text: rest, action: 'none' })
    const [system, input] = vi.mocked(chat).mock.calls.at(-1)!
    expect(system).toContain(tag)
    expect(input).not.toHaveProperty('approvedAnswers.setup')
  }
})

it.each(codes)('protects %s easier variations and measured limits without a saved tag', async code => {
  const easy = { pose: 'Seated Chest Opener', easier: true }
  const stale = guidedLines('seated-cactus', code).setup
  const current = guidedLines('seated-cactus', code, [], 'RIGHT', true)
  expect((await ask(code, easy, stale)).speech_text).toBe(current.release)
  expect((await ask(code, easy, current.setup)).speech_text).toBe(current.setup)
  const warrior = { pose: 'Warrior II', side: 'right', topIssue: 'Straighten your front knee slightly' }
  const reply = await ask(code, warrior, guidedLines('warrior-ii', code).setup)
  expect(reply.speech_text).toBe(cues[code].ease_front_knee.text)
  expect(vi.mocked(chat).mock.calls.at(-1)![1]).not.toHaveProperty('approvedAnswers.setup')
})

it('merges legacy limits with current limits and localizes the fallback after a language switch', async () => {
  const reply = await ask('en-IN', { ...stretch, guardrails: ['knee-gentle'] }, overhead, overhead,
    { text: 'Can you explain in Tamil?', guardrails: shoulder })
  expect(reply.language_code).toBe('ta-IN')
  expect(reply.speech_text).toBe(guidedLines('seated-side-stretch', 'ta-IN', shoulder, 'LEFT').release)
  const [prompt] = vi.mocked(chat).mock.calls[0]
  expect(prompt).toContain('knee-gentle')
  expect(prompt).toContain('shoulder-gentle')
})

it.each(codes)('only offers %s explanations for active comfort settings', async code => {
  const session = { pose: 'Mountain', guardrails: ['knee-gentle', 'back-gentle', 'balance-support'] }
  const { shoulders, knees, back, balance } = coachReplies[code]
  expect((await ask(code, session, knees)).speech_text).toBe(knees)
  expect((await ask(code, session, shoulders)).speech_text).not.toBe(shoulders)
  const input = vi.mocked(chat).mock.calls[0][1]
  expect(input).toMatchObject({ approvedAnswers: { knees, back, balance } })
  expect(input).not.toHaveProperty('approvedAnswers.shoulders')
})

it('keeps an unconstrained conversational answer intact', async () => {
  const text = 'You’ve finished two more poses since we last talked.'
  expect(await ask('en-IN', { pose: 'Mountain' }, text)).toMatchObject({
    speech_text: text, caption_text: text, action: 'none',
  })
})

it.each(codes)('rechecks %s audio and captions when a legacy server returns an unsafe answer', async code => {
  const h = studio(practicing([11], false, shoulder), code)
  const send = h.fetcher.getMockImplementation()!
  const unsafe = guidedLines('raised-arms', code).setup
  const expected = guidedLines('seated-side-stretch', code, shoulder).release
  h.fetcher.mockImplementation(async (url, init) => {
    if (url === '/api/stt') return Response.json({ transcript: 'What about my hands?', language_code: code })
    if (url === '/api/coach') return Response.json({
      speech_text: unsafe, caption_text: unsafe, language_code: code, action: 'stop',
    })
    return send(url, init)
  })
  const reply = vi.fn()
  const command = vi.fn()
  await respondToSpeech(h.player, h.guide.listen()!, new Blob(['question']), {
    view: () => ({ language: code, live: { ...h.view(), onDetectedLanguage: vi.fn() } }),
    context: h.context, history: [], heard: vi.fn(), reply, command, started: vi.fn(), ended: vi.fn(),
  })
  expect(command).not.toHaveBeenCalled()
  expect(reply).toHaveBeenCalledWith({
    speech_text: expected, caption_text: expected, language_code: code, action: 'none',
  }, 'What about my hands?')
  const spoken = h.fetcher.mock.calls.filter(([url]) => url === '/api/tts').map(([, init]) => JSON.parse(String(init.body)).text)
  expect(spoken).toEqual([expected])
  expect(h.heard).toEqual([expected])
  h.guide.close()
})
