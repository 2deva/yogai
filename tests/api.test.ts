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

function zipResponse(base64: string) {
  return new Response(
    Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)),
  )
}

it.each([
  {
    "lang": "Hindi",
    "file": "hindi-physio-note.png",
    "hint": "hi-IN",
    "expectedDocLang": "hi-IN",
    "note": "फिजियोथेरेपी नोट नमूना\n\nकंधे में दर्द है।\nकंधे से ऊपर हाथ न उठाएँ।",
    "guardrails": [
      "shoulder-gentle"
    ],
    "tags": [
      "gentle_shoulders"
    ],
    "summary": "कंधे में दर्द है, इसलिए कंधे से ऊपर हाथ न उठाएँ।",
    "zipB64": "UEsDBBQAAAAIAMklml2pk5UjZwAAAKwAAAAHAAAAbm90ZS5tZF1NuxJAAAzbfYVPxeJ1zmRzx5DiuMPIwq/kU0RthrZpkzTEQtxE632jlYTRUmL3PtOikJic6BxhpSUOriAgGkLbKLVYUTIlQoN/qAS0nLSMhr/6+EbxxmB3HS7lvzGqnOj9UBOx7A9QSwECFAAUAAAACADJJZpdqZOVI2cAAACsAAAABwAAAAAAAAAAAAAAAAAAAAAAbm90ZS5tZFBLBQYAAAAAAQABADUAAACMAAAAAAA="
  },
  {
    "lang": "Telugu",
    "file": "telugu-note.png",
    "hint": "unknown",
    "expectedDocLang": "auto",
    "note": "ఫిజియోథెరపీ నోట్\nమోకాలి నొప్పి ఉంది. లోతైన స్క్వాట్లు నివారించండి.",
    "guardrails": [
      "knee-gentle"
    ],
    "tags": [
      "gentle_knees"
    ],
    "summary": "మోకాలి నొప్పి ఉంది, కాబట్టి లోతైన స్క్వాట్లు నివారించండి.",
    "zipB64": "UEsDBBQAAAAIAMklml2AjMFvcwAAALQAAAAHAAAAbm90ZS5tZCWOPQrCYBBEe0/hCTyjWog/pEwjgggqYiCZDQRSJVd5R8l+k2bY2Z19DGrQjB7WjrihD3FCQn9iv0U/b59EtUGtTY0m1OfTer86XBX16oKO6Jtml673z5s4Zzj96GhtHUwqcOcO5pUu6yFb5Jysu/VViAtQSwECFAAUAAAACADJJZpdgIzBb3MAAAC0AAAABwAAAAAAAAAAAAAAAAAAAAAAbm90ZS5tZFBLBQYAAAAAAQABADUAAACYAAAAAAA="
  },
  {
    "lang": "Tamil",
    "file": "tamil-note.png",
    "hint": "unknown",
    "expectedDocLang": "auto",
    "note": "பிசியோதெரபி குறிப்பு\nமுதுகு மற்றும் கழுத்து வலி உள்ளது. ஆழமாக குனிவதை தவிர்க்கவும்.",
    "guardrails": [
      "back-gentle"
    ],
    "tags": [
      "gentle_back"
    ],
    "summary": "முதுகு மற்றும் கழுத்து வலி இருப்பதால் ஆழமாக குனிவதை தவிர்க்கவும்.",
    "zipB64": "UEsDBBQAAAAIAMklml0nd8T7eQAAAOMAAAAHAAAAbm90ZS5tZD2Ouw2FUAxD+zfFm4AdaRAIUdJQ00Dh8G1hFY+Cr6+gsRT7OAkxEzcxWIPREiOjIpYc/YmeURKriZnRWcsfAQfCpQkSiwQmRCpXROcNOF5WWWrIPYktX2iI3cmew0KeXji871L/+2LyF2oKq+WOHmQt7guyynzPFw9QSwECFAAUAAAACADJJZpdJ3fE+3kAAADjAAAABwAAAAAAAAAAAAAAAAAAAAAAbm90ZS5tZFBLBQYAAAAAAQABADUAAACeAAAAAAA="
  },
  {
    "lang": "Kannada",
    "file": "kannada-note.png",
    "hint": "unknown",
    "expectedDocLang": "auto",
    "note": "ವೈದ್ಯರ ಸೂಚನೆ\nತಲೆಸುತ್ತು ಮತ್ತು ಸಮತೋಲನ ಸಮಸ್ಯೆ ಇದೆ. ಒಂಟಿ ಕಾಲಿನಲ್ಲಿ ನಿಲ್ಲುವುದನ್ನು ತಪ್ಪಿಸಿ.",
    "guardrails": [
      "balance-support"
    ],
    "tags": [
      "no_balance_holds"
    ],
    "summary": "ತಲೆಸುತ್ತು ಮತ್ತು ಸಮತೋಲನ ಸಮಸ್ಯೆ ಇರುವುದರಿಂದ ಒಂಟಿ ಕಾಲಿನಲ್ಲಿ ನಿಲ್ಲುವುದನ್ನು ತಪ್ಪಿಸಿ.",
    "zipB64": "UEsDBBQAAAAIAMklml1qvMl+hQAAAOcAAAAHAAAAbm90ZS5tZF2OMQrCUBBEe0/hCXLHWHwFsRFsbGwkhBQq8xFS+a8yR/HtQlKkWXZmd3hjfV1P1uB6sd7WZ2/Nrgfrbo2uZWc9LbHloQ8Zv8ye39dGz4t1jpDG1SKbhFqwjkksHevVAvawGuJm/TLXAh5UMiG5oXEXK4pQnTlkT0xmNKDtlHrKAPTW/QFQSwECFAAUAAAACADJJZpdarzJfoUAAADnAAAABwAAAAAAAAAAAAAAAAAAAAAAbm90ZS5tZFBLBQYAAAAAAQABADUAAACqAAAAAAA="
  },
  {
    "lang": "Bengali",
    "file": "bengali-note.png",
    "hint": "unknown",
    "expectedDocLang": "auto",
    "note": "ফিজিওথেরাপি নোট\nহাঁটুতে ব্যথা আছে। গভীর স্কোয়াট এড়িয়ে চলুন।",
    "guardrails": [
      "knee-gentle"
    ],
    "tags": [
      "gentle_knees"
    ],
    "summary": "হাঁটুতে ব্যথা আছে, তাই গভীর স্কোয়াট এড়িয়ে চলুন।",
    "zipB64": "UEsDBBQAAAAIAMklml2c825fcwAAAKoAAAAHAAAAbm90ZS5tZB2OOwoCURAEc0/hUTXRQMRARFBhEXZ7Fj8oRgqyXqWOYm8nAzXdr96gK/qhU+YWddQSPdGALl5OUU+tUDNBn6znBsqzddf5jVqjx/hWg3mBjqOlaw17dKdmVhreae7ic/8bXeNgg85hH5Eg4gN65aPerj9QSwECFAAUAAAACADJJZpdnPNuX3MAAACqAAAABwAAAAAAAAAAAAAAAAAAAAAAbm90ZS5tZFBLBQYAAAAAAQABADUAAACYAAAAAAA="
  },
  {
    "lang": "Gujarati",
    "file": "gujarati-note.png",
    "hint": "unknown",
    "expectedDocLang": "auto",
    "note": "ફિઝિયોથેરાપી નોંધ\nકમર અને પીઠમાં દુખાવો છે. વધારે આગળ નમવાનું ટાળો.",
    "guardrails": [
      "back-gentle"
    ],
    "tags": [
      "gentle_back"
    ],
    "summary": "કમર અને પીઠમાં દુખાવો છે, તેથી વધારે આગળ નમવાનું ટાળો.",
    "zipB64": "UEsDBBQAAAAIAMklml2it2QPdAAAALEAAAAHAAAAbm90ZS5tZCWNQQ6CQBAE777CF/BGJVEOntWDMXpRSE8CJIQrfKWeQu9w2d3pmq5FgVb0znMgbuhHNGhECxJxOqIuQY3aA7qj3tzxJUnjV9lD3ySu1Y7+xBk9cp7dd/TycuV7tijzcW9f0RNN+VExmBtabUFRfXKeLKk2UEsBAhQAFAAAAAgAySWaXaK3ZA90AAAAsQAAAAcAAAAAAAAAAAAAAAAAAAAAAG5vdGUubWRQSwUGAAAAAAEAAQA1AAAAmQAAAAAA"
  },
  {
    "lang": "Marathi",
    "file": "marathi-note.png",
    "hint": "unknown",
    "expectedDocLang": "auto",
    "note": "फिजिओथेरपी नोंद\nखांद्यात दुखणे आहे. हात खांद्याच्या वर उचलू नका.",
    "guardrails": [
      "shoulder-gentle"
    ],
    "tags": [
      "gentle_shoulders"
    ],
    "summary": "खांद्यात दुखणे आहे, म्हणून हात खांद्याच्या वर उचलू नका.",
    "zipB64": "UEsDBBQAAAAIAMklml20S7Z7bAAAAKoAAAAHAAAAbm90ZS5tZG2OMQ6CUBBEe0/hCTijUmiMsTJaGDtmCYECQkJBA1d5R2H4JFQ0u/N2Z7KLGjSjf6pvFMQddagmLmdUEU+Uo/KEvmjagHihNqHsMl/TunDcfEOjVWY57qbD9G/Xdgy+7PZYx+qJPD2gj7fZAlBLAQIUABQAAAAIAMklml20S7Z7bAAAAKoAAAAHAAAAAAAAAAAAAAAAAAAAAABub3RlLm1kUEsFBgAAAAABAAEANQAAAJEAAAAAAA=="
  },
  {
    "lang": "Urdu",
    "file": "urdu-note.png",
    "hint": "ur-IN",
    "expectedDocLang": "ur-IN",
    "note": "فزیوتھراپی نوٹ\nکندھے میں درد ہے۔ ہاتھ کندھے سے اوپر نہ اٹھائیں۔",
    "guardrails": [
      "shoulder-gentle"
    ],
    "tags": [
      "gentle_shoulders"
    ],
    "summary": "کندھے میں درد ہے، اس لیے ہاتھ کندھے سے اوپر نہ اٹھائیں۔",
    "zipB64": "UEsDBBQAAAAIAMklml2ZHsMpWgAAAHMAAAAHAAAAbm90ZS5tZE2MsQ2AMBADe6b4VVOAUqSKMgMRNBFQhSJz+ONl+O9obFnynQbcTBpxzoELVQeT6KZR+zIP3dDmYBZdmeYraPZpwsDMYoXqnPyOeDyq8aYzEYOvbvKK3R0sH1BLAQIUABQAAAAIAMklml2ZHsMpWgAAAHMAAAAHAAAAAAAAAAAAAAAAAAAAAABub3RlLm1kUEsFBgAAAAABAAEANQAAAH8AAAAAAA=="
  },
  {
    "lang": "Assamese",
    "file": "assamese-note.png",
    "hint": "as-IN",
    "expectedDocLang": "as-IN",
    "note": "ফিজিঅ'থেৰাপী নোট\nআঁঠুত বিষ আছে। গভীৰ স্কুৱাট নকৰিব।",
    "guardrails": [
      "knee-gentle"
    ],
    "tags": [
      "gentle_knees"
    ],
    "summary": "আঁঠুত বিষ আছে, সেয়ে গভীৰ স্কুৱাট নকৰিব।",
    "zipB64": "UEsDBBQAAAAIAMklml1RKeNFZwAAAIkAAAAHAAAAbm90ZS5tZB2NOw6DQBBD+5wiXa6ZFEmKKGWUAiQowIP4SFBBBVd5R8G7jTVj69loQAcqsz5vqCXexIx21BP3K+qID6ou6IUeqCasjZMxY6svJ0Ui22T/0WTUNX424ot+iYkl11a5M1meMT+aOgFQSwECFAAUAAAACADJJZpdUSnjRWcAAACJAAAABwAAAAAAAAAAAAAAAAAAAAAAbm90ZS5tZFBLBQYAAAAAAQABADUAAACMAAAAAAA="
  }
])(
  'extracts comfort guardrails in $lang while preserving original script',
  async ({ file, hint, expectedDocLang, zipB64, guardrails, tags, summary }) => {
    const calls = mockService(
      { job_id: 'ml-' + file },
      { status: 'completed' },
      { url: 'https://storage.example/note.zip', method: 'GET' },
      zipResponse(zipB64),
      {
        choices: [
          {
            message: {
              content: JSON.stringify({
                is_medical_note: true,
                guardrails,
                summary,
              }),
            },
          },
        ],
      },
    )
    const form = new FormData()
    form.set('file', new File(['png'], file, { type: 'image/png' }))
    form.set('language_code', hint)
    const body = await (await vision(request(form))).json()
    expect(body).toMatchObject({ guardrails, tags, summary })
    expect((calls[0][1].body as FormData).get('language')).toBe(expectedDocLang)
  },
)

