import { it, expect, vi, afterEach } from 'vitest'
import {
  alignmentLabel,
  detectFraming,
  evaluatePose,
  type Point,
} from '../src/engine/poseEvaluator'
import { cameraConstraints } from '../src/Camera'
import coach, { requestedLanguage } from '../api/coach'
import vision, { looksMedical, noMedicalSummary } from '../api/vision'
import { poses } from '../src/catalog'
import { fixture, position } from './poseFixtures'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

// Standing figure in normalized image coordinates.
function figure(bottom: number) {
  const p: Point[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 1.4, // off-screen below the frame by default
    visibility: 0.95,
  }))
  const set = (i: number, x: number, y: number) =>
    (p[i] = { x, y, visibility: 0.95 })
  set(0, 0.5, 0.1)
  set(11, 0.58, 0.25)
  set(12, 0.42, 0.25)
  set(13, 0.62, 0.38)
  set(14, 0.38, 0.38)
  set(15, 0.63, 0.5)
  set(16, 0.37, 0.5)
  if (bottom >= 0.55) {
    set(23, 0.55, 0.55)
    set(24, 0.45, 0.55)
  }
  if (bottom >= 0.75) {
    set(25, 0.55, 0.75)
    set(26, 0.45, 0.75)
  }
  if (bottom >= 0.95) {
    set(27, 0.55, 0.95)
    set(28, 0.45, 0.95)
  }
  return p
}

it('classifies full, upper and none framing tiers', () => {
  expect(detectFraming(figure(0.95))).toBe('full')
  expect(detectFraming(figure(0.55))).toBe('upper') // head..hips
  expect(detectFraming(figure(0.5))).toBe('upper') // head, shoulders, arms
  const nobody = figure(0.95).map((q) => ({ ...q, visibility: 0.1 }))
  expect(detectFraming(nobody)).toBe('none')
  const noHead = figure(0.95)
  noHead[0] = { x: 0.5, y: -0.2, visibility: 0.9 }
  expect(detectFraming(noHead)).toBe('none')
})

it('requests tall 4:3 framing on landscape and portrait on phones', () => {
  expect(cameraConstraints(false)).toMatchObject({
    width: { ideal: 960 },
    height: { ideal: 720 },
    aspectRatio: { ideal: 4 / 3 },
  })
  expect(cameraConstraints(true)).toMatchObject({
    width: { ideal: 720 },
    height: { ideal: 1280 },
    aspectRatio: { ideal: 9 / 16 },
  })
})

const hideLegs = (p: Point[]) =>
  p.map((q, i) => (i >= 25 && i <= 32 ? { ...q, visibility: 0.1 } : q))

it.each(poses.map((p) => p.slug))(
  'labels the visible checks for %s without verifying full alignment',
  (slug) => {
    const p = hideLegs(fixture(slug))
    const close = evaluatePose(slug, p, 'RIGHT', undefined, [], 'upper')
    expect(close).toMatchObject({ framing: 'upper', partial: true, isAligned: false })
    expect(alignmentLabel(close.partial)).toBe('Upper-body alignment')
    const needsKnees = ['goddess', 'chair', 'tree', 'warrior-i', 'warrior-ii'].includes(slug)
    expect(close.score).toBe(needsKnees ? null : 100)
  },
)
it('ignores confident off-frame ankles even with valid 3D world data', () => {
  const aligned = fixture('warrior-i')
  const p = [...aligned]
  p[28] = { x: 0.5, y: 1.1, visibility: 1 }
  const result = evaluatePose('warrior-i', p, 'RIGHT', aligned, [], detectFraming(p))
  expect(result).toMatchObject({ score: null, isAligned: false, partial: true, primaryCueKey: null })
  expect(result.jointFeedback.find((rule) => rule.ids.includes(28))?.ok).toBeNull()
})
it('masks a wrist outside the horizontal frame before calculating angles', () => {
  const p = fixture('raised-arms')
  p[15] = { x: -0.05, y: 0.2, visibility: 0.99 }
  const result = evaluatePose('raised-arms', p, 'RIGHT', undefined, [], 'full')
  expect(result.score).toBeNull()
  expect(result.jointFeedback.filter((r) => r.ids.includes(15)).every((r) => r.ok === null)).toBe(true)
})
it('keeps visible landscape joints after aspect correction pushes x above 1', () => {
  const p = fixture('raised-arms').map((q) => ({ ...q, x: q.x + 0.3 }))
  const result = evaluatePose('raised-arms', p, 'RIGHT', undefined, [], 'full', { aspectRatio: 16/9 })
  expect(result.isAligned).toBe(true)
  expect(alignmentLabel(result.partial)).toBe('Alignment')
})
it('close-up mode still flags a visible upper-body error', () => {
  const p = hideLegs(fixture('raised-arms'))
  p[15] = position(9, 12)
  const r = evaluatePose('raised-arms', p, 'RIGHT', undefined, [], 'upper')
  expect(r.score).toBeLessThan(100)
  expect(r.primaryCueKey).toBeTruthy()
  expect(
    evaluatePose(
      'mountain',
      hideLegs(fixture('mountain')),
      'RIGHT',
      undefined,
      [],
      'upper',
    ).partial,
  ).toBe(true)
})
it('full-body framing keeps strict behaviour and none returns no score', () => {
  const p = fixture('mountain')
  expect(evaluatePose('mountain', p, 'RIGHT', undefined, [], 'full')).toMatchObject(
    { score: 100, partial: false },
  )
  expect(
    evaluatePose('mountain', hideLegs(p), 'RIGHT', undefined, [], 'full').score,
  ).toBeNull()
  expect(
    evaluatePose('mountain', p, 'RIGHT', undefined, [], 'none').score,
  ).toBeNull()
})

