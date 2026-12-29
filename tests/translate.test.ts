import { afterEach, expect, it, vi } from 'vitest'
import translate, { config } from '../api/translate'
import { documentCodes } from '../server/noteLanguage'
import { languages } from '../src/catalog'
import type { RecapSummary } from '../src/practiceHistory'
import { documentLanguages, type DocumentLanguage } from '../src/engine/noteTypes'
import { poseName } from '../src/engine/guidedLines'
import { recapDirection, recapText, translateRecap } from '../src/recapTranslation'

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
  expect(timeout).toHaveBeenCalledWith(20000)
  expect(init.signal).toBeInstanceOf(AbortSignal)
  const core = Object.hasOwn(languages, target)
  expect(JSON.parse(String(init.body))).toEqual({
    input: 'Preview complete.',
    model: core ? 'mayura:v1' : 'sarvam-translate:v1',
    mode: 'formal',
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
  const texts = ['A', 'B', 'C', 'D', 'E']
  // One line per request keeps each failure tied to its own line.
  fetcher.mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError'))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ translated_text: ' ' }))
    .mockResolvedValueOnce(Response.json({ translated_text: 3 }))
  const separate = await request({ texts: texts.map(text => '# ' + text), target_language_code: 'te-IN' })
  expect(await separate.json()).toMatchObject({
    texts: ['# A', '# B', '# C', '# D', 'Translated # E'], fallback: true,
  })

  // Joined lines that come back without their separators are translated one by
  // one, and only the lines that still fail stay original.
  fetcher.mockReset()
  fetcher.mockImplementation(async (_url: string, init: RequestInit) => {
    const { input } = JSON.parse(String(init.body)) as { input: string }
    if (input === 'A') return new Response(null, { status: 503 })
    if (input.includes('\n#\n') && input.startsWith('A\n')) return Response.json({ translated_text: 'merged without separators' })
    return Response.json({ translated_text: input.split('\n#\n').map(line => 'Translated ' + line).join('\n#\n') })
  })
  const joined = await request({ texts, target_language_code: 'te-IN' })
  expect(await joined.json()).toMatchObject({
    texts: ['A', 'Translated B', 'Translated C', 'Translated D', 'Translated E'], fallback: true,
  })
  expect(fetcher.mock.calls.map(([, init]) => JSON.parse(String(init.body)).input))
    .toEqual(['A\n#\nB\n#\nC\n#\nD\n#\nE', 'A', 'B', 'C', 'D', 'E'])
})

