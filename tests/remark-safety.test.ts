import { afterEach, expect, it, vi } from 'vitest'
import coach from '../api/coach'
import { languages, type Language } from '../src/catalog'
import { guidedLines, inlineSideSwitch, poseName } from '../src/engine/guidedLines'
import { includesPoseName, remarkLine, remarkSpeech } from '../src/engine/remark'
import { feedbackLines } from '../src/engine/scripts/feedback'
import { cueText } from '../src/voice/cues'
import { studio } from './guideFixture'
import { practicing } from './sessionFixture'

type Code = Exclude<Language, 'unknown'>
const codes = (Object.keys(languages) as Language[]).filter(code => code !== 'unknown')
const opposite: Record<Code, string> = {
  'en-IN': 'Bend your back knee more.',
  'hi-IN': 'पीछे वाला घुटना और मोड़िए।',
  'te-IN': 'వెనుక మోకాలిని ఇంకా వంచండి.',
  'ta-IN': 'பின் முழங்காலை இன்னும் வளைக்கவும்.',
  'kn-IN': 'ಹಿಂದಿನ ಮೊಣಕಾಲನ್ನು ಇನ್ನಷ್ಟು ಬಾಗಿಸಿ.',
  'ml-IN': 'പിന്നിലെ കാൽമുട്ട് കൂടുതൽ വളയ്ക്കൂ.',
  'bn-IN': 'পেছনের হাঁটু আরও ভাঁজ করুন।',
  'gu-IN': 'પાછળનો ઘૂંટણ વધુ વાળો.',
  'mr-IN': 'मागचा गुडघा आणखी वाकवा.',
  'pa-IN': 'ਪਿਛਲਾ ਗੋਡਾ ਹੋਰ ਮੋੜੋ।',
  'od-IN': 'ପଛ ଆଣ୍ଠୁ ଆହୁରି ମୋଡ଼ନ୍ତୁ।',
}
const backLeg = 'Straighten your back leg'
const lean = 'Lean toward your left'
const guardrails = ['shoulder-gentle']
const modelResponse = (speech_text: string, language_code: Code) =>
  Response.json({ choices: [{ message: { content: JSON.stringify({ speech_text, language_code, action: 'none' }) } }] })

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

// Send the real guide's request through the endpoint, mock only model output,
// and let the playback clock run through the persistent correction slot.
async function persistentSession(code: Code, cue: string, response: string, suspend = false) {
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const stretch = cue === lean
  const state = practicing([stretch ? 11 : 3], false, stretch ? guardrails : [])
  if (stretch) state.side = 'LEFT'
  const h = studio(state, code)
  const send = h.fetcher.getMockImplementation()!
  const statuses: number[] = []
  h.fetcher.mockImplementation(async (url, init) => {
    if (url === '/api/coach') {
      const result = await coach(new Request('https://localhost/api/coach', init))
      statuses.push(result.status)
      return result
    }
    if (url.endsWith('/chat/completions')) return modelResponse(response, code)
    return send(url, init)
  })
  h.options.issue = cue
  h.options.rules = [{ ids: stretch ? [11, 12, 23, 24] : [23, 25, 27], cue, ok: false }]
  let resume!: () => void
  for (let t = 0; t <= 6000; t += 200) {
    if (suspend && t === 6000) Object.assign(h.context, {
      state: 'suspended', resume: () => new Promise<void>(resolve => { resume = resolve }),
    })
    vi.advanceTimersByTime(200)
    h.store.setState({ last: performance.now(), practice: { RIGHT: 0, LEFT: 0, [state.side]: 5000 + t } })
    await h.step()
    if (t === 1000) h.end()
  }
  expect(h.fetcher.mock.calls.filter(([url]) => url.endsWith('/chat/completions'))).toHaveLength(1)
  return { h, statuses, resume }
}

async function persistent(code: Code, cue: string, response: string) {
  const { h, statuses } = await persistentSession(code, cue, response)
  const synthesis = h.fetcher.mock.calls.filter(([url]) => url === '/api/tts').map(([, init]) => JSON.parse(String(init.body)).text)
  const result = { statuses, synthesis, heard: h.heard, spokenCue: h.spokenCue }
  h.guide.close()
  return result
}

it.each(codes)('blocks opposite %s movement before synthesis and falls back in the original slot', async code => {
  const text = opposite[code]
  expect(remarkSpeech(text, code)).toBeUndefined()
  const result = await persistent(code, backLeg, text)
  expect(result.statuses).toEqual([502])
  expect(result.synthesis).not.toContain(text)
  expect(result.heard).toHaveLength(2)
  expect(result.heard[1]).toBe(feedbackLines(code).easier)
  const lead = feedbackLines(code).encouragement.effort
  const options = { remark: { moment: 'persistent_issue', cue: backLeg }, session: { pose: 'Warrior II' } } as const
  // The playback client also rejects a corrupted endpoint response after a valid lead.
  expect(remarkSpeech(lead + ' ' + text, code, options)).toBeUndefined()
  expect(remarkSpeech(lead + ' ' + cueText('straighten_leg', code), code, options)).toBeTruthy()
})

it.each(codes)('keeps hands on thighs and the correct %s lean after a shoulder-height or overhead injection', async code => {
  const bad = code === 'bn-IN' ? 'হাত কাঁধের উচ্চতায় রাখুন।' : cueText('shoulder_height', code)!
  const overhead = code === 'en-IN' ? 'Raise both arms above your head and lean right.' : guidedLines('raised-arms', code).setup
  const expected = guidedLines('seated-side-stretch', code, guardrails, 'LEFT').setup.slice(inlineSideSwitch(code, 'left').length)
  for (const injected of [bad, overhead]) {
    const result = await persistent(code, lean, injected)
    expect(result.statuses).toEqual([502])
    expect(result.synthesis).not.toContain(injected)
    expect(result.heard[1]).toBe(expected)
    expect(result.spokenCue).toBe(lean)
  }
  const lead = feedbackLines(code).encouragement.support
  const result = await persistent(code, lean, lead)
  expect(result.statuses).toEqual([200])
  expect(result.heard[1]).toBe(lead + ' ' + expected)
  expect(result.spokenCue).toBe(lean)
})

