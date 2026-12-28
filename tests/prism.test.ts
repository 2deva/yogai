import { afterEach, expect, it, vi } from 'vitest'
import coach from '../api/coach'
import vision from '../api/vision'
import { comfortScores } from '../server/comfortScores'
import { hasBalanceEvidence } from '../server/noteEvidence'
import { control } from '../src/engine/conductor'
import { beat } from '../src/engine/coaching'
import { guideCaption } from '../src/voice/sessionGuide'
import { legacyTags } from '../src/engine/noteTypes'
import { advance, initial, targetMs, updatePlan } from '../src/engine/sessionMachine'
import { feedbackLines } from '../src/engine/scripts/feedback'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const chatPath = 'https://api.sarvam.ai/v2/chat/completions'
const decisionPath = 'https://api.sarvam.ai/v2/systemone'
const reply = { speech_text: 'Take your time.', caption_text: 'Take your time.', action: 'stop' }
const request = (body: object) => new Request('https://localhost/', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})

function services(answers: object | Error, chat: object = reply) {
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const fetcher = vi.fn(async (url: string, _init: RequestInit) => {
    if (url === decisionPath) {
      if (answers instanceof Error) throw answers
      return Response.json({ answers })
    }
    if (url === chatPath) return Response.json({ choices: [{ message: { content: JSON.stringify(chat) } }] })
    throw Error('Unexpected URL: ' + url)
  })
  vi.stubGlobal('fetch', fetcher)
  return fetcher.mock.calls
}

const withBalance = ['back-gentle', 'balance-support']
const proposal = { is_medical_note: true, outcome: 'restrictions', guardrails: withBalance, summary: 'Keep your back comfortable.' }

it('scores only the four comfort questions in one typed request and ignores malformed probabilities', async () => {
  const calls = services({
    'knee-gentle': { type: 'noul', noul: 0 },
    'back-gentle': { type: 'noul', noul: 1 },
    'balance-support': { type: 'noul', noul: '0.1' },
    'shoulder-gentle': { type: 'choice', noul: 0.98 },
    invented: { type: 'noul', noul: 0.99 },
  })
  const signal = AbortSignal.timeout(5000)
  const text = 'My back hurts.'
  expect(await comfortScores(text, signal)).toEqual({ 'knee-gentle': 0, 'back-gentle': 1 })
  expect(calls).toHaveLength(1)
  const [url, init] = calls[0]
  expect(url).toBe(decisionPath)
  expect(init.method).toBe('POST')
  expect(init.headers).toMatchObject({ 'api-subscription-key': 'test-only' })
  expect(init.signal).toBe(signal)
  const body = JSON.parse(String(init.body))
  expect(body).toEqual({ model: 'sarvam-prism', state: text, questions: expect.any(Object) })
  expect(Object.keys(body.questions).sort()).toEqual(Object.keys(legacyTags).sort())
  for (const question of Object.values(body.questions))
    expect(question).toEqual({ type: 'noul', instructions: expect.any(String) })
})

it.each([
  ['hi-IN', 'कमर में दर्द है। आगे झुकना मना है।', 'आगे झुकने से बचें।'],
  ['ur-IN', 'کمر میں درد ہے۔ آگے نہ جھکیں۔', 'آگے جھکنے سے گریز کریں۔'],
  ['en-IN', 'My lower back hurts. I wear a back support.', 'Keep your back comfortable.'],
])('removes a weak, unsupported balance restriction from a %s spoken back note', async (language_code, text, summary) => {
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  const calls = services({ 'balance-support': { type: 'noul', noul: 0.349 } }, { ...proposal, summary })
  const body = await (await vision(request({ text, language_code }))).json()
  expect(body).toMatchObject({
    outcome: 'restrictions', guardrails: ['back-gentle'], tags: ['gentle_back'], summary,
  })
  expect(calls.map(([url]) => url)).toEqual([chatPath, decisionPath])
  expect(JSON.parse(String(calls[1][1].body)).state).toBe(text)
  expect(timeout).toHaveBeenCalledWith(5000)
})

it.each([
  'Back pain and poor balance.',
  'My back hurts. I have vertigo.',
  'Back pain. I need a chair to stand.',
  'My back hurts. I am at risk of falling.',
  'Back pain. I feel lightheaded.',
  'कमर में दर्द है। मुझे चक्कर आते हैं।',
  'کمر میں درد ہے۔ کھڑے ہونے کے لیے دیوار کا سہارا لیں۔',
  'నడుము నొప్పి. తల తిరుగుతుంది.',
])('keeps explicit balance evidence despite a low probability in %s', async text => {
  services({ 'balance-support': { type: 'noul', noul: 0 } }, { ...proposal, summary: text })
  const body = await (await vision(request({ text }))).json()
  expect(body).toMatchObject({ guardrails: withBalance, tags: ['gentle_back', 'no_balance_holds'] })
})

