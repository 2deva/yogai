import { afterEach, expect, it, vi } from 'vitest'
import { documentLanguages, type DocumentLanguage } from '../src/engine/noteTypes'
import {
  cachedHomeTranslation, homeDirection, readHomeLanguage, saveHomeLanguage, translateHome,
} from '../src/homeTranslation'

afterEach(() => vi.unstubAllGlobals())

const signal = new AbortController().signal

function storage() {
  const values = new Map<string, string>()
  const getItem = vi.fn((key: string) => values.get(key) ?? null)
  const setItem = vi.fn((key: string, value: string) => { values.set(key, value) })
  vi.stubGlobal('localStorage', { getItem, setItem })
  return { values, getItem, setItem }
}

function translator() {
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const { texts, target_language_code } = JSON.parse(String(init.body))
    return Response.json({
      texts: texts.map((text: string) => target_language_code + ' ' + text),
      target_language_code, fallback: false,
    })
  })
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

it('supports all 23 display languages, persists the selection and uses right-to-left layout for three', async () => {
  const { values } = storage()
  const fetcher = translator()
  expect(readHomeLanguage()).toBe('en-IN')
  const codes = Object.keys(documentLanguages) as DocumentLanguage[]
  expect(codes).toHaveLength(23)
  for (const code of codes) {
    saveHomeLanguage(code)
    expect(readHomeLanguage()).toBe(code)
    expect(values.get('yogai-home-language')).toBe(code)
    expect(homeDirection(code)).toBe(['ur-IN', 'ks-IN', 'sd-IN'].includes(code) ? 'rtl' : 'ltr')
    const copy = await translateHome(['Seated'], code, signal)
    expect(copy.get('Seated')).toBe(code === 'en-IN' ? undefined : code + ' Seated')
  }
  expect(fetcher).toHaveBeenCalledTimes(22)
  for (const invalid of ['unknown', 'constructor', 'fr-FR']) {
    values.set('yogai-home-language', invalid)
    expect(readHomeLanguage()).toBe('en-IN')
  }
})

it('translates each distinct line once, in ordered batches of at most 16, and skips English', async () => {
  const { setItem } = storage()
  const fetcher = translator()
  const lines = Array.from({ length: 34 }, (_, i) => 'Line ' + i)
  expect(await translateHome(lines, 'en-IN', signal)).toEqual(new Map())
  expect(fetcher).not.toHaveBeenCalled()
  const result = await translateHome([...lines, lines[0]], 'od-IN', signal)
  expect(fetcher).toHaveBeenCalledTimes(3)
  fetcher.mock.calls.forEach(([url, init], i) => {
    expect(url).toBe('/api/translate')
    expect(init.method).toBe('POST')
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(String(init.body))).toEqual({
      texts: lines.slice(i * 16, (i + 1) * 16), source_language_code: 'en-IN', target_language_code: 'od-IN',
    })
  })
  expect(result).toEqual(new Map(lines.map(line => [line, 'od-IN ' + line])))
  expect(setItem).toHaveBeenCalledOnce()
})

it('restores complete translations from memory and storage, invalidating them for changed copy or language', async () => {
  const { values, getItem } = storage()
  const fetcher = translator()
  const source = ['Guided flows', 'Seated']
  const first = await translateHome(source, 'ne-IN', signal)
  getItem.mockClear()
  expect(await translateHome(source, 'ne-IN', signal)).toBe(first)
  expect(getItem).not.toHaveBeenCalled()
  vi.resetModules()
  const reloaded = await import('../src/homeTranslation')
  expect(reloaded.cachedHomeTranslation(source, 'ne-IN')).toEqual(first)
  expect(getItem).toHaveBeenCalledOnce()
  expect(fetcher).toHaveBeenCalledOnce()
  await reloaded.translateHome(['Guided flows', 'Standing'], 'ne-IN', signal)
  await reloaded.translateHome(source, 'hi-IN', signal)
  expect(fetcher).toHaveBeenCalledTimes(3)
  expect(values.size).toBe(3)
})

