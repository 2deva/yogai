import type { Language } from '../catalog'

const scripts = {
  'hi-IN': /\p{Script=Devanagari}/u,
  'te-IN': /\p{Script=Telugu}/u,
  'ta-IN': /\p{Script=Tamil}/u,
  'kn-IN': /\p{Script=Kannada}/u,
  'ml-IN': /\p{Script=Malayalam}/u,
  'bn-IN': /\p{Script=Bengali}/u,
  'gu-IN': /\p{Script=Gujarati}/u,
  'pa-IN': /\p{Script=Gurmukhi}/u,
  'od-IN': /\p{Script=Oriya}/u,
} satisfies Record<Exclude<Language, 'unknown' | 'en-IN' | 'mr-IN'>, RegExp>

// A number alone gives no language hint. Leave mixed scripts to the
// caller's preference, and keep Marathi for shared Devanagari vocabulary.
export function nativeVoiceLanguage(text: string, preference: Language) {
  const letters = text.replace(/\P{L}/gu, '')
  const matches = (Object.keys(scripts) as (keyof typeof scripts)[]).filter(code => scripts[code].test(letters))
  if (matches.length !== 1) return
  if (matches[0] === 'hi-IN' && (preference === 'mr-IN' ||
    (preference === 'unknown' && /किती|पुढे|कसे|घ्यावा|आहे/.test(text)))) return 'mr-IN'
  return matches[0]
}
