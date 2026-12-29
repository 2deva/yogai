import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { createRoutine, RoutinePreview, previewSteps } from '../src/CustomRoutine'
import plan, { config } from '../api/plan'
import { languages, poses, type Language } from '../src/catalog'
import { formatMinutes } from '../src/duration'
import { practicePlan } from '../src/engine/comfort'
import { legacyTags } from '../src/engine/noteTypes'
import { fallbackRoutine, offlineRoutine, requestedMinutes, routineLanguage, type RoutinePlan } from '../src/engine/routinePlan'
import { initial } from '../src/engine/sessionMachine'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const prompt = 'A gentle stretch'
const routine = {
  title: 'Slow start', goal: 'Move at your pace.', rationale: 'Short holds keep this gentle.',
  poses: ['mountain', 'raised-arms', 'standing-side-bend'],
}
const request = (body: unknown) => new Request('https://localhost/api/plan', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
})
async function create(body: object = { prompt }): Promise<RoutinePlan> {
  const response = await plan(request(body))
  expect(response.status).toBe(200)
  return response.json()
}

function service(proposal: unknown = routine, scores: Record<string, unknown> | Error = {}) {
  vi.stubEnv('SARVAM_API_KEY', 'test-key')
  const network = vi.fn(async (url: string, _options: RequestInit) => {
    if (url.endsWith('/v2/systemone')) {
      if (scores instanceof Error) throw scores
      const answers = Object.fromEntries(Object.entries(scores).map(([id, noul]) => [id, { type: 'noul', noul }]))
      return Response.json({ answers })
    }
    if (proposal instanceof Error) throw proposal
    if (proposal instanceof Response) return proposal
    const content = typeof proposal === 'string' ? proposal : JSON.stringify(proposal)
    return Response.json({ choices: [{ message: { content } }] })
  })
  vi.stubGlobal('fetch', network)
  return network.mock.calls
}

it('checks comfort before sharing only the request and validated preferences with the planner', async () => {
  const calls = service(routine, {
    'knee-gentle': 0.7, 'back-gentle': 0.699, 'shoulder-gentle': 0.02, 'balance-support': 0.1,
  })
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  const result = await create({ prompt, guardrails: ['knee-gentle', 'knee-gentle', 'unknown', 1, '__proto__'], notes: 'private' })
  expect(config.runtime).toBe('edge')
  expect(calls.map(call => call[0])).toEqual([
    'https://api.sarvam.ai/v2/systemone', 'https://api.sarvam.ai/v2/chat/completions',
  ])
  expect(timeout.mock.calls).toEqual([[4000], [12000]])
  for (const [i, [, options]] of calls.entries()) {
    expect(options.method).toBe('POST')
    expect(options.signal).toBe(timeout.mock.results[i].value)
    expect(options.headers).toMatchObject({ 'api-subscription-key': 'test-key' })
    expect(options.body).not.toContain('private')
  }
  const prism = JSON.parse(String(calls[0][1].body))
  expect(prism).toMatchObject({ model: 'sarvam-prism', state: prompt })
  expect(Object.keys(prism.questions).sort()).toEqual(Object.keys(legacyTags).sort())
  const body = JSON.parse(String(calls[1][1].body))
  expect(body).toMatchObject({ model: 'gemma4', temperature: 0.2, max_tokens: 500, response_format: { type: 'json_object' } })
  expect(JSON.parse(body.messages[1].content)).toEqual({ prompt, guardrails: ['knee-gentle'] })
  expect(body.messages[0].content).not.toMatch(/chair|warrior|tree|goddess/)
  expect(body.messages[0].content).toContain('five-pointed-star')
  expect(result).toEqual({
    title: routine.title, goal: routine.goal, rationale: routine.rationale, poseIndices: [0, 1, 5],
    poseSlugs: routine.poses, estimatedSeconds: 80, language_code: 'en-IN', guardrails: ['knee-gentle'], fallback: false,
  })
  expect(formatMinutes(result.estimatedSeconds)).toBe('1 min')
})

