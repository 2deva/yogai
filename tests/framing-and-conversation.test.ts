import { it, expect, vi, afterEach } from 'vitest'
import {
  detectFraming,
  evaluatePose,
  type Point,
} from '../src/engine/poseEvaluator'
import { cameraConstraints } from '../src/Camera'
import coach, { requestedLanguage } from '../api/coach'
import vision, { noMedicalSummary } from '../api/vision'
import { poses, type Slug } from '../src/catalog'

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

// Aspect-corrected aligned fixtures (same geometry as geometry.test.ts).
function fixture(slug: Slug) {
  const p: Point[] = Array.from({ length: 33 }, () => ({
    x: 0,
    y: 0,
    visibility: 1,
  }))
  const set = (i: number, x: number, y: number) =>
    (p[i] = { x, y, visibility: 1 })
  const lean =
    slug === 'triangle'
      ? -4
      : ['chair', 'standing-side-bend'].includes(slug)
        ? -1.8
        : 0
  for (const i of [0, 1]) {
    const sign = i ? -1 : 1,
      x = sign + lean
    set(23 + i, sign, 0)
    set(11 + i, x, -4)
    set(25 + i, sign, 3)
    set(27 + i, sign, 6)
    set(13 + i, x, -2)
    set(15 + i, x, 0)
    if (
      ['raised-arms', 'warrior-i', 'chair', 'standing-side-bend'].includes(slug)
    ) {
      set(13 + i, x + lean / 2, -6)
      set(15 + i, x + lean, -8)
    }
    if (['warrior-ii', 'five-pointed-star'].includes(slug)) {
      set(13 + i, x + sign * 2, -4)
      set(15 + i, x + sign * 4, -4)
    }
    if (slug === 'five-pointed-star') {
      set(25 + i, sign * 2, 3)
      set(27 + i, sign * 3, 6)
    }
    if (
      slug === 'goddess' ||
      slug === 'chair' ||
      (i && slug.startsWith('warrior'))
    ) {
      set(25 + i, sign * 4, 1.5)
      set(27 + i, sign * 4, 5)
    }
    if (slug === 'triangle') set(15 + i, x, -4 - sign * 4)
  }
  if (slug === 'tree') {
    set(26, -3, 2)
    set(28, 0, 3)
  }
  return p
}
const hideLegs = (p: Point[]) =>
  p.map((q, i) => (i >= 25 && i <= 32 ? { ...q, visibility: 0.1 } : q))

it.each(poses.map((p) => p.slug))(
  'close-up mode scores %s from visible upper-body joints without ankles',
  (slug) => {
    const p = hideLegs(fixture(slug))
    const legacy = evaluatePose(slug, p)
    const close = evaluatePose(slug, p, 'RIGHT', undefined, [], 'upper')
    expect(close.framing).toBe('upper')
    if (['raised-arms', 'standing-side-bend'].includes(slug)) {
      expect(legacy.score).toBe(100)
    }
    if (
      [
        'raised-arms',
        'standing-side-bend',
        'mountain',
        'warrior-ii',
        'warrior-i',
        'triangle',
        'five-pointed-star',
        'chair',
        'goddess',
      ].includes(slug)
    ) {
      expect(close.score).toBe(100)
      expect(close.isAligned).toBe(true)
    }
  },
)
it('close-up mode still flags a visible upper-body error', () => {
  const p = hideLegs(fixture('raised-arms'))
  p[15] = { x: 9, y: 12, visibility: 1 }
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
  const fetcher = vi.fn(async (_url: string, _init: RequestInit) =>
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
async function scan(note: string, modelOut: object) {
  mockService(
    { job_id: '1' },
    { status: 'completed' },
    { url: 'https://storage.example/n.zip', method: 'GET' },
    new Response(zipOf(note)),
    { choices: [{ message: { content: JSON.stringify(modelOut) } }] },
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
it('does not echo body-part cautions when a note yields no guardrails', async () => {
  const out = await scan('Health check-up summary: all values normal.', {
    guardrails: [],
    summary: 'Avoid deep knee bends and protect your back.',
  })
  expect(out.guardrails).toEqual([])
  expect(out.summary).toBe('No specific comfort restrictions were found in this note.')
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
