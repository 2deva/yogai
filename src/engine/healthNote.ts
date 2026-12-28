import { createStore } from 'zustand/vanilla'
import { vision } from '../voice/sarvamClient'
import { preferences, preferencesFromScan, savePreferences } from './guardrails'
import type { DocumentLanguage } from './noteTypes'

export const noteScan = createStore(() => ({ reading: false, status: '' }))

async function sampleNote() {
  const response = await fetch('/samples/hindi-physio-note.png')
  if (!response.ok) throw Error('Sample unavailable')
  const image = await response.blob()
  if (image.type !== 'image/png') throw Error('Sample unavailable')
  return new File([image], 'hindi-physio-note.png', { type: image.type })
}

// The scan can finish after the user has already started practice.
export async function readNote(file?: File) {
  if (noteScan.getState().reading) return
  if (file && file.size > 8 * 1024 * 1024) {
    noteScan.setState({ status: 'Choose a file up to 8 MB.' })
    return
  }
  // The voice selection says nothing about the language of an upload.
  return scan(file ? 'Reading note…' : 'Reading sample…', async () =>
    vision(file ?? await sampleNote(), file ? 'unknown' : 'hi-IN'))
}

export async function readSpokenNote(text: string, language: DocumentLanguage | 'auto' = 'auto') {
  if (!text.trim()) return
  return scan('Reading note…', () => vision(text.trim(), language))
}

async function scan(status: string, read: () => ReturnType<typeof vision>) {
  if (noteScan.getState().reading) return
  noteScan.setState({ reading: true, status })
  try {
    const result = await read()
    if (result.offline) throw Error('Vision unavailable')
    const next = preferencesFromScan(result, preferences.getState().guardrails)
    if (next) {
      savePreferences(next)
      noteScan.setState({ status: '' })
    } else {
      const message = result.outcome && result.outcome !== 'restrictions' &&
        typeof result.summary === 'string' && result.summary.trim()
      noteScan.setState({ status: (message || 'No confirmed adjustments.') + ' Preferences unchanged.' })
    }
  } catch {
    noteScan.setState({ status: 'Note analysis unavailable. Preferences unchanged.' })
  } finally {
    noteScan.setState({ reading: false })
  }
}