it.each([
  'Hold a wall to stand.', 'दीवार का सहारा लीजिए।', 'గోడను పట్టుకోండి.', 'சுவரைப் பிடித்துக்கொள்ளுங்கள்.',
  'ಗೋಡೆಯ ಆಸರೆ ಪಡೆಯಿರಿ.', 'കസേരയിൽ പിടിക്കാം.', 'চেয়ার ধরে থাকুন।', 'દીવાલનો ટેકો લો.',
  'खुर्चीचा आधार घ्या.', 'ਕੰਧ ਦਾ ਸਹਾਰਾ ਲਓ।', 'କାନ୍ଥକୁ ଧରନ୍ତୁ।',
])('recognizes standing support in “%s”', text => {
  expect(hasBalanceEvidence(text)).toBe(true)
})

it.each([0.35, 1, -1, null, undefined, '0.2'])('does not remove balance support for score %j', async noul => {
  services({ 'balance-support': { type: 'noul', noul } }, proposal)
  const body = await (await vision(request({ text: 'My back hurts.' }))).json()
  expect(body.guardrails).toEqual(withBalance)
})

it('keeps a sole protection and never adds another based on probability alone', async () => {
  services({
    'balance-support': { type: 'noul', noul: 0.1 }, 'knee-gentle': { type: 'noul', noul: 0.99 },
  }, { ...proposal, guardrails: ['balance-support'], summary: 'Use support if needed.' })
  const body = await (await vision(request({ text: 'Physio note' }))).json()
  expect(body.guardrails).toEqual(['balance-support'])
})

it('replaces an inconsistent summary after removing a spurious balance restriction', async () => {
  services({ 'balance-support': { type: 'noul', noul: 0.05 } },
    { ...proposal, summary: 'For balance, use a chair.' })
  const body = await (await vision(request({ text: 'My back hurts.' }))).json()
  expect(body.guardrails).toEqual(['back-gentle'])
  expect(body.summary).not.toMatch(/balance|chair/i)
})

it.each([
  ['en-IN', 'Knee pain.', 'Avoid overhead lifting.'],
  ['te-IN', 'మోకాలి నొప్పి ఉంది.', 'చేతులు తలపైకి ఎత్తకండి.'],
  ['bn-IN', 'হাঁটুতে ব্যথা আছে।', 'মাথার উপরে হাত তুলবেন না।'],
  ['ur-IN', 'گھٹنے میں درد ہے۔', 'سر سے اوپر ہاتھ نہ اٹھائیں۔'],
])('removes only unsupported balance advice from a partially extracted %s spoken note', async (language_code, summary, limit) => {
  services({
    'balance-support': { type: 'noul', noul: 0.01 }, 'shoulder-gentle': { type: 'noul', noul: 0 },
  }, { ...proposal, language_code, guardrails: ['knee-gentle', 'balance-support'], summary })
  const result = await (await vision(request({ language_code, text: summary + ' ' + limit }))).json()
  expect(result).toMatchObject({
    outcome: 'restrictions', guardrails: ['knee-gentle', 'shoulder-gentle'],
    tags: ['gentle_knees', 'gentle_shoulders'],
  })
  expect(result.summary).not.toBe(summary)
})

it('keeps the validated note when calibration times out', async () => {
  services(new DOMException('Timed out', 'TimeoutError'), proposal)
  const body = await (await vision(request({ text: 'My back hurts.' }))).json()
  expect(body.guardrails).toEqual(withBalance)
})

it.each([[null, 400], [42, 400], ['   ', 400], ['a'.repeat(24001), 413]])(
  'rejects invalid note input before analysis (case %#)', async (text, status) => {
    const calls = services({})
    expect((await vision(request({ text }))).status).toBe(status)
    expect(calls).toHaveLength(0)
  },
)

function decision(choice: string, score: unknown) {
  return { intent: { type: 'choice', choice, probabilities: { [choice]: score }, confidence: 1 } }
}

