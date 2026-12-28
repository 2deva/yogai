import { afterEach, expect, it, vi } from 'vitest'
import translate, { config } from '../api/translate'
import { documentCodes } from '../server/noteLanguage'
import { languages } from '../src/catalog'
import { documentLanguages } from '../src/engine/noteTypes'
import { recapText, translateRecap } from '../src/recapTranslation'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function service() {
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const fetcher = vi.fn(async (_url: string, init: RequestInit) =>
    Response.json({ translated_text: 'Translated ' + JSON.parse(String(init.body)).input }))
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

const request = (body: unknown) => translate(new Request('https://yogai.test/api/translate', {
  method: 'POST', body: JSON.stringify(body),
}))

it('keeps the recap and note language sets in sync', () => {
  expect(config.runtime).toBe('edge')
  expect(Object.keys(documentLanguages).sort()).toEqual([...documentCodes].sort())
  expect(documentCodes).toHaveLength(23)
  expect(documentLanguages).not.toHaveProperty('unknown')
})

it.each(documentCodes)('routes auto-detected source text correctly for %s', async target => {
  const fetcher = service()
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  const response = await request({ texts: ['Preview complete.'], target_language_code: target })
  expect(await response.json()).toEqual({
    texts: ['Translated Preview complete.'], target_language_code: target, fallback: false,
  })
  expect(fetcher).toHaveBeenCalledOnce()
  const [url, init] = fetcher.mock.calls[0]
  expect(url).toBe('https://api.sarvam.ai/translate')
  expect(init.method).toBe('POST')
  expect(init.headers).toMatchObject({ 'api-subscription-key': 'test-only' })
  expect(timeout).toHaveBeenCalledWith(10000)
  expect(init.signal).toBeInstanceOf(AbortSignal)
  const core = Object.hasOwn(languages, target)
  expect(JSON.parse(String(init.body))).toEqual({
    input: 'Preview complete.',
    model: core ? 'mayura:v1' : 'sarvam-translate:v1',
    mode: core ? 'modern-colloquial' : 'formal',
    speaker_gender: 'Male',
    source_language_code: core ? 'auto' : 'en-IN',
    target_language_code: target,
  })
})

it.each([
  ['or-IN', 'te-IN', 'od-IN', 'te-IN', 'mayura:v1'],
  ['ur-IN', 'or-IN', 'ur-IN', 'od-IN', 'sarvam-translate:v1'],
  ['or-IN', 'sa-IN', 'od-IN', 'sa-IN', 'sarvam-translate:v1'],
  ['sd-IN', 'mni-IN', 'sd-IN', 'mni-IN', 'sarvam-translate:v1'],
])('translates from %s to %s with a normalized, explicit source', async (from, to, source, target, model) => {
  const fetcher = service()
  await request({ texts: ['One'], source_language_code: from, target_language_code: to })
  const sent = JSON.parse(String(fetcher.mock.calls[0][1].body))
  expect(sent).toMatchObject({ model, source_language_code: source, target_language_code: target })
  expect(sent).not.toHaveProperty('output_script')
})

it('avoids unnecessary calls for equivalent languages, whitespace and offline recaps', async () => {
  const fetcher = service()
  const texts = ['One', 'Two']
  const same = await request({ texts, source_language_code: 'or-IN', target_language_code: 'od-IN' })
  expect(await same.json()).toEqual({ texts, fallback: false, target_language_code: 'od-IN' })
  const blank = await request({ texts: ['  '], target_language_code: 'te-IN' })
  expect(await blank.json()).toMatchObject({ texts: ['  '], fallback: false })
  vi.stubEnv('SARVAM_API_KEY', '')
  const offline = await request({ texts, target_language_code: 'ur-IN' })
  expect(await offline.json()).toMatchObject({ texts, fallback: true })
  expect(fetcher).not.toHaveBeenCalled()
})

it.each([['pa-IN', 1000], ['ks-IN', 2000]] as const)(
  'leaves oversized %s lines intact and accepts exactly %i characters', async (target, limit) => {
    const fetcher = service()
    const valid = 'x'.repeat(limit)
    const long = valid + 'y'
    const response = await request({ texts: [long, valid], target_language_code: target })
    expect(await response.json()).toMatchObject({ texts: [long, 'Translated ' + valid], fallback: true })
    expect(fetcher).toHaveBeenCalledOnce()
  },
)

it('preserves the correct line for timeouts, errors or malformed replies', async () => {
  const fetcher = service()
  fetcher.mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ translated_text: ' ' }))
    .mockResolvedValueOnce(Response.json({ translated_text: 3 }))
  const texts = ['A', 'B', 'C', 'D', 'E']
  const response = await request({ texts, target_language_code: 'te-IN' })
  expect(await response.json()).toMatchObject({ texts: ['A', 'B', 'C', 'D', 'Translated E'], fallback: true })
})