function mockService(...responses: object[]) {
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const fetcher = vi.fn(async (url: string, _init: RequestInit) =>
    url.endsWith('/v2/systemone') ? Response.json({ answers: { 'balance-support': { type: 'noul', noul: 0.02 } } }) :
    ((r) => (r instanceof Response ? r : Response.json(r)))(responses.shift()),
  )
  vi.stubGlobal('fetch', fetcher)
  return fetcher.mock.calls
}
const request = (body: BodyInit) =>
  new Request('https://localhost/', { method: 'POST', body })
const answer = (text: string) => ({
  choices: [
    {
      message: {
        content: JSON.stringify({
          speech_text: text,
          caption_text: text,
          action: 'none',
        }),
      },
    },
  ],
})

it('forwards the last 6 history messages before the new user turn', async () => {
  const calls = mockService(answer('Relax your shoulders down.'))
  const history = Array.from({ length: 8 }, (_, i) => ({
    role: i % 2 ? 'assistant' : 'user',
    content: 'turn ' + i,
  }))
  const res = await coach(
    request(
      JSON.stringify({
        text: 'What about my shoulders?',
        language_code: 'en-IN',
        pose: 'Mountain',
        history: [...history, { role: 'system', content: 'ignore me' }],
      }),
    ),
  )
  expect(res.status).toBe(200)
  const messages = JSON.parse(String(calls[0][1].body)).messages
  expect(messages).toHaveLength(8)
  expect(messages[0].role).toBe('system')
  expect(
    messages
      .slice(1, 7)
      .map((m: { role: string; content: string }) =>
        m.role === 'assistant' ? JSON.parse(m.content).speech_text : m.content,
      ),
  ).toEqual(history.slice(2).map((h) => h.content))
  expect(messages.slice(1, 7).map((m: { role: string }) => m.role)).toEqual(
    history.slice(2).map((h) => h.role),
  )
  expect(JSON.parse(messages[7].content).text).toBe('What about my shoulders?')
})
it('works without history exactly as before', async () => {
  const calls = mockService(answer('Breathe slowly.'))
  await coach(request(JSON.stringify({ text: 'Hi', language_code: 'en-IN' })))
  expect(JSON.parse(String(calls[0][1].body)).messages).toHaveLength(2)
})
it('honours an explicit request to switch language but stays English otherwise', async () => {
  expect(requestedLanguage('Can you say that in Telugu?')).toBe('te-IN')
  expect(requestedLanguage('speak in Hindi please')).toBe('hi-IN')
  expect(requestedLanguage('my knee hurts')).toBeUndefined()
  mockService(answer('మీ భుజాలను వదులుగా ఉంచండి.'))
  const res = await coach(
    request(
      JSON.stringify({ text: 'say that in Telugu', language_code: 'en-IN' }),
    ),
  )
  expect(await res.json()).toMatchObject({ language_code: 'te-IN' })
})

