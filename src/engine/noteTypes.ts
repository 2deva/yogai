import { languages, type Language } from '../catalog.js'

export type DocumentLanguage = Exclude<Language, 'unknown'> |
  'as-IN' | 'brx-IN' | 'doi-IN' | 'kok-IN' | 'ks-IN' | 'mai-IN' |
  'mni-IN' | 'ne-IN' | 'sa-IN' | 'sat-IN' | 'sd-IN' | 'ur-IN'

const { unknown, ...voiceLanguages } = languages
export const documentLanguages = {
  ...voiceLanguages, 'as-IN': 'অসমীয়া', 'brx-IN': 'बड़ो', 'doi-IN': 'डोगरी', 'kok-IN': 'कोंकणी',
  'ks-IN': 'کٲشُر', 'mai-IN': 'मैथिली', 'mni-IN': 'ꯃꯤꯇꯩꯂꯣꯟ', 'ne-IN': 'नेपाली', 'sa-IN': 'संस्कृतम्',
  'sat-IN': 'ᱥᱟᱱᱛᱟᱲᱤ', 'sd-IN': 'سنڌي', 'ur-IN': 'اردو',
} satisfies Record<DocumentLanguage, string>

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
