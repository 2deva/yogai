import { readdirSync, readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { documentLanguages, type DocumentLanguage } from '../src/engine/noteTypes'
import { homeCopy, homeSources } from '../src/homeCopy'
import { cachedHomeTranslation, translateHome } from '../src/homeTranslation'

afterEach(() => vi.unstubAllGlobals())

const signal = new AbortController().signal
const codes = (Object.keys(documentLanguages) as DocumentLanguage[]).filter(code => code !== 'en-IN')
const folder = new URL('../src/home-translations/', import.meta.url)

function storage() {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
  })
}

function offline() {
  const fetcher = vi.fn(async () => { throw Error('offline') })
  vi.stubGlobal('fetch', fetcher)
  return fetcher
}

function hash(lines: string[]) {
  const source = JSON.stringify(lines)
  let value = 2166136261
  for (let i = 0; i < source.length; i++) value = Math.imul(value ^ source.charCodeAt(i), 16777619)
  return (value >>> 0).toString(36)
}

it('ships one bundled Home translation for each of the 22 non-English screen languages', () => {
  expect(codes).toHaveLength(22)
  expect(readdirSync(folder).sort()).toEqual(codes.map(code => code + '.json').sort())
})

it.each(codes)('switches Home to %s instantly from the bundle, with every line translated', async code => {
  storage()
  const fetcher = offline()
  const bundle = JSON.parse(readFileSync(new URL(code + '.json', folder), 'utf8'))
  const lines = [...new Set(homeSources(code))]
  expect(bundle.version).toBe('yogai-home-v2')
  expect(bundle.sources).toEqual(lines)
  expect(bundle.hash).toBe(hash(lines))
  expect(bundle.texts).toHaveLength(lines.length)
  lines.forEach((line, i) => {
    const text: string = bundle.texts[i]
    expect(text.trim(), line).not.toBe('')
    expect(text.trim(), line).not.toBe(line.trim())
    // No English words, abbreviations or roman numerals left untranslated.
    expect(text, line).not.toMatch(/[A-Za-z]/)
  })

  const translated = await translateHome(homeSources(code), code, signal)
  expect(fetcher).not.toHaveBeenCalled()
  lines.forEach((line, i) => expect(translated.get(line)).toBe(bundle.texts[i]))
  expect(cachedHomeTranslation(homeSources(code), code)).toBe(translated)
})

it.each(codes)('keeps the pain-or-injury wording for the comfort note label in %s', code => {
  const bundle = JSON.parse(readFileSync(new URL(code + '.json', folder), 'utf8'))
  const label: string = bundle.texts[bundle.sources.indexOf(homeCopy.comfort)]
  expect(label).toBeTruthy()
  // Sympathy-message wording seen before the fix.
  expect(label).not.toMatch(/ఓదార్పు|सांत्वना|सान्त्वना|ஆறுதல்/)
})

it('falls back to live translation when the page copy is not the bundled copy', async () => {
  storage()
  const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
    const { texts, target_language_code } = JSON.parse(String(init.body))
    return Response.json({ texts: texts.map((text: string) => 'live ' + text), target_language_code, fallback: false })
  })
  vi.stubGlobal('fetch', fetcher)
  const changed = [...homeSources('te-IN'), 'A new line added later']
  const translated = await translateHome(changed, 'te-IN', signal)
  expect(fetcher).toHaveBeenCalled()
  expect(translated.get('A new line added later')).toBe('live A new line added later')
})