it('keeps saved settings, merges detections at 0.7 and ignores model-supplied IDs and timing', async () => {
  const calls = service({
    ...routine, poseIndices: [6, 8], guardrails: [], estimatedSeconds: 1,
    poses: [...poses.map(pose => pose.slug), 'tree'],
  }, {
    'knee-gentle': 0.7, 'back-gentle': 0.75, 'shoulder-gentle': '1', 'balance-support': 0.9,
  })
  const guardrails = ['shoulder-gentle', 'knee-gentle', 'back-gentle', 'balance-support']
  const result = await create({ prompt, guardrails: ['shoulder-gentle'] })
  expect(result).toMatchObject({
    poseIndices: [10, 12], poseSlugs: ['seated-namaste', 'seated-cactus'], guardrails,
    estimatedSeconds: 60, fallback: false,
  })
  expect(JSON.parse(JSON.parse(String(calls[1][1].body)).messages[1].content).guardrails).toEqual(guardrails)
  expect(practicePlan(result.poseIndices, guardrails).ids).toEqual(result.poseIndices)
})

it.each([
  ['knee-gentle', ['tree', 'chair', 'warrior-i', 'warrior-ii', 'goddess']],
  ['back-gentle', ['standing-side-bend', 'seated-side-stretch', 'triangle']],
  ['shoulder-gentle', ['raised-arms', 'warrior-i', 'chair', 'standing-side-bend', 'seated-side-stretch']],
  ['balance-support', ['tree', 'triangle', 'mountain', 'raised-arms', 'five-pointed-star']],
] as const)('filters poses that conflict with %s even when generation ignores instructions', async (id, blocked) => {
  service({ ...routine, poses: [...blocked, 'seated-namaste', 'seated-cactus'] }, { [id]: 0.7 })
  expect(await create()).toMatchObject({
    guardrails: [id], poseSlugs: ['seated-namaste', 'seated-cactus'], fallback: false,
  })
})

it('permits all thirteen catalog poses, retaining the order and nonadjacent repeats', async () => {
  const calls = service({
    ...routine, title: '  Slow    start\n', poses: [
      'five-pointed-star', 4, 'chair', 'chair', 'fake', {}, null, 'chair', 'warrior-i',
      'mountain', 'chair', 'triangle', 'tree', 'goddess',
    ],
  })
  const result = await create()
  expect(result).toMatchObject({
    title: 'Slow start', fallback: false, poseIndices: [2, 8, 9, 0, 8],
    poseSlugs: ['five-pointed-star', 'chair', 'warrior-i', 'mountain', 'chair'],
  })
  expect(result.estimatedSeconds).toBe(practicePlan(result.poseIndices, []).estimatedSeconds)
  expect(formatMinutes(result.estimatedSeconds)).toBe('2 min')
  const system = JSON.parse(String(calls[1][1].body)).messages[0].content
  for (const pose of poses) expect(system).toContain(pose.slug)
})

it('permits the grounded, low-arm star variation with shoulder, knee and back limits', async () => {
  service({ ...routine, poses: ['raised-arms', 'five-pointed-star', 'mountain'] })
  const guardrails = ['shoulder-gentle', 'knee-gentle', 'back-gentle']
  const plan = await create({ prompt, guardrails })
  expect(plan.poseSlugs).toEqual(['five-pointed-star', 'mountain'])
  expect(initial(plan)).toMatchObject({ ids: [2, 0], comfort: { shoulders: true, knees: true, back: true } })
})