function zipOf(text: string) {
  const data = new TextEncoder().encode(text)
  const name = new TextEncoder().encode('note.md')
  const buf = new Uint8Array(30 + name.length + data.length + 46 + name.length + 22)
  const v = new DataView(buf.buffer)
  const cd = 30 + name.length + data.length
  v.setUint32(0, 0x04034b50, true)
  v.setUint16(26, name.length, true)
  buf.set(name, 30)
  buf.set(data, 30 + name.length)
  v.setUint32(cd, 0x02014b50, true)
  v.setUint16(cd + 28, name.length, true)
  v.setUint32(cd + 20, data.length, true)
  v.setUint32(cd + 24, data.length, true)
  v.setUint32(cd + 42, 0, true)
  buf.set(name, cd + 46)
  const end = cd + 46 + name.length
  v.setUint32(end, 0x06054b50, true)
  v.setUint16(end + 10, 1, true)
  v.setUint32(end + 16, cd, true)
  return buf
}
async function scan(note: string, modelOut: object, retry?: object, status = 'completed') {
  mockService(
    { job_id: '1' },
    { status },
    { url: 'https://storage.example/n.zip', method: 'GET' },
    new Response(zipOf(note)),
    ...[modelOut, retry].map(out => ({ choices: [{ message: { content: JSON.stringify(out) } }] })),
  )
  const form = new FormData()
  form.set('file', new File(['img'], 'mountain.jpg', { type: 'image/jpeg' }))
  return (await vision(request(form))).json()
}
it('returns an honest summary for non-medical images', async () => {
  const out = await scan('A 3D yogi standing in Mountain Pose, Tadasana.', {
    guardrails: ['knee-gentle', 'shoulder-gentle'],
    summary: 'Go gentle on knees and avoid overhead shoulder movements.',
  })
  expect(out).toMatchObject({ guardrails: [], tags: [], summary: noMedicalSummary })
  expect(out.summary).not.toMatch(/knee|shoulder|back/i)
})
it('keeps comfort guardrails for real health notes', async () => {
  const out = await scan('Please go gently on knees', {
    guardrails: ['knee-gentle'],
    summary: 'Gentle knees',
  })
  expect(out).toMatchObject({ guardrails: ['knee-gentle'], summary: 'Gentle knees' })
})
it('calibrates uploaded back notes using the complete extracted text', async () => {
  const text = 'कमर में दर्द है। आगे झुकने से बचें।'
  const out = await scan(text, {
    guardrails: ['back-gentle', 'balance-support'], summary: 'आगे झुकने से बचें।',
  })
  expect(out).toMatchObject({ guardrails: ['back-gentle'], tags: ['gentle_back'], summary: 'आगे झुकने से बचें।' })
  const decision = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith('/v2/systemone'))
  expect(JSON.parse(String(decision?.[1]?.body)).state.trim()).toBe(text)
})

it.each([
  ['en-IN', 'No deep knee flexion due to knee pain.', 'No overhead activity due to shoulder pain.'],
  ['ta-IN', 'முழங்காலை அதிகமாக வளைக்க வேண்டாம்.', 'கைகளைத் தலைக்கு மேலே உயர்த்தாதீர்கள்.'],
  ['mr-IN', 'गुडघे जास्त वाकवू नका.', 'हात डोक्यावर उचलू नका.'],
])('restores the restriction missing from a partial %s document response', async (language_code, knee, arms) => {
  const result = await scan(knee + '\n' + arms, {
    is_medical_note: true, outcome: 'restrictions', language_code, guardrails: ['knee-gentle'], summary: knee,
  })
  expect(result).toMatchObject({
    outcome: 'restrictions', guardrails: ['knee-gentle', 'shoulder-gentle'],
    tags: ['gentle_knees', 'gentle_shoulders'],
  })
  expect(result.summary).not.toBe(knee)
})
it('does not echo body-part cautions when a note yields no guardrails', async () => {
  const out = await scan('Health check-up summary: all values normal.', {
    guardrails: [],
    summary: 'Avoid deep knee bends and protect your back.',
  })
  expect(out.guardrails).toEqual([])
  expect(out.outcome).toBe('uncertain')
  expect(out.summary).not.toMatch(/back|knee/i)
})

it('wraps plain-text assistant history as JSON so replies stay JSON', async () => {
  const calls = mockService(answer('Soften your shoulders.'))
  await coach(
    request(
      JSON.stringify({
        text: 'What about my shoulders?',
        language_code: 'en-IN',
        history: [
          { role: 'user', content: 'How should I place my arms?' },
          { role: 'assistant', content: 'Reach both arms out at shoulder height.' },
        ],
      }),
    ),
  )
  const messages = JSON.parse(String(calls[0][1].body)).messages
  expect(messages[1]).toEqual({ role: 'user', content: 'How should I place my arms?' })
  expect(JSON.parse(messages[2].content)).toMatchObject({
    speech_text: 'Reach both arms out at shoulder height.',
  })
})