it('rejects invalid requests before contacting the translator', async () => {
  const fetcher = service()
  const valid = { texts: ['A'], target_language_code: 'en-IN' }
  for (const bad of [null, {}, { ...valid, texts: [] }, { ...valid, texts: ['A', 3] },
    { ...valid, texts: Array(17).fill('A') }, { ...valid, target_language_code: 'auto' },
    { ...valid, source_language_code: 'fr-FR' }, { ...valid, target_language_code: 'constructor' }])
    expect((await request(bad)).status).toBe(400)
  expect((await translate(new Request('https://yogai.test/'))).status).toBe(405)
  expect(fetcher).not.toHaveBeenCalled()
})

it('translates the headline, practice context, recommendation and takeaway without changing measured values', async () => {
  const english = recapText({
    date: '28 December', flow: 'రోజూ కొద్దిసేపు', simulated: false,
    stats: [['1 min 20 s', 'Practice time'], ['72%', 'Upper-body alignment']],
    poseMetrics: {
      'seated-side-stretch': {
        samples: 20, upperSamples: 20, points: 1440, alignedMs: 4200, practiceMs: 23000,
        recoveredCue: 'Lean toward your right',
      },
    },
  }, 'desk', 'en-IN')
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const { texts } = JSON.parse(String(init.body))
    return Response.json({ texts: texts.map((text: string) => 'Translated ' + text) })
  })
  vi.stubGlobal('fetch', fetcher)
  const translated = await translateRecap(english, 'ur-IN', new AbortController().signal)
  const [url, init] = fetcher.mock.calls[0]
  expect(url).toBe('/api/translate')
  expect(JSON.parse(String(init.body))).toEqual({
    source_language_code: 'en-IN', target_language_code: 'ur-IN',
    texts: ['Practice complete.', '28 December', 'Next recommended flow', 'Desk & Seated Calm',
      'Practice time', 'Upper-body alignment', english.highlight],
  })
  expect(english.highlight).toMatch(/corrected your form/)
  expect(translated).toEqual({
    customName: 'రోజూ కొద్దిసేపు',
    headline: 'Translated Practice complete.', subtitle: 'Translated 28 December',
    nextLabel: 'Translated Next recommended flow', nextName: 'Translated Desk & Seated Calm',
    stats: [['1 min 20 s', 'Translated Practice time'], ['72%', 'Translated Upper-body alignment']],
    highlight: 'Translated ' + english.highlight,
  })
})

it('does not cache an incomplete, offline or failed translation as a successful recap', async () => {
  const preview = recapText({ simulated: true, stats: [], date: '28 December', flowId: 'desk' }, 'desk', 'en-IN')
  expect(preview.subtitle).toContain('Desk & Seated Calm · Guided preview · Camera off')
  expect(preview.highlight).toBeUndefined()
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  for (const response of [new Response(null, { status: 500 }), Response.json({ texts: ['A'] }),
    Response.json({ texts: ['A', 'B', 'C', 'D'], fallback: true }), Response.json({ texts: ['A', 2, 'C', 'D'] })]) {
    fetcher.mockResolvedValueOnce(response)
    await expect(translateRecap(preview, 'sa-IN', new AbortController().signal)).rejects.toThrow()
  }
})