it.each([
  { bad: new DOMException('Out of time', 'TimeoutError') },
  { bad: new Response(null, { status: 429 }) },
  { bad: 'Some words before {"poses":[]}' },
  { bad: null },
  { bad: { ...routine, poses: ['mountain', 'triangle', 'mountain'] } },
  { bad: { ...routine, poses: 'mountain' } },
  { bad: { ...routine, title: '<a>Try this</a>' } },
  { bad: { ...routine, title: ' ' } },
  { bad: { ...routine, title: 'Sarvam Prism' } },
  { bad: { ...routine, goal: undefined } },
  { bad: { ...routine, goal: 'x'.repeat(181) } },
  { bad: { ...routine, rationale: true } },
  { bad: { ...routine, rationale: 'knee-gentle' } },
])('returns the same protected fallback for invalid or unavailable generation (%#)', async ({ bad }) => {
  service(bad, { 'back-gentle': 0.94 })
  const result = await create()
  expect(result).toEqual(fallbackRoutine(prompt, 'en-IN', ['back-gentle']))
  expect(result.poseIndices).toEqual([10, 12])
})

it('keeps planning after a scoring timeout, using explicit multilingual findings', async () => {
  const calls = service({ ...offlineRoutine('hi-IN', []), poses: routine.poses }, new DOMException('Out of time', 'TimeoutError'))
  const result = await create({ prompt: 'घुटने में दर्द है।', language_code: 'ta-IN' })
  expect(result).toMatchObject({ guardrails: ['knee-gentle'], language_code: 'hi-IN', fallback: false })
  expect(calls).toHaveLength(2)
})

const shoulderRequests = {
  'en-IN': 'Standing practice. My shoulder hurts.',
  'hi-IN': 'खड़े होकर अभ्यास। मेरे कंधे में दर्द है।',
  'te-IN': 'నిలబడి సాధన. నా భుజం నొప్పిగా ఉంది.',
  'ta-IN': 'நின்று பயிற்சி. என் தோளில் வலி உள்ளது.',
  'kn-IN': 'ನಿಂತು ಅಭ್ಯಾಸ. ನನ್ನ ಭುಜದಲ್ಲಿ ನೋವಿದೆ.',
  'ml-IN': 'നിന്നു പരിശീലിക്കാം. തോളിൽ വേദനയുണ്ട്.',
  'bn-IN': 'দাঁড়িয়ে অনুশীলন। আমার কাঁধে ব্যথা আছে।',
  'gu-IN': 'ઊભા રહીને અભ્યાસ. મારા ખભામાં દુખાવો છે.',
  'mr-IN': 'उभे राहून सराव. माझा खांदा दुखतो.',
  'pa-IN': 'ਖੜ੍ਹੇ ਹੋ ਕੇ ਅਭਿਆਸ। ਮੇਰੇ ਮੋਢੇ ਵਿੱਚ ਦਰਦ ਹੈ।',
  'od-IN': 'ଠିଆ ହୋଇ ଅଭ୍ୟାସ। ମୋ କାନ୍ଧରେ ଯନ୍ତ୍ରଣା ଅଛି।',
} satisfies Record<Exclude<Language, 'unknown'>, string>

it.each(Object.entries(shoulderRequests))('protects %s shoulder pain below, at and without the scoring threshold', async (language_code, prompt) => {
  const expected = {
    guardrails: ['shoulder-gentle'], fallback: true, language_code,
    poseSlugs: ['seated-namaste', 'seated-cactus'],
  }
  for (const score of [0.69, 0.70, undefined]) {
    const calls = service(new Error('Unavailable'), score === undefined
      ? new Error('Unavailable') : { 'shoulder-gentle': score })
    const result = await create({ prompt, language_code })
    expect(result).toMatchObject(expected)
    expect(initial(result).comfort.shoulders).toBe(true)
    const { messages } = JSON.parse(String(calls[1][1].body))
    expect(JSON.parse(messages[1].content).guardrails).toEqual(expected.guardrails)
    expect(messages[0].content).not.toContain('raised-arms')
  }
  const code = language_code as Exclude<Language, 'unknown'>
  expect(fallbackRoutine(prompt, code, [])).toMatchObject(expected)
  expect(offlineRoutine(code, [], prompt)).toMatchObject(expected)
})