it.each([
  ['konchem sepu break ivvu', 'pause'],
  ['chalo ab se aage karein', 'resume'],
  ['agale pose pe jao ji', 'next'],
  ['ee pose vadilesi vellandi', 'skip'],
  ['pichhle aasan pe laut chalo', 'previous'],
  ['కొంచెం సులువుగా చెప్పు', 'easier'],
  ['इसे फिर से कराइए', 'repeat'],
  ['poori practice yahin khatam kar do', 'stop'],
])('accepts a high probability control for “%s” independently of generated prose', async (text, action) => {
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  const calls = services(decision(action, action === 'stop' ? 0.85 : 0.78), { ...reply, action: 'none' })
  const body = await (await coach(request({ text, session: { pose: 'Mountain' } }))).json()
  expect(body).toMatchObject({ action, commandConfirmed: true })
  const [url, init] = calls[1]
  expect(url).toBe(decisionPath)
  expect(timeout).toHaveBeenCalledWith(2500)
  expect(calls[0][1].signal?.aborted).toBe(true)
  const { state, questions } = JSON.parse(String(init.body))
  expect(state).toBe(text)
  expect(questions.intent.type).toBe('choice')
  expect(Object.keys(questions.intent.criteria)).toEqual([
    'pause', 'resume', 'next', 'skip', 'previous', 'stop', 'easier', 'repeat', 'none',
  ])
})

it.each([
  ['next', 0.779], ['stop', 0.849], ['stop', '0.96'], ['none', 1], ['resume', -1],
  ['previous', undefined], ['skip', 1.1], ['flip', 1], ['constructor', 1],
])('ignores low-confidence or invalid decisions (case %#)', async (choice, score) => {
  services(decision(String(choice), score))
  const body = await (await coach(request({ text: 'I like this pose' }))).json()
  expect(body).toMatchObject({ ...reply, action: 'none' })
  expect(body).not.toHaveProperty('commandConfirmed')
})

it('keeps a question conversational even if both services suggest ending practice', async () => {
  services(decision('stop', 0.99))
  const body = await (await coach(request({ text: 'Should I stop if I feel tired?' }))).json()
  expect(body).toMatchObject({ ...reply, action: 'none' })
})

it.each(['pause', 'ఆపండి', 'do not stop', 'skip vaddu', 'रुको मत'])(
  'skips classification for local and negated speech “%s”', async text => {
    const calls = services(decision('stop', 0.99))
    const body = await (await coach(request({ text }))).json()
    expect(body.action).toBe('none')
    expect(calls.map(([url]) => url)).toEqual([chatPath])
  },
)

it('keeps speech but takes no action on classifier failure', async () => {
  services(new DOMException('Timed out', 'TimeoutError'))
  const body = await (await coach(request({ text: 'Can we work on this' }))).json()
  expect(body).toMatchObject({ ...reply, action: 'none' })
})

it('never sends a passive posture remark to the intent classifier', async () => {
  const speech_text = feedbackLines('en-IN').encouragement.effort
  const calls = services(decision('stop', 1), { speech_text })
  const response = await coach(request({
    mode: 'remark', text: 'Change my pose', language_code: 'en-IN',
    session: { pose: 'Warrior II', side: 'right', framing: 'full', alignmentScore: 100 },
    remark: { moment: 'improvement', cue: 'Reach out at shoulder height' },
  }))
  expect(await response.json()).toMatchObject({ action: 'none' })
  expect(calls.map(([url]) => url)).toEqual([chatPath])
})

it('returns to a freshly protected previous pose without double-counting a completion', () => {
  const first = initial([1, 0])
  expect(control(first, 'previous', 0)).toBe(first)
  const limited = updatePlan(advance(first, true), ['shoulder-gentle'])
  expect(limited.ids).toEqual([1, 0])
  const back = control(limited, 'previous', 1)
  expect(back).toMatchObject({ index: 0, ids: [2, 0], completed: 1, practice: { RIGHT: 0, LEFT: 0 } })
  const next = advance(back, true)
  expect(next.completed).toBe(1)
  expect(advance(next, true).completed).toBe(2)
})

it('keeps the spoken completion count accurate when returning to a finished last pose', () => {
  const first = initial([0, 1])
  const final = advance(first, true)
  final.practice.RIGHT = targetMs(final)
  const previous = control(final, 'previous', 1)
  const replay = advance(previous, true)
  replay.lifecycle.phase = 'transition'
  const line = guideCaption(replay, {
    language: 'en-IN', guardrails: [],
    beat: beat(replay, { cue: null, score: 100, steadyCue: null, cueKey: null }),
  })
  expect(line.text).toContain('You completed 2 poses.')
  expect(advance(replay, true).completed).toBe(2)
})