it('ignores invalid storage entries and keeps working if storage is blocked', async () => {
  const { getItem, setItem } = storage()
  const fetcher = translator()
  const source = ['Standing', 'Quick practice']
  getItem.mockReturnValueOnce('{').mockReturnValueOnce('["A"]').mockReturnValueOnce('["A", " "]')
  for (let i = 0; i < 3; i++) expect(cachedHomeTranslation(source, 'sd-IN')).toBeUndefined()
  getItem.mockImplementation(() => { throw Error() })
  setItem.mockImplementation(() => { throw Error() })
  expect(readHomeLanguage()).toBe('en-IN')
  saveHomeLanguage('sd-IN')
  const result = await translateHome(source, 'sd-IN', signal)
  expect(result.get('Standing')).toBe('sd-IN Standing')
  expect(cachedHomeTranslation(source, 'sd-IN')).toBe(result)
  expect(fetcher).toHaveBeenCalledOnce()
})

it('never caches failed, partial, misdirected or fallback results, even after an earlier batch succeeded', async () => {
  const { setItem } = storage()
  const fetcher = translator()
  const lines = Array.from({ length: 17 }, (_, i) => 'Line ' + i)
  const valid = { target_language_code: 'sat-IN', fallback: false, texts: ['A'] }
  for (const reply of [
    new Response(null, { status: 503 }), Response.json({ ...valid, fallback: true }),
    Response.json({ ...valid, texts: [] }), Response.json({ ...valid, texts: [' '] }),
    Response.json({ ...valid, texts: [7] }), Response.json({ ...valid, target_language_code: 'bn-IN' }),
  ]) {
    fetcher.mockResolvedValueOnce(Response.json({ ...valid, texts: lines.slice(0, 16) }))
      .mockResolvedValueOnce(reply)
    await expect(translateHome(lines, 'sat-IN', signal)).rejects.toThrow()
    expect(cachedHomeTranslation(lines, 'sat-IN')).toBeUndefined()
  }
  fetcher.mockRejectedValueOnce(Error('Offline'))
  await expect(translateHome(lines, 'sat-IN', signal)).rejects.toThrow('Offline')
  expect(setItem).not.toHaveBeenCalled()
  fetcher.mockClear()
  await translateHome(lines, 'sat-IN', signal)
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(setItem).toHaveBeenCalledOnce()
})

it('rejects a stale reply even when the network finishes after a newer selection', async () => {
  const { setItem } = storage()
  const fetcher = translator()
  const source = ['Try demo']
  let finish!: (response: Response) => void
  fetcher.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const previous = new AbortController()
  const stale = translateHome(source, 'hi-IN', previous.signal)
  previous.abort()
  const current = await translateHome(source, 'ur-IN', signal)
  finish(Response.json({ texts: ['अभ्यास'], target_language_code: 'hi-IN', fallback: false }))
  await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
  expect(cachedHomeTranslation(source, 'hi-IN')).toBeUndefined()
  expect(cachedHomeTranslation(source, 'ur-IN')).toBe(current)
  expect(setItem).toHaveBeenCalledOnce()
})

it('ignores translations cached before the comfort-note wording changed', async () => {
  const { values } = storage()
  const fetcher = translator()
  const source = ['Comfort note']
  let hash = 2166136261
  for (const char of JSON.stringify(source)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  values.set('yogai-home-te-IN-' + (hash >>> 0).toString(36), JSON.stringify(['ఓదార్పు సందేశం']))
  saveHomeLanguage('te-IN')
  expect(cachedHomeTranslation(source, 'te-IN')).toBeUndefined()
  await translateHome(source, 'te-IN', signal)
  expect(fetcher).toHaveBeenCalledOnce()
  expect([...values.keys()].some(key => key.startsWith('yogai-home-v2-te-IN-'))).toBe(true)
  expect(readHomeLanguage()).toBe('te-IN')
})