it.each([
  ['My back hurts. I wear a back support.', ['back-gentle']],
  ['Back support for back pain.', ['back-gentle']],
  ['Standing practice with a back support for back pain.', ['back-gentle']],
  ['Standing practice without a chair.', []],
  ['I cannot stand without a chair.', ['balance-support']],
  ['I do not need support to stand.', []],
  ['Feedback on standing practice. My shoulder is sore.', ['shoulder-gentle']],
  ['I can\'t lift my hands above my head.', ['shoulder-gentle']],
  ['Standing practice. My shoulder hurts. I feel dizzy.', ['shoulder-gentle', 'balance-support']],
  ['నడుము నొప్పి. తల తిరుగుతుంది.', ['back-gentle', 'balance-support']],
  ['கைகளைத் தலைக்கு மேலே உயர்த்தாதீர்கள்.', ['shoulder-gentle']],
  ['মাথার ওপরে হাত তুলবেন না। হাঁটু বেশি ভাঁজ করবেন না।', ['knee-gentle', 'shoulder-gentle']],
  ['गुडघ्याला दुखापत आहे.', ['knee-gentle']],
  ['No deep knee flexion due to knee pain.', ['knee-gentle']],
  ['Shoulder injury. No knee pain.', ['shoulder-gentle']],
  ['Standing practice. No shoulder pain.', []],
] as const)('keeps only evidenced restrictions with near-zero scores in “%s”', async (prompt, guardrails) => {
  service(new Error('Unavailable'), Object.fromEntries(Object.keys(legacyTags).map(id => [id, 0.01])))
  expect((await create({ prompt })).guardrails).toEqual(guardrails)
})

it('merges saved, confidently classified and local restrictions before validating a generated routine', async () => {
  service({ ...routine, poses: ['tree', 'chair', 'raised-arms', 'triangle', 'mountain', 'five-pointed-star'] }, {
    'knee-gentle': 0, 'back-gentle': 0.95, 'shoulder-gentle': 0.69, 'balance-support': 0.01,
  })
  const result = await create({ prompt: 'Standing practice. My shoulder hurts.', guardrails: ['knee-gentle'] })
  expect(result).toMatchObject({
    fallback: false, poseSlugs: ['mountain', 'five-pointed-star'],
    guardrails: ['knee-gentle', 'back-gentle', 'shoulder-gentle'],
  })
  expect(initial(result).comfort).toMatchObject({ knees: true, shoulders: true, back: true, balance: false })
})

const codes = (Object.keys(languages) as Language[]).filter(code => code !== 'unknown')
it.each(codes)('produces native %s routine descriptions with or without generation', async code => {
  vi.stubEnv('SARVAM_API_KEY', '')
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  const body = { prompt: 'A short seated practice', language_code: code === 'od-IN' ? 'or-IN' : code }
  const local = await create(body)
  expect(network).not.toHaveBeenCalled()
  expect(local).toMatchObject({ language_code: code, fallback: true, poseIndices: [10, 12] })
  expect(offlineRoutine(code, [])).toEqual(local)
  if (code !== 'en-IN') expect(local.title + local.goal + local.rationale).not.toMatch(/[a-z]/i)
  const { title, goal, rationale } = local
  const calls = service({ ...routine, title, goal, rationale })
  const generated = await create(body)
  expect(generated).toMatchObject({ language_code: code, title, goal, rationale, fallback: false })
  const system = JSON.parse(String(calls[1][1].body)).messages[0].content
  expect(system).toContain('natural, everyday yoga wording')
  if (code === 'en-IN') {
    expect(system).toContain('Write all three descriptions in clear English.')
    expect(system).not.toMatch(/native script|en-IN|English \(India\)/)
  } else expect(system).toContain(`${code}) in native script`)
})

