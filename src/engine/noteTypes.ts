import type { Language } from '../catalog'

export type DocumentLanguage = Exclude<Language, 'unknown'> |
  'as-IN' | 'brx-IN' | 'doi-IN' | 'kok-IN' | 'ks-IN' | 'mai-IN' |
  'mni-IN' | 'ne-IN' | 'sa-IN' | 'sat-IN' | 'sd-IN' | 'ur-IN'

export const legacyTags = {
  'knee-gentle': 'gentle_knees',
  'back-gentle': 'gentle_back',
  'shoulder-gentle': 'gentle_shoulders',
  'balance-support': 'no_balance_holds',
}

export type ScanOutcome = 'restrictions' | 'none' | 'unrelated' | 'uncertain'
export type NoteScanResult = {
  outcome?: ScanOutcome
  guardrails: string[]
  tags: string[]
  summary: string
  disclaimer: string
}