it('recovers a guardrail ID misplaced in summary on a medical note', async () => {
  mockService(
    { job_id: 'hi-recover' },
    { status: 'completed' },
    { url: 'https://storage.example/hindi.zip', method: 'GET' },
    zipResponse("UEsDBBQAAAAIAMklml2pk5UjZwAAAKwAAAAHAAAAbm90ZS5tZF1NuxJAAAzbfYVPxeJ1zmRzx5DiuMPIwq/kU0RthrZpkzTEQtxE632jlYTRUmL3PtOikJic6BxhpSUOriAgGkLbKLVYUTIlQoN/qAS0nLSMhr/6+EbxxmB3HS7lvzGqnOj9UBOx7A9QSwECFAAUAAAACADJJZpdqZOVI2cAAACsAAAABwAAAAAAAAAAAAAAAAAAAAAAbm90ZS5tZFBLBQYAAAAAAQABADUAAACMAAAAAAA="),
    {
      choices: [
        {
          message: {
            content: JSON.stringify({
              guardrails: [],
              summary: 'shoulder-gentle',
            }),
          },
        },
      ],
    },
  )
  const form = new FormData()
  form.set('file', new File(['png'], 'hindi-physio-note.png', { type: 'image/png' }))
  form.set('language_code', 'hi-IN')
  const body = await (await vision(request(form))).json()
  expect(body).toMatchObject({
    guardrails: ['shoulder-gentle'],
    tags: ['gentle_shoulders'],
  })
  expect(body.summary).not.toBe('shoulder-gentle')
  expect(body.summary).not.toContain('No specific comfort restrictions')
})

it('blocks invented guardrails on non-medical uploads', async () => {
  mockService(
    { job_id: 'nonmed-1' },
    { status: 'completed' },
    { url: 'https://storage.example/receipt.zip', method: 'GET' },
    zipResponse("UEsDBBQAAAAIAMklml2ifNi3IgAAACAAAAAHAAAAbm90ZS5tZHMvyk9OLapUCEpNTs0sKOHyzczJVjA14HIqSk1MUTAxAABQSwECFAAUAAAACADJJZpdonzYtyIAAAAgAAAABwAAAAAAAAAAAAAAAAAAAAAAbm90ZS5tZFBLBQYAAAAAAQABADUAAABHAAAAAAA="),
    {
      choices: [
        {
          message: {
            content: JSON.stringify({
              is_medical_note: false,
              guardrails: ['shoulder-gentle'],
              summary: 'Avoid overhead arms.',
            }),
          },
        },
      ],
    },
  )
  const form = new FormData()
  form.set('file', new File(['png'], 'receipt.png', { type: 'image/png' }))
  const body = await (await vision(request(form))).json()
  expect(body).toMatchObject({
    guardrails: [],
    tags: [],
    summary: 'No medical or injury notes were found in this upload, so no comfort adjustments were applied.',
  })
})
