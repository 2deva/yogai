import { it, expect, vi, afterEach } from 'vitest'
import stt from '../api/stt'
import coach from '../api/coach'
import tts from '../api/tts'
import vision from '../api/vision'
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})
it.each(Object.entries({ stt, coach, tts, vision }))(
  '%s works without a key',
  async (name, handler) => {
    vi.stubEnv('SARVAM_API_KEY', '')
    const network = vi.fn()
    vi.stubGlobal('fetch', network)
    const response = await handler(
      new Request('http://localhost/api/' + name, { method: 'POST' }),
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ offline: true })
    expect(network).not.toHaveBeenCalled()
  },
)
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
it.each(['unknown', 'auto', 'Auto-detect', '', 'hi-IN', 'te-IN'])(
  'normalizes %j on the outgoing Saaras REST request',
  async (code) => {
    const calls = mockService({ transcript: 'test' })
    const form = new FormData()
    form.set('file', new File(['sample'], 'clip.wav'))
    form.set('language_code', code)
    await stt(request(form))
    const body = calls[0][1].body as FormData
    expect(body.get('language_code')).toBe(code.endsWith('-IN') ? code : 'unknown')
  },
)
it('sends REST auto-detection and thirteen keyterms and normalizes Odia', async () => {
  const calls = mockService({
    transcript: 'test',
    language_code: 'or-IN',
    language_probability: 0.92,
  })
  const form = new FormData()
  form.set('file', new File(['sample'], 'clip.wav'))
  const response = await stt(request(form))
  expect(await response.json()).toMatchObject({
    language_code: 'od-IN',
    detected_language_code: 'or-IN',
    language_probability: 0.92,
  })
  const [url, options] = calls[0]
  expect(url).toBe('https://api.sarvam.ai/speech-to-text')
  expect(options.headers).toMatchObject({ 'api-subscription-key': 'test-only' })
  const body = options.body as FormData
  expect(body.get('model')).toBe('saaras:v4')
  expect(body.get('language_code')).toBe('unknown')
  expect(JSON.parse(String(body.get('keyterms')))).toHaveLength(13)
})
it('keeps native speech separate from romanized captions', async () => {
  const answer = {
    language_code: 'hi-IN',
    speech_text: 'नमस्ते',
    caption_text: 'Namaste',
    action: 'none',
  }
  const calls = mockService({
    choices: [{ message: { content: JSON.stringify(answer) } }],
  })
  const result = await coach(
    request(
      JSON.stringify({
        text: 'Hello',
        guardrails: ['knee-gentle'],
        pose: 'Chair',
        score: 80,
        cue: 'Reach higher',
        language_code: 'hi-IN',
      }),
    ),
  )
  expect(await result.json()).toEqual(answer)
  expect(JSON.parse(String(calls[0][1].body)).messages[1].content).toContain(
    'knee-gentle',
  )
  expect(calls[0][0]).toBe('https://api.sarvam.ai/v2/chat/completions')
})
it('sets an explicit voice codec and falls back to Indian English', async () => {
  const calls = mockService({ audios: [] })
  await tts(
    request(JSON.stringify({ text: 'Breathe', language_code: 'en-US' })),
  )
  expect(JSON.parse(String(calls[0][1].body))).toMatchObject({
    model: 'bulbul:v4-pro',
    language_code: 'en-IN',
    output_audio_codec: 'mp3',
    enable_preprocessing: true,
  })
})
it('only returns allowed comfort tags after a successful job', async () => {
  const calls = mockService(
    { job_id: '123' },
    { status: 'completed' },
    { url: 'https://storage.example/note.zip', method: 'GET' },
    new Response(
      Uint8Array.from(
        atob(
          'UEsDBBQAAAAIADyimF0z833aGwAAABkAAAAHAAAAbm90ZS5tZAvISU0sTlVIz1dIT80ryalUyM9TyM5LTS0GAFBLAQIUAxQAAAAIADyimF0z833aGwAAABkAAAAHAAAAAAAAAAAAAACAAQAAAABub3RlLm1kUEsFBgAAAAABAAEANQAAAEAAAAAAAA==',
        ),
        (c) => c.charCodeAt(0),
      ),
    ),
    {
      choices: [
        {
          message: {
            content:
              '~~~json {"guardrails":["knee-gentle","other"],"summary":"Gentle knees"} ~~~',
          },
        },
      ],
    },
  )
  const form = new FormData()
  form.set('file', new File(['sample'], 'note.pdf'))
  expect(await (await vision(request(form))).json()).toMatchObject({
    guardrails: ['knee-gentle'],
    summary: 'Gentle knees',
    tags: ['gentle_knees'],
  })
  expect((calls[0][1].body as FormData).get('language')).toBe('auto')
  expect(String(calls[4][1].body)).toContain('original language and script')
  expect(String(calls[4][1].body)).toContain('Please go gently on knees')
  expect(calls.map(([url]) => new URL(url).pathname)).toEqual([
    '/doc-ai/v1/job/parse',
    '/doc-ai/v1/job/123/status',
    '/doc-ai/v1/job/123/download-url',
    '/note.zip',
    '/v2/chat/completions',
  ])
})
it.each(
  Object.entries({
    'en-IN': 'simran_en_customer',
    'hi-IN': 'aparna_hi_customer',
    'te-IN': 'kavitha_te_conversation',
    'ta-IN': 'gokul_ta_narration',
    'kn-IN': 'chaitra_kn_conversation',
    'bn-IN': 'roopa_bn_conversational',
    'mr-IN': 'ishita_mr_conversational',
    'gu-IN': 'bhavik_gu_conversation',
    'pa-IN': 'anand_pa_conversation',
    'ml-IN': 'sreejith_ml_customer',
    'od-IN': 'ipsita_or_customer',
  }),
)('streams a native persona for %s', async (language_code, speaker) => {
  const calls = mockService(new Response('audio'))
  const result = await tts(
    request(JSON.stringify({ text: 'Breathe', language_code })),
  )
  // v4 Pro has no Malayalam/Odia persona, so those two use native Flash voices.
  const model = ['ml-IN', 'od-IN'].includes(language_code) ? 'bulbul:v4-flash' : 'bulbul:v4-pro'
  expect(await result.json()).toEqual({
    audios: [btoa('audio')],
    model,
    codec: 'mp3',
  })
  expect(calls[0][0]).toContain('/text-to-speech/stream')
  expect(JSON.parse(String(calls[0][1].body))).toMatchObject({
    speaker,
    language_code,
  })
})
it('retries unavailable Pro with Flash', async () => {
  const failure = () => new Response(null, { status: 400 })
  mockService(failure(), failure(), new Response('ok'))
  expect(
    await (await tts(request(JSON.stringify({ text: 'Relax' })))).json(),
  ).toMatchObject({ model: 'bulbul:v4-flash' })
})
it('preserves unsupported detections and falls back without confidence', async () => {
  mockService({ transcript: 'test', language_code: 'ur-IN' })
  const form = new FormData()
  form.set('file', new File(['test'], 'clip.wav'))
  expect(await (await stt(request(form))).json()).toMatchObject({
    language_code: 'en-IN',
    detected_language_code: 'ur-IN',
    language_probability: null,
  })
})
it('keeps the requested Flash model on REST fallback', async () => {
  const calls = mockService(new Response(null, { status: 503 }), {
    audios: ['YWJj'],
  })
  const result = await tts(
    request(JSON.stringify({ text: 'Breathe', model: 'bulbul:v4-flash' })),
  )
  expect(await result.json()).toEqual({
    audios: ['YWJj'],
    model: 'bulbul:v4-flash',
    codec: 'mp3',
  })
  expect(calls[1][0]).toBe('https://api.sarvam.ai/text-to-speech')
})
it('rejects invalid speech lengths before synthesis', async () => {
  const calls = mockService()
  for (const text of ['  ', 'a'.repeat(501)])
    expect((await tts(request(JSON.stringify({ text })))).status).toBe(400)
  expect(calls).toHaveLength(0)
})

it.each([['unknown', 'auto'], ['auto', 'auto'], ['hi-IN', 'hi-IN']])(
  'passes the document language hint %s to Vision as %s', async (hint, expected) => {
    const calls = mockService({ job_id: 'scan' }, { status: 'failed' })
    const form = new FormData()
    form.set('file', new File(['image'], 'note.png'))
    form.set('language_code', hint)
    await vision(request(form))
    expect((calls[0][1].body as FormData).get('language')).toBe(expected)
  },
)
