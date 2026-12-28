import { findFlow, languages, poses, type FlowId, type Language } from './catalog'
import { poseName } from './engine/guidedLines'
import type { DocumentLanguage } from './engine/noteTypes'
import { flowLabel, nextFlowLabel } from './engine/scripts/flows'
import { practiceHighlight, type RecapSummary } from './practiceHistory'

const previewLabel = 'Guided preview · Camera off'

export function recapDirection(target: DocumentLanguage) {
  return target === 'ur-IN' || target === 'ks-IN' || target === 'sd-IN' ? 'rtl' : 'ltr'
}

function hasLocalCopy(target: DocumentLanguage): target is Exclude<Language, 'unknown'> {
  return Object.hasOwn(languages, target)
}

function recapDate(value: string, language: Exclude<Language, 'unknown'>) {
  // Older history entries contain a formatted English date instead of a timestamp.
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(language === 'od-IN' ? 'or-IN' : language, {
    day: 'numeric', month: 'long', year: /\d{4}/.test(value) ? 'numeric' : undefined,
  })
}

export function recapText(result: RecapSummary, next: FlowId, target: DocumentLanguage) {
  const language = hasLocalCopy(target) ? target : 'en-IN'
  const flow = result.flowId ?? result.flow
  // Keep personal routine names on the device, in their original language.
  const pose = poses.find(pose => pose.name === flow)
  const name = pose ? poseName(pose.slug, language)
    : flow && findFlow(flow) ? flowLabel(flow, language) : undefined
  return {
    customName: name ? undefined : flow,
    headline: result.simulated ? 'Preview complete.' : 'Practice complete.',
    subtitle: [name, result.simulated && previewLabel, recapDate(result.date, language)].filter(Boolean).join(' · '),
    stats: result.stats,
    highlight: result.simulated ? undefined : practiceHighlight(result.poseMetrics, language),
    nextLabel: nextFlowLabel(language),
    nextName: flowLabel(next, language),
    shareLabel: 'Share / Save card',
    homeLabel: 'Back to practice',
  }
}

export type RecapText = ReturnType<typeof recapText>

// Cache only translated lines. Measurements and custom names belong to the
// current session, even when two sessions need exactly the same labels.
const cache = new Map<string, string>()
const maxLines = 256

async function translatedLines(source: string[], target: DocumentLanguage, signal: AbortSignal) {
  signal.throwIfAborted()
  const key = (line: string) => target + ':' + line
  const lines = new Map<string, string>()
  const texts: string[] = []
  for (const line of new Set(source)) {
    const cached = cache.get(key(line))
    if (cached) lines.set(line, cached)
    else if (line) texts.push(line)
  }
  if (texts.length) {
    const response = await fetch('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texts, source_language_code: 'en-IN', target_language_code: target }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    })
    if (!response.ok) throw Error('Translation unavailable')
    const data = await response.json()
    signal.throwIfAborted()
    if (data?.fallback || !Array.isArray(data?.texts) || data.texts.length !== texts.length ||
        !data.texts.every((text: unknown) => typeof text === 'string' && text.trim()))
      throw Error('Incomplete translation')

    texts.forEach((line, i) => {
      lines.set(line, data.texts[i])
      cache.set(key(line), data.texts[i])
      if (cache.size > maxLines) cache.delete(cache.keys().next().value!)
    })
  }
  return (line: string) => lines.get(line) ?? line
}

export async function translateRecap(result: RecapSummary, next: FlowId, target: DocumentLanguage, signal: AbortSignal) {
  const copy = recapText(result, next, target)
  if (target === 'en-IN') return copy
  const local = hasLocalCopy(target)
  const texts = [copy.headline, ...copy.stats.map(([, label]) => label), copy.shareLabel, copy.homeLabel]
  if (!local) {
    texts.push(copy.subtitle, copy.nextLabel, copy.nextName)
    if (copy.highlight) texts.push(copy.highlight)
  } else if (result.simulated) texts.push(previewLabel)

  const translate = await translatedLines(texts, target, signal)
  return {
    ...copy,
    headline: translate(copy.headline),
    subtitle: local ? copy.subtitle.replace(previewLabel, translate) : translate(copy.subtitle),
    stats: copy.stats.map(([value, label]) => [value, translate(label)]),
    highlight: local || !copy.highlight ? copy.highlight : translate(copy.highlight),
    nextLabel: local ? copy.nextLabel : translate(copy.nextLabel),
    nextName: local ? copy.nextName : translate(copy.nextName),
    shareLabel: translate(copy.shareLabel),
    homeLabel: translate(copy.homeLabel),
  }
}
