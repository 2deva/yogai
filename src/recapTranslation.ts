import { findFlow, poses, type FlowId, type Language } from './catalog'
import { poseName } from './engine/guidedLines'
import type { DocumentLanguage } from './engine/noteTypes'
import { flowLabel, nextFlowLabel } from './engine/scripts/flows'
import { practiceHighlight, type RecapSummary } from './practiceHistory'

export function recapText(result: RecapSummary, next: FlowId, language: Language) {
  const flow = result.flowId ?? result.flow
  // Keep personal routine names on the device, in their original language.
  const pose = poses.find(pose => pose.name === flow)
  const name = pose ? poseName(pose.slug, language)
    : flow && findFlow(flow) ? flowLabel(flow, language) : undefined
  return {
    customName: name ? undefined : flow,
    headline: result.simulated ? 'Preview complete.' : 'Practice complete.',
    subtitle: [name, result.simulated && 'Guided preview · Camera off', result.date].filter(Boolean).join(' · '),
    stats: result.stats,
    highlight: result.simulated ? undefined : practiceHighlight(result.poseMetrics, language),
    nextLabel: nextFlowLabel(language),
    nextName: flowLabel(next, language),
  }
}

export type RecapText = ReturnType<typeof recapText>

// Translate from a consistent source even if the voice changed mid-practice.
// Translate metric labels separately and keep the measured values unchanged.
export async function translateRecap(english: RecapText, target: DocumentLanguage, signal: AbortSignal) {
  const texts = [
    english.headline, english.subtitle, english.nextLabel, english.nextName,
    ...english.stats.map(([, label]) => label),
    ...(english.highlight ? [english.highlight] : []),
  ]
  const response = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ texts, source_language_code: 'en-IN', target_language_code: target }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  })
  if (!response.ok) throw Error('Translation unavailable')
  const data = await response.json()
  if (data?.fallback || !Array.isArray(data?.texts) || data.texts.length !== texts.length ||
      !data.texts.every((text: unknown) => typeof text === 'string' && text.trim()))
    throw Error('Incomplete translation')

  const [headline, subtitle, nextLabel, nextName, ...lines]: string[] = data.texts
  return {
    customName: english.customName,
    headline, subtitle, nextLabel, nextName,
    stats: english.stats.map(([value], i) => [value, lines[i]]),
    highlight: english.highlight ? lines.at(-1) : undefined,
  }
}
