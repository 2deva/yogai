import { createStore } from 'zustand/vanilla'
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