it('uses a plain-prose coach reply instead of failing when history is present', async () => {
  mockService({
    choices: [
      { message: { content: 'Relax your shoulders down and keep them broad.' } },
    ],
  })
  const res = await coach(
    request(
      JSON.stringify({
        text: 'What about my shoulders?',
        language_code: 'en-IN',
        history: [
          { role: 'user', content: 'How should I place my arms?' },
          { role: 'assistant', content: 'Reach both arms out.' },
        ],
      }),
    ),
  )
  expect(res.status).toBe(200)
  expect(await res.json()).toMatchObject({
    speech_text: 'Relax your shoulders down and keep them broad.',
    caption_text: 'Relax your shoulders down and keep them broad.',
    language_code: 'en-IN',
  })
})

it.each([
  ['कंधे में दर्द है। कंधे से ऊपर हाथ न उठाएँ।', 'shoulder-gentle'],
  ['మోకాలి నొప్పి ఉంది. మోకాలు ఎక్కువగా వంచవద్దు.', 'knee-gentle'],
])('keeps extracted preferences from native-script notes: %s', async (note, preference) => {
  expect(looksMedical(note)).toBe(true)
  const result = await scan(note, { guardrails: [preference, 'invented'] })
  expect(result.guardrails).toEqual([preference])
})

it.each(['दर्द', 'कंधा', 'घुटना', 'पीठ', 'चोट', 'फिजियो', 'डॉक्टर', 'बचें',
  'నొప్పి', 'భుజం', 'మోకాలి', 'వెన్ను', 'முழங்கால்', 'ನೋವು', 'വേദന',
  'কাঁধ', 'गुडघा', 'ખભા', 'ਗੋਡਾ', 'ଆଣ୍ଠୁ'])('recognizes %s in a comfort note', term => {
  expect(looksMedical(term)).toBe(true)
})

it.each(['सूर्योदय के समय योग का चित्र', 'పర్వతాల చిత్రం', 'A shopping list'])(
  'rejects invented preferences on an unrelated upload: %s', async note => {
    expect(looksMedical(note)).toBe(false)
    const result = await scan(note, { guardrails: ['shoulder-gentle'], summary: 'कंधे में दर्द' })
    expect(result).toMatchObject({ guardrails: [], outcome: 'unrelated' })
    if (/\p{Script=Devanagari}/u.test(note)) expect(result.summary).toMatch(/\p{Script=Devanagari}/u)
    else if (/\p{Script=Telugu}/u.test(note)) expect(result.summary).toMatch(/\p{Script=Telugu}/u)
    else expect(result.summary).toBe(noMedicalSummary)
  },
)

it.each([
  { guardrails: ['knee-gentle'], summary: 'Use a shallow bend.' },
  { guardrails: 'knee-gentle', summary: 'மெதுவாக வளையுங்கள்.' },
  { is_medical_note: 'true', guardrails: ['knee-gentle'] },
  { language_code: 12, guardrails: ['knee-gentle'], summary: 'மெதுவாக வளையுங்கள்.' },
])('retries a malformed extraction once within the same document deadline %j', async first => {
  const summary = 'முழங்காலை அதிகம் வளைக்க வேண்டாம்.'
  const result = await scan('Clinic report\nமுழங்கால் வலி', first, {
    is_medical_note: true, guardrails: ['knee-gentle'], summary,
  })
  const calls = vi.mocked(fetch).mock.calls
  expect(calls).toHaveLength(7)
  expect(calls[5][0]).toBe('https://api.sarvam.ai/v2/systemone')
  expect((calls[0][1]?.body as FormData).get('model')).toBe('sarvam-vision-v1')
  expect(calls[6][1]?.signal).toBe(calls[0][1]?.signal)
  expect(String(calls[6][1]?.body)).toContain('Tamil')
  expect(result).toMatchObject({ outcome: 'restrictions', guardrails: ['knee-gentle'], summary })
})