it('translates a batch of lines in one request and retries a brief rate limit', async () => {
  const fetcher = service()
  fetcher.mockImplementation(async (_url: string, init: RequestInit) => {
    const { input } = JSON.parse(String(init.body))
    return Response.json({ translated_text: String(input).split('\n#\n').map(line => 'Translated ' + line).join('\n#\n') })
  })
  const texts = Array.from({ length: 16 }, (_, i) => 'Line ' + i)
  const response = await request({ texts, target_language_code: 'ur-IN' })
  expect(await response.json()).toMatchObject({ texts: texts.map(text => 'Translated ' + text), fallback: false })
  expect(fetcher).toHaveBeenCalledOnce()

  fetcher.mockClear()
  fetcher.mockResolvedValueOnce(new Response(null, { status: 429 }))
  const retried = await request({ texts, target_language_code: 'hi-IN' })
  expect(await retried.json()).toMatchObject({ texts: texts.map(text => 'Translated ' + text), fallback: false })
  expect(fetcher).toHaveBeenCalledTimes(2)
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

const targets = Object.keys(documentLanguages) as DocumentLanguage[]
const practice: RecapSummary = {
  date: '2026-12-28T10:00:00Z', flowId: 'morning', simulated: false,
  stats: [['1 min 20 s', 'Practice time'], ['72%', 'Upper-body alignment']],
  poseMetrics: {
    'seated-side-stretch': {
      samples: 20, upperSamples: 20, points: 1440, alignedMs: 4200, practiceMs: 23000,
      recoveredCue: 'Lean toward your right',
    },
  },
}
const preview: RecapSummary = {
  simulated: true, date: practice.date, flowId: 'desk',
  stats: [['2', 'Poses previewed'], ['30 s', 'Preview time']],
}
const signal = new AbortController().signal

function translator() {
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const { texts, target_language_code } = JSON.parse(String(init.body))
    return Response.json({ texts: texts.map((text: string) => target_language_code + ' ' + text) })
  })
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

async function freshTranslator() {
  vi.resetModules()
  return (await import('../src/recapTranslation')).translateRecap
}

it.each(targets)('uses the available hand-written recap and translates only missing copy in %s', async target => {
  const fetcher = translator()
  const english = recapText(practice, 'desk', 'en-IN')
  const translated = await translateRecap(practice, 'desk', target, signal)
  expect(recapDirection(target)).toBe(['ur-IN', 'ks-IN', 'sd-IN'].includes(target) ? 'rtl' : 'ltr')
  if (target === 'en-IN') {
    expect(translated).toEqual(english)
    expect(fetcher).not.toHaveBeenCalled()
    return
  }

  const local = Object.hasOwn(languages, target)
  const handWritten = recapText(practice, 'desk', target)
  const missing = ['Practice complete.', 'Practice time', 'Upper-body alignment', 'Share / Save card', 'Back to practice']
  const [url, init] = fetcher.mock.calls[0]
  expect(url).toBe('/api/translate')
  expect(JSON.parse(String(init.body))).toEqual({
    source_language_code: 'en-IN', target_language_code: target,
    texts: local ? missing : [...missing, english.subtitle, 'Next recommended flow', 'Desk & Seated Calm', english.highlight],
  })
  expect(english.highlight).toMatch(/corrected your form/)
  const prefix = target + ' '
  expect(translated).toEqual({
    customName: undefined,
    headline: prefix + english.headline,
    subtitle: local ? handWritten.subtitle : prefix + english.subtitle,
    nextLabel: local ? handWritten.nextLabel : prefix + english.nextLabel,
    nextName: local ? handWritten.nextName : prefix + english.nextName,
    stats: [['1 min 20 s', prefix + 'Practice time'], ['72%', prefix + 'Upper-body alignment']],
    highlight: local ? handWritten.highlight : prefix + english.highlight,
    shareLabel: prefix + 'Share / Save card', homeLabel: prefix + 'Back to practice',
  })
  if (local) {
    expect(translated.highlight).not.toBe(english.highlight)
    expect(translated.subtitle).not.toMatch(/December|Morning/)
    const pose = { ...practice, flowId: undefined, flow: 'Five-Pointed Star' }
    const single = await translateRecap(pose, 'desk', target, signal)
    expect(single.subtitle).toContain(poseName('five-pointed-star', target as keyof typeof languages))
    expect(single.customName).toBeUndefined()
  }

  const rest = await translateRecap(preview, 'desk', target, signal)
  const { texts } = JSON.parse(String(fetcher.mock.calls[1][1].body))
  const label = 'Guided preview · Camera off'
  const subtitle = recapText(preview, 'desk', target).subtitle
  expect(texts).toEqual(['Preview complete.', 'Poses previewed', 'Preview time', local ? label : subtitle])
  expect(rest.subtitle).toBe(local ? subtitle.replace(label, prefix + label) : prefix + subtitle)
  expect(rest.highlight).toBeUndefined()
  expect(await translateRecap(practice, 'desk', target, signal)).toEqual(translated)
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('keeps custom routine names private and reuses translations across new values and sessions', async () => {
  const translateRecap = await freshTranslator()
  const fetcher = translator()
  const result = { simulated: false, date: '28 December', flow: 'రోజూ కొద్దిసేపు', stats: [['1', 'Poses completed']] }
  for (const code of ['hi-IN', 'ur-IN'] as const) {
    const first = await translateRecap(result, 'desk', code, signal)
    expect(first.customName).toBe(result.flow)
    const next = { ...result, flow: 'Another private title', stats: [['15', 'Poses completed']] }
    const second = await translateRecap(next, 'desk', code, signal)
    expect(second.customName).toBe(next.flow)
    expect(second.stats).toEqual([['15', code + ' Poses completed']])
  }
  expect(fetcher).toHaveBeenCalledTimes(2)
  for (const [, init] of fetcher.mock.calls) expect(String(init.body)).not.toMatch(/రోజూ|Another private title/)
})

it('bounds the cache and requests only evicted or unseen strings on a later visit', async () => {
  const translateRecap = await freshTranslator()
  const fetcher = translator()
  const recap = (index: number) => translateRecap({
    ...preview, stats: [['1', 'Label ' + index]],
  }, 'desk', 'bn-IN', signal)
  for (let i = 0; i < 270; i++) await recap(i)
  fetcher.mockClear()
  await recap(269)
  expect(fetcher).not.toHaveBeenCalled()
  await recap(0)
  expect(JSON.parse(String(fetcher.mock.calls[0][1].body)).texts).toEqual(['Label 0'])
})

it('does not cache an incomplete, offline, cancelled or failed translation', async () => {
  const translateRecap = await freshTranslator()
  translator()
  await translateRecap(preview, 'desk', 'sa-IN', signal)
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const result = { ...preview, stats: [['1', 'Uncached label']] }
  for (const response of [new Response(null, { status: 500 }), Response.json({ texts: [] }),
    Response.json({ texts: ['A'], fallback: true }), Response.json({ texts: [2] })]) {
    fetcher.mockResolvedValueOnce(response)
    await expect(translateRecap(result, 'desk', 'sa-IN', signal)).rejects.toThrow()
  }
  expect(fetcher).toHaveBeenCalledTimes(4)
  const controller = new AbortController()
  fetcher.mockImplementationOnce(async () => {
    controller.abort()
    return Response.json({ texts: ['A'] })
  })
  await expect(translateRecap(result, 'desk', 'sa-IN', controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
  const retry = translator()
  await translateRecap(result, 'desk', 'sa-IN', signal)
  expect(retry).toHaveBeenCalledOnce()
})

it.each(documentCodes.filter(code => code !== 'en-IN'))('sends unambiguous health-note wording to %s', async target => {
  const fetcher = service()
  const texts = ['Comfort note', 'Clear note', 'Comfort preferences only, not a medical assessment.']
  const expected = [
    'Note about pain or injury', 'Remove this note',
    'These are only adjustments for pain or injury. This is not a medical assessment.',
  ]
  const batch = await request({ texts, source_language_code: 'en-IN', target_language_code: target })
  expect((await batch.json()).texts).toEqual(expected.map((text, i) => i === 0 ? 'Translated ' + text : text))
  const single = await request({ texts: [texts[0]], source_language_code: 'en-IN', target_language_code: target })
  expect((await single.json()).texts).toEqual(['Translated ' + expected[0]])
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('preserves the original English comfort wording when translating to English or falling back', async () => {
  const fetcher = service()
  const texts = ['Comfort note']
  const same = await request({ texts, source_language_code: 'en-IN', target_language_code: 'en-IN' })
  expect((await same.json()).texts).toEqual(texts)
  fetcher.mockResolvedValue(new Response(null, { status: 503 }))
  const failed = await request({ texts, source_language_code: 'en-IN', target_language_code: 'te-IN' })
  expect(await failed.json()).toMatchObject({ texts, fallback: true })
  fetcher.mockClear()
  fetcher.mockImplementation(async (_url: string, init: RequestInit) =>
    Response.json({ translated_text: JSON.parse(String(init.body)).input }))
  await request({ texts, source_language_code: 'hi-IN', target_language_code: 'te-IN' })
  expect(JSON.parse(String(fetcher.mock.calls[0][1].body)).input).toBe('Comfort note')
})
