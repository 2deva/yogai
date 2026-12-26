import { expect, it } from 'vitest'
import { documentLanguage, extractComfortResult, looksMedical } from '../api/vision'

const sources: [string, string, RegExp][] = [
  ['en-IN', 'Knee pain', /\p{Script=Latin}/u],
  ['hi-IN', 'घुटने में दर्द', /\p{Script=Devanagari}/u],
  ['bn-IN', 'হাঁটুতে ব্যথা', /\p{Script=Bengali}/u],
  ['gu-IN', 'ઘૂંટણનો દુખાવો', /\p{Script=Gujarati}/u],
  ['kn-IN', 'ಮೊಣಕಾಲು ನೋವು', /\p{Script=Kannada}/u],
  ['ml-IN', 'കാൽമുട്ട് വേദന', /\p{Script=Malayalam}/u],
  ['mr-IN', 'गुडघा दुखणे', /\p{Script=Devanagari}/u],
  ['od-IN', 'ଆଣ୍ଠୁ ଯନ୍ତ୍ରଣା', /\p{Script=Oriya}/u],
  ['pa-IN', 'ਗੋਡੇ ਵਿੱਚ ਦਰਦ', /\p{Script=Gurmukhi}/u],
  ['ta-IN', 'முழங்கால் வலி', /\p{Script=Tamil}/u],
  ['te-IN', 'మోకాలి నొప్పి', /\p{Script=Telugu}/u],
  ['as-IN', 'আঁঠুত বিষ', /\p{Script=Bengali}/u],
  ['brx-IN', 'सावस्रिनि नट', /\p{Script=Devanagari}/u],
  ['doi-IN', 'गोडे च दर्द', /\p{Script=Devanagari}/u],
  ['kok-IN', 'गुडघ्यांत वेदना', /\p{Script=Devanagari}/u],
  ['ks-IN', 'زٲنگہِ درد', /\p{Script=Arabic}/u],
  ['mai-IN', 'ठेहुन मे दरद', /\p{Script=Devanagari}/u],
  ['mni-IN', 'ꯗꯥꯛꯇꯔ ꯂꯥꯏꯌꯦꯡ ꯅꯥꯕ', /\p{Script=Meetei_Mayek}/u],
  ['ne-IN', 'घुँडा दुखाइ', /\p{Script=Devanagari}/u],
  ['sa-IN', 'जानुशूलम्', /\p{Script=Devanagari}/u],
  ['sat-IN', 'ᱦᱟᱹᱥᱩ ᱰᱟᱠᱛᱚᱨ', /\p{Script=Ol_Chiki}/u],
  ['sd-IN', 'گوڏي ۾ سور', /\p{Script=Arabic}/u],
  ['ur-IN', 'گھٹنے کا درد', /\p{Script=Arabic}/u],
]

it.each(sources)('accepts %s and localizes each fallback when the medical flag is omitted', (code, note, script) => {
  expect(documentLanguage(code)).toBe(code)
  expect(looksMedical(note)).toBe(true)
  const restrictions = extractComfortResult(note, { guardrails: ['knee-gentle'], language_code: code })
  const none = extractComfortResult(note, { outcome: 'none', guardrails: [] }, code)
  const unrelated = extractComfortResult(note, { is_medical_note: false, guardrails: [] }, code)
  const uncertain = extractComfortResult(note, { outcome: 'uncertain' }, code)
  expect(restrictions.guardrails).toEqual(['knee-gentle'])
  expect([restrictions.outcome, none.outcome, unrelated.outcome, uncertain.outcome])
    .toEqual(['restrictions', 'none', 'unrelated', 'uncertain'])
  for (const result of [restrictions, none, unrelated, uncertain]) {
    expect(result.summary).toMatch(script)
    if (code !== 'en-IN') expect(result.summary).not.toMatch(/[a-z]/i)
  }
})

it.each(['shoulder-gentle.', '**shoulder-gentle**।', '(`shoulder-gentle`)!', '_gentle_shoulders_'])(
  'recovers the additional restriction in %s and avoids displaying IDs',
  summary => {
    const result = extractComfortResult('முழங்கால் வலி, தோள் வலி', {
      guardrails: ['knee-gentle'], summary,
    })
    expect(result).toMatchObject({
      outcome: 'restrictions',
      guardrails: ['knee-gentle', 'shoulder-gentle'],
      tags: ['gentle_knees', 'gentle_shoulders'],
    })
    expect(result.summary).toMatch(/\p{Script=Tamil}/u)
    expect(result.summary).not.toMatch(/shoulder/i)
  },
)

it('never infers a restriction from part of a longer word or a contradictory outcome', () => {
  for (const result of [
    { guardrails: [], summary: 'no-shoulder-gentle' },
    { guardrails: ['balance-support'], outcome: 'uncertain' },
    { guardrails: ['balance-support'], outcome: 'none' },
    { guardrails: 'balance-support' },
    { guardrails: [], is_medical_note: true },
    { guardrails: [], outcome: 'restrictions' },
    { guardrails: [], outcome: 'none', tags: ['invented'] },
  ]) expect(extractComfortResult('Clinic advice', result)).toMatchObject({ outcome: 'uncertain', guardrails: [] })
})