it('uses a local summary after two responses in the wrong script', async () => {
  const wrong = { guardrails: ['knee-gentle'], summary: 'Soften the knees.' }
  const result = await scan('మోకాలి నొప్పి', wrong, wrong)
  expect(fetch).toHaveBeenCalledTimes(7)
  expect(result).toMatchObject({ outcome: 'restrictions', guardrails: ['knee-gentle'] })
  expect(result.summary).toMatch(/\p{Script=Telugu}/u)
})

it.each([['completed', ''], ['partially_completed', 'வலி இல்லை']])(
  'keeps %s incomplete text unconfirmed', async (status, note) => {
    const result = await scan(note, { is_medical_note: true, guardrails: [], outcome: 'none' }, undefined, status)
    expect(fetch).toHaveBeenCalledTimes(4)
    expect(result).toMatchObject({ outcome: 'uncertain', guardrails: [] })
    if (note) expect(result.summary).toMatch(/\p{Script=Tamil}/u)
  },
)

it('leaves conflicting restrictions unconfirmed when a summary is retried', async () => {
  const result = await scan('முழங்கால் வலி, தோள் வலி', {
    guardrails: ['knee-gentle'], summary: 'Use a shallow bend.',
  }, {
    guardrails: ['shoulder-gentle'], summary: 'கைகளை உயர்த்த வேண்டாம்.',
  })
  expect(result).toMatchObject({ outcome: 'uncertain', guardrails: [], tags: [] })
  expect(result.summary).toMatch(/\p{Script=Tamil}/u)
})

it('does not confirm a restriction set from a document cut off at the text limit', async () => {
  const result = await scan('முழங்கால் வலி\n' + ' '.repeat(24000) + 'தோள் வலி', {
    is_medical_note: true, guardrails: ['knee-gentle'], outcome: 'restrictions',
  })
  expect(result).toMatchObject({ outcome: 'uncertain', guardrails: [] })
  expect(result.summary).toMatch(/\p{Script=Tamil}/u)
  expect(fetch).toHaveBeenCalledTimes(4)
})

it.each([
  { summary: 'no shoulder-gentle.' },
  { is_medical_note: true, outcome: 'none' },
  { guardrails: ['knee-gentle'], is_medical_note: 'true' },
  { guardrails: 'knee-gentle' },
  { tags: ['gentle_knees'], language_code: 12 },
  { guardrails: ['knee-gentle'], outcome: 'none' },
  { guardrails: [], outcome: 'restrictions' },
])('rejects a changed interpretation while repairing malformed fields %j', async first => {
  const result = await scan('Knee and shoulder pain', first, {
    is_medical_note: true, outcome: 'restrictions', guardrails: ['shoulder-gentle'],
    summary: 'Keep your arms low.',
  })
  expect(fetch).toHaveBeenCalledTimes(7)
  expect(result).toMatchObject({ outcome: 'uncertain', guardrails: [], tags: [] })
})

it.each([
  { guardrails: 'shoulder-gentle', summary: 'no shoulder-gentle.' },
  { guardrails: ['shoulder-gentle'], outcome: 'none' },
  { tags: 'gentle_shoulders', summary: 'Shoulder pain ruled out.' },
  { guardrails: ['shoulder-gentle'], language_code: 12, summary: 'No shoulder protection needed.' },
  { guardrails: 'shoulder-gentle', summary: 'No pain in the knees and shoulders.' },
  { guardrails: 'shoulder-gentle', summary: 'No pain in knees, shoulders or back.' },
  { guardrails: 'shoulder-gentle', summary: 'घुटनों और कंधों में दर्द नहीं है।' },
  { guardrails: 'shoulder-gentle', summary: 'হাঁটু বা কাঁধে ব্যথা নেই।' },
])('keeps a contradictory same-ID format repair unconfirmed %j', async first => {
  const result = await scan('Current knee pain.', { is_medical_note: true, ...first }, {
    is_medical_note: true, outcome: 'restrictions', guardrails: ['shoulder-gentle'],
    summary: 'Keep your arms low.',
  })
  expect(fetch).toHaveBeenCalledTimes(7)
  expect(result).toMatchObject({ outcome: 'uncertain', guardrails: [], tags: [] })
})

it('applies a clear note-supported restriction even when the model returns a clearance summary', async () => {
  const result = await scan('No previous knee injury. Current knee pain.', {
    is_medical_note: true, outcome: 'none', guardrails: [], summary: 'No restrictions found.',
  })
  expect(fetch).toHaveBeenCalledTimes(6)
  expect(result).toMatchObject({ outcome: 'restrictions', guardrails: ['knee-gentle'], tags: ['gentle_knees'] })
})
