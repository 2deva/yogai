import { createStore } from 'zustand/vanilla'
import { legacyTags, type NoteScanResult } from './noteTypes'
const key = 'yogai-guardrails'
const empty = { guardrails: [] as string[], summary: '', disclaimer: '' }
function load() {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (
      Array.isArray(data?.guardrails) &&
      data.guardrails.every((k: unknown) => typeof k === 'string') &&
      typeof data.summary === 'string' &&
      typeof data.disclaimer === 'string'
    )
      return data as typeof empty
  } catch {
    /* storage unavailable */
  }
  return empty
}
export const preferences = createStore(load)
export function savePreferences({ guardrails, summary, disclaimer } = empty) {
  const next = { guardrails, summary, disclaimer }
  preferences.setState(next)
  try {
    if (summary || guardrails.length)
      localStorage.setItem(key, JSON.stringify(next))
    else localStorage.removeItem(key)
  } catch {
    /* retain in memory */
  }
}

export function removePreference(id: string) {
  const saved = preferences.getState()
  if (!saved.guardrails.includes(id)) return
  const guardrails = saved.guardrails.filter(item => item !== id)
  // The scan summary may describe the removed preference.
  savePreferences(guardrails.length ? { ...saved, guardrails, summary: '' } : empty)
}

// Older responses have no outcome. Only accept a complete, non-empty list of
// known restrictions. Clearing protection is always an explicit user action.
export function preferencesFromScan(
  { outcome, guardrails, summary, disclaimer }: NoteScanResult,
  saved: readonly string[] = preferences.getState().guardrails,
) {
  if ((outcome !== undefined && outcome !== 'restrictions') ||
      !Array.isArray(guardrails) || !guardrails.length ||
      !guardrails.every(id => typeof id === 'string' && Object.hasOwn(legacyTags, id)) ||
      typeof summary !== 'string' || typeof disclaimer !== 'string') return null
  return { guardrails: [...new Set([...saved, ...guardrails])], summary, disclaimer }
}