it.each(['recovery', 'cue change', 'change during resume'] as const)(
  'revokes a scripted hands-on-thighs correction on %s without another generation', async change => {
    const pending = change === 'change during resume'
    const { h, statuses, resume } = await persistentSession('bn-IN', lean, 'হাত কাঁধের উচ্চতায় রাখুন।', pending)
    expect(statuses).toEqual([502])
    expect(h.player.playing).toBe(!pending)
    if (pending) expect(h.player.automaticPending).toBe(true)
    else expect(h.spokenCue).toBe(lean)
    h.options.issue = change === 'recovery' ? null : 'Relax your lower shoulder'
    h.options.rules = [{ ids: [11, 12], cue: h.options.issue ?? lean, ok: !h.options.issue }]
    h.store.setState({ last: performance.now() })
    expect(h.player.playing).toBe(false)
    expect(h.player.automaticPending).toBe(false)
    if (pending) {
      Object.assign(h.context, { state: 'running' })
      resume()
    }
    await vi.advanceTimersByTimeAsync(0)
    expect(h.heard).toHaveLength(pending ? 1 : 2)
    expect(h.fetcher.mock.calls.filter(([url]) => url === '/api/coach')).toHaveLength(1)
    h.guide.close()
  },
)

it.each(codes)('requires the exact %s Warrior ordinal from the upcoming plan in both directions', code => {
  const copy = feedbackLines(code)
  const lead = copy.encouragement.focus
  for (const first of [true, false]) {
    const expected = poseName(first ? 'warrior-i' : 'warrior-ii', code)
    const wrong = poseName(first ? 'warrior-ii' : 'warrior-i', code)
    const nextPose = first ? 'Warrior I' : 'Warrior II'
    const session = { pose: 'Mountain', nextPose }
    const remark = { moment: 'transition_preview', nextPose } as const
    const good = lead + ' ' + copy.upcoming(expected)
    const swapped = lead + ' ' + copy.upcoming(wrong)
    expect(includesPoseName(good, expected, code)).toBe(true)
    expect(includesPoseName(swapped, expected, code)).toBe(false)
    expect(remarkLine(lead, code, remark, session)).toBe(good)
    expect(remarkLine(swapped, code, remark, session)).toBeUndefined()
    expect(remarkSpeech(swapped, code, { requiredPose: expected })).toBeUndefined()
    expect(remarkSpeech(swapped, code, { remark, session })).toBeUndefined()
    expect(remarkSpeech(good, code, { remark, session })).toBe(good)
    expect(remarkSpeech(good + ' ' + opposite[code], code, { remark, session })).toBeUndefined()
    expect(remarkLine(lead, code, { ...remark, nextPose: first ? 'Warrior II' : 'Warrior I' }, session)).toBeUndefined()
  }
})

it.each(codes)('uses %s app state for the correct raised arm, hands on hips and guarded movements', code => {
  const lead = feedbackLines(code).encouragement.support
  const line = (cue: string, pose: string, tags: string[] = []) => remarkLine(lead, code,
    { moment: 'persistent_issue', cue }, { pose, guardrails: tags, side: 'left' })
  expect(line('Reach higher', 'Seated Side Stretch')).toBe(lead + ' ' + cueText('lift_right_arm', code))
  expect(line('Reach higher', 'Seated Side Stretch', guardrails)).toBeUndefined()
  expect(line('Lean toward your right', 'Seated Side Stretch', guardrails)).toBeUndefined()
  expect(line('Rest your hands on your hips', 'Warrior I', guardrails)).toBe(lead + ' ' + cueText('hands_on_hips', code))
  expect(line('Lift your left foot', 'Tree')).toBe(lead + ' ' + cueText('lift_left_foot', code))
  expect(line('Lift your right foot', 'Tree')).toBeUndefined()
  expect(line('Bend your right knee a little more', 'Tree')).toBeUndefined()
  expect(line('Lift your left foot', 'Tree', ['balance-support'])).toBeUndefined()
  expect(line('Rest your hands on your hips', 'Seated Side Stretch', guardrails)).toBeUndefined()
  expect(line('Bring your palms together at your chest', 'Seated Side Stretch', guardrails)).toBeUndefined()
  expect(line('Bend your front knee a little more', 'Warrior I', ['knee-gentle'])).toBeUndefined()
  expect(line('Lean forward slightly from your hips', 'Chair', ['back-gentle'])).toBeUndefined()
})

it('describes balance support on its own in the prompt', async () => {
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
    modelResponse(feedbackLines('en-IN').encouragement.focus, 'en-IN'))
  vi.stubGlobal('fetch', fetcher)
  const res = await coach(new Request('https://localhost/api/coach', {
    method: 'POST',
    body: JSON.stringify({
      mode: 'remark', language_code: 'en-IN',
      session: { pose: 'Mountain', guardrails: ['balance-support'], nextPose: 'Chair' },
      remark: { moment: 'transition_preview', nextPose: 'Chair' },
    }),
  }))
  expect(res.status).toBe(200)
  const prompt = JSON.parse(String(fetcher.mock.calls[0][1].body)).messages[0].content
  expect(prompt).toContain('balance-support')
  expect(prompt).toMatch(/grounded.*wall or chair/)
  expect(prompt).not.toContain('No comfort limits')
})