it.each([
  ['5 minutes', 5], ['5 min', 5], ['Just 4.5 mins.', 5], ['4.49-minute routine', 4], ['6MIN', 6],
  ['5 मिनट', 5], ['५ मिनट', 5], ['५.५ मिनिटे', 6], ['5 నిమిషాలు', 5], ['౭ నిమిషాల యోగా', 7],
  ['௯ நிமிடங்கள்', 9], ['೩ ನಿಮಿಷಗಳು', 3], ['൨ മിനിറ്റ്', 2], ['৮ মিনিট', 8], ['૪ મિનિટ', 4],
  ['੬ ਮਿੰਟ', 6], ['୫ ମିନିଟ୍', 5], ['० मिनट', 1], ['0.3 min', 1], ['२१ मिनट', 15],
  ['5 poses, 30 seconds each', undefined], ['2 mindfulness poses', undefined],
] as const)('parses and rounds the requested time in “%s”', (text, minutes) => {
  expect(requestedMinutes(text)).toBe(minutes)
})

it.each([
  ['సాధన', 'hi-IN', 'te-IN'], ['ஓய்வு', 'te-IN', 'ta-IN'], ['योग', 'en-IN', 'hi-IN'],
  ['যোগ', 'ta-IN', 'bn-IN'], ['ವಿರಾಮ', 'te-IN', 'kn-IN'], ['യോഗ', 'mr-IN', 'ml-IN'],
  ['યોગ', 'bn-IN', 'gu-IN'], ['ਯੋਗ', 'kn-IN', 'pa-IN'], ['ଯୋଗ', 'ml-IN', 'od-IN'],
  ['५ मिनट योग', 'mr-IN', 'mr-IN'], ['५ min seated', 'pa-IN', 'pa-IN'],
  ['मुझे थोड़ी देर योग करना है', 'te-IN', 'hi-IN'],
  ['A short mental break', 'mr-IN', 'mr-IN'], ['बसे తెలుగు', 'gu-IN', 'gu-IN'],
] as const)('resolves “%s” against the previous voice language %s', (text, previous, expected) => {
  expect(routineLanguage(text, previous)).toBe(expected)
})

it.each([
  ['seated-namaste', 'seated-cactus'],
  ['seated-namaste', 'seated-cactus', 'seated-side-stretch', 'seated-namaste'],
  ['standing-side-bend', 'triangle'],
  ['mountain', 'raised-arms', 'mountain'],
  ['mountain', 'warrior-i', 'tree', 'warrior-ii', 'mountain'],
])('fits %s and the rest of its sequence to 1–15 minutes with rounded holds', async (...slugs) => {
  service({ ...routine, poses: slugs })
  for (let minutes = 1; minutes <= 15; minutes++) {
    const plan = await create({ prompt: `A ${minutes} minute practice` })
    expect(plan.fallback).toBe(false)
    expect(plan.poseSlugs.every((slug, i) => slug !== plan.poseSlugs[i - 1])).toBe(true)
    expect([1, 2]).toContain(plan.rounds)
    const steps = previewSteps(plan)
    const first = plan.poseSlugs.slice(0, steps)
    expect(first.slice(0, slugs.length)).toEqual(slugs)
    expect(steps).toBeLessThanOrEqual(5)
    const added = first.slice(slugs.length)
    const seated = slugs.every(slug => slug.startsWith('seated-'))
    expect(new Set(added).size).toBe(added.length)
    expect(added.every(slug => !slugs.includes(slug) && slug.startsWith('seated-') === seated)).toBe(true)
    const second = first[0] === first.at(-1) ? first.slice(1) : first
    expect(plan.poseSlugs.slice(steps)).toEqual(plan.rounds === 2 ? second : [])
    const holds = plan.holdSeconds!
    if (plan.rounds === 2) expect(holds.slice(steps)).toEqual(holds.slice(steps - second.length, steps))
    expect(holds.every(hold => Number.isInteger(hold) && hold % 5 === 0 && hold >= 5 && hold <= 60)).toBe(true)
    expect(Math.max(...holds) - Math.min(...holds)).toBeLessThanOrEqual(10)
    const practice = initial(plan)
    expect(practice.ids).toEqual(plan.poseIndices)
    expect(practice.holdSeconds).toEqual(plan.holdSeconds)
    expect(practice.estimatedSeconds).toBe(plan.estimatedSeconds)
    expect(practice.releasePauseSeconds).toBe(0)
    if (plan.estimatedSeconds > minutes * 60) expect(holds.every(hold => hold === 5)).toBe(true)
    else if (plan.estimatedSeconds < minutes * 60) {
      expect(holds.every(hold => hold === 60)).toBe(true)
      expect(plan.rounds).toBe(2)
    }
  }
})

