import { documentLanguages, type DocumentLanguage } from './engine/noteTypes'

export { recapDirection as homeDirection } from './recapTranslation'

const languageKey = 'yogai-home-language'
const memory = new Map<string, ReadonlyMap<string, string>>()
const english: ReadonlyMap<string, string> = new Map()

export function readHomeLanguage(): DocumentLanguage {
  try {
    const saved = localStorage.getItem(languageKey)
    if (saved && Object.hasOwn(documentLanguages, saved)) return saved as DocumentLanguage
  } catch {
    // Storage may be disabled.
  }
  return 'en-IN'
}

export function saveHomeLanguage(target: DocumentLanguage) {
  try {
    localStorage.setItem(languageKey, target)
  } catch {
    // The current selection still works without local storage.
  }
}

function cacheKey(lines: string[], target: DocumentLanguage) {
  // Include boundaries and order because the cache stores translated lines by index.
  const source = JSON.stringify(lines)
  let hash = 2166136261
  for (let i = 0; i < source.length; i++)
    hash = Math.imul(hash ^ source.charCodeAt(i), 16777619)
  return `yogai-home-v2-${target}-${(hash >>> 0).toString(36)}`
}

function complete(texts: unknown, count: number): texts is string[] {
  return Array.isArray(texts) && texts.length === count &&
    texts.every(text => typeof text === 'string' && text.trim())
}

function remember(key: string, lines: string[], texts: string[]) {
  const translation = new Map(lines.map((line, i) => [line, texts[i]]))
  memory.set(key, translation)
  return translation
}

export function cachedHomeTranslation(source: readonly string[], target: DocumentLanguage) {
  if (target === 'en-IN') return english
  const lines = [...new Set(source)]
  const key = cacheKey(lines, target)
  const cached = memory.get(key)
  if (cached) return cached
  try {
    const texts = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (complete(texts, lines.length)) return remember(key, lines, texts)
  } catch {
    // Treat unreadable entries as cache misses.
  }
}

type BundledHome = { version: string; hash: string; sources: string[]; texts: string[] }

// Pre-translated Home copy for every non-English screen language, generated
// with Sarvam Translation. Each language loads on demand as its own chunk.
const bundledHome = import.meta.glob<BundledHome>('./home-translations/*.json', { import: 'default' })

async function bundledTranslation(lines: string[], target: DocumentLanguage, key: string) {
  const load = bundledHome[`./home-translations/${target}.json`]
  if (!load) return
  try {
    const bundle = await load()
    if (bundle.version !== 'yogai-home-v2' || !key.endsWith(`-${target}-${bundle.hash}`) ||
        !Array.isArray(bundle.sources) || bundle.sources.length !== lines.length ||
        !bundle.sources.every((line, i) => line === lines[i]) || !complete(bundle.texts, lines.length))
      return
    return bundle.texts
  } catch {
    // A missing chunk falls back to live translation.
  }
}

export async function translateHome(source: readonly string[], target: DocumentLanguage, signal: AbortSignal) {
  signal.throwIfAborted()
  const cached = cachedHomeTranslation(source, target)
  if (cached) return cached

  const lines = [...new Set(source)]
  // Only the full Home dictionary is bundled. Smaller requests, such as a
  // recap line, go straight to the live service without an extra await.
  const bundled = lines.length >= 81 ? await bundledTranslation(lines, target, cacheKey(lines, target)) : undefined
  signal.throwIfAborted()
  if (bundled) {
    const key = cacheKey(lines, target)
    try {
      localStorage.setItem(key, JSON.stringify(bundled))
    } catch {
      // The in-memory cache also works when storage is blocked or full.
    }
    return remember(key, lines, bundled)
  }
  const translated: string[] = []
  // Each batch already runs up to 16 translations in parallel on the server.
  for (let i = 0; i < lines.length; i += 16) {
    const texts = lines.slice(i, i + 16)
    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts, source_language_code: 'en-IN', target_language_code: target }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
    })
    if (!response.ok) throw Error('Translation unavailable')
    const data = await response.json()
    signal.throwIfAborted()
    if (data?.fallback !== false || data.target_language_code !== target || !complete(data.texts, texts.length))
      throw Error('Incomplete translation')
    translated.push(...data.texts)
  }

  const key = cacheKey(lines, target)
  try {
    localStorage.setItem(key, JSON.stringify(translated))
  } catch {
    // The in-memory cache also works when storage is blocked or full.
  }
  return remember(key, lines, translated)
}