it('extends two seated poses to five minutes for generated, fallback and offline routines', async () => {
  const chosen = ['seated-namaste', 'seated-cactus']
  service({ ...routine, poses: chosen })
  const prompt = 'A quick 5 minute seated practice'
  const generated = await create({ prompt })
  expect(generated.fallback).toBe(false)
  const round = [...chosen, 'seated-side-stretch']
  const fallback = fallbackRoutine(prompt, 'en-IN', [])
  const offline = offlineRoutine('en-IN', ['balance-support'], prompt)
  for (const plan of [generated, fallback, offline]) {
    expect(plan.poseSlugs).toEqual([...round, ...round])
    expect(plan.holdSeconds).toEqual([35, 35, 40, 35, 35, 40])
    expect(plan.estimatedSeconds).toBe(300)
  }
})

it.each(['shoulder-gentle', 'back-gentle'])('keeps the actual four minutes when %s rules out the seated stretch', guardrail => {
  const plan = offlineRoutine('en-IN', [guardrail], '5 minutes')
  expect(plan.poseSlugs).toEqual(['seated-namaste', 'seated-cactus', 'seated-namaste', 'seated-cactus'])
  expect(plan.estimatedSeconds).toBe(240)
})

it('keeps standing poses and extends only as far as needed, counting both sides', async () => {
  const chosen = ['mountain', 'raised-arms']
  service({ ...routine, poses: chosen })
  const exact = await create({ prompt: '4 minutes standing' })
  expect(exact.poseSlugs).toEqual([...chosen, ...chosen])
  expect(exact.estimatedSeconds).toBe(240)
  const extended = await create({ prompt: '7 minutes standing' })
  expect(previewSteps(extended)).toBe(3)
  expect(extended.poseSlugs.every(slug => !slug.startsWith('seated-'))).toBe(true)
  expect(extended.estimatedSeconds).toBe(420)
})

it('prefers even holds when either a single-sided or a bilateral addition fits', async () => {
  service({ ...routine, poses: ['standing-side-bend', 'triangle'] })
  const plan = await create({ prompt: '9 minutes standing' })
  expect(plan.estimatedSeconds).toBe(540)
  expect(plan.holdSeconds).toEqual([45, 45, 45, 45, 45, 45])
})

it('accepts two full rounds of shoulder-friendly standing poses on the client', async () => {
  const prompt = '15 minutes standing'
  const guardrails = ['shoulder-gentle']
  service({ ...routine, poses: ['mountain', 'five-pointed-star'] })
  const plan = await create({ prompt, guardrails })
  expect(plan.fallback).toBe(false)
  expect(plan.poseIndices).toHaveLength(10)
  expect(plan.estimatedSeconds).toBe(900)
  const blocked = ['raised-arms', 'chair', 'warrior-i', 'standing-side-bend', 'seated-side-stretch']
  expect(plan.poseSlugs.every(slug => !slug.startsWith('seated-') && !blocked.includes(slug))).toBe(true)
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(plan)))
  expect(await createRoutine(prompt, 'en-IN', guardrails, new AbortController().signal)).toEqual(plan)
})

it('builds a calm 5-minute seated routine with two rounded rounds', async () => {
  service({ ...routine, poses: ['seated-namaste', 'seated-cactus', 'seated-side-stretch'] })
  const plan = await create({ prompt: '5 minute gentle seated desk stretch, mild right knee pain' })
  expect(plan.rounds).toBe(2)
  expect(plan.poseSlugs).toEqual([
    'seated-namaste', 'seated-cactus', 'seated-side-stretch',
    'seated-namaste', 'seated-cactus', 'seated-side-stretch',
  ])
  expect(plan.holdSeconds).toEqual([35, 35, 40, 35, 35, 40])
  expect(plan.estimatedSeconds).toBe(300)
  expect(plan.guardrails).toContain('knee-gentle')
  const html = renderToStaticMarkup(createElement(RoutinePreview, { start: vi.fn(), plan }))
  expect(html.match(/<li>/g)).toHaveLength(3)
  expect(html).toContain('2 rounds')
  expect(html).toContain('3 poses')
  expect(html).toContain('5 min')
  expect(html).not.toMatch(/\b(19|18) s/)
})

it('caps a long routine at two rounds of 60-second holds and reports its real length', () => {
  const plan = fallbackRoutine('15 minutes seated', 'en-IN', [])
  expect(plan.rounds).toBe(2)
  expect(plan.holdSeconds!.every(hold => hold === 60)).toBe(true)
  expect(plan.estimatedSeconds).toBe(480)
  const html = renderToStaticMarkup(createElement(RoutinePreview, { start: vi.fn(), plan }))
  expect(html).toContain('8 min')
  expect(html).toContain('2 rounds')
})

it('uses localized copy when generation ignores the requested language', async () => {
  service(routine)
  expect(await create({ prompt, language_code: 'te-IN' })).toEqual(fallbackRoutine(prompt, 'te-IN', []))
})

it('defaults to sitting, honors a standing request, and keeps protections when offline', async () => {
  vi.stubEnv('SARVAM_API_KEY', '')
  expect(await create()).toMatchObject({ fallback: true, poseIndices: [10, 12, 11] })
  expect(await create({ prompt: 'Standing stretch', language_code: 'unknown' })).toMatchObject({
    language_code: 'en-IN', poseIndices: [0, 1, 5],
  })
  expect((await create({ prompt: 'Please avoid standing' })).poseIndices).toEqual([10, 12, 11])
  expect(await create({ prompt: 'సాయంత్రం యోగా', language_code: 'te-IN' })).toMatchObject({
    language_code: 'te-IN', poseIndices: [10, 12, 11, 10], estimatedSeconds: 190,
  })
  expect(await create({ prompt: 'Standing stretch. My shoulder hurts. No knee pain.' })).toMatchObject({
    fallback: true, poseIndices: [10, 12], guardrails: ['shoulder-gentle'],
  })
  for (let bits = 1; bits < 16; bits++) {
    const guardrails = Object.keys(legacyTags).filter((_, i) => bits & (1 << i))
    const result = await create({ prompt: 'Standing practice', guardrails })
    expect(result.guardrails).toEqual(guardrails)
    expect(result.poseSlugs.every(slug => slug.startsWith('seated-'))).toBe(true)
    expect(result.poseIndices).toEqual(practicePlan(result.poseIndices, guardrails).ids)
    expect(offlineRoutine('unknown', guardrails)).toMatchObject({ guardrails, poseIndices: [10, 12], fallback: true })
  }
})

it('rejects malformed requests before calling either service', async () => {
  const calls = service()
  for (const body of [null, {}, { prompt: [] }, { prompt: ' ' }, { prompt: 'a'.repeat(1001) }, { prompt, guardrails: {} }])
    expect((await plan(request(body))).status).toBe(400)
  expect((await plan(new Request('https://localhost/api/plan', { method: 'POST', body: '{' }))).status).toBe(400)
  expect((await plan(new Request('https://localhost/api/plan'))).status).toBe(405)
  expect(calls).toHaveLength(0)
})
