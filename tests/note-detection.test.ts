import { expect, it } from 'vitest'
import { extractComfortResult } from '../api/vision'
import { noteLanguage } from '../server/noteLanguage'

it.each([undefined, 'unknown', 'auto'])('keeps a Hindi back note and summary on upload with hint %s', hint => {
  const note = 'पीठ दर्द। आगे झुकना निषेध है।'
  const summary = 'पीठ के लिए हल्के अभ्यास करें।'
  const proposal = { guardrails: ['back-gentle'], language_code: 'hi-IN' }
  expect(extractComfortResult(note, { ...proposal, summary }, hint)).toMatchObject({
    outcome: 'restrictions', guardrails: ['back-gentle'], summary,
  })
  const hindi = noteLanguage(note, 'hi-IN').fallback('restrictions')
  expect(extractComfortResult(note, proposal, hint).summary).toBe(hindi)
  expect(extractComfortResult(note, { ...proposal, summary: 'अभ्यासः परिवर्तितः।' }, hint).summary).toBe(hindi)
  expect(noteLanguage(note, hint).fallback('restrictions')).toBe(hindi)
})

it.each([
  ['निषेध', 'mr-IN'],
  ['निषेध', 'ne-IN'],
  ['खांदा खांदा', 'hi-IN'],
  ['जानु', 'mai-IN'],
  ['घुटने', 'doi-IN'],
  ['खौ', 'kok-IN'],
  ['ठेहुन', 'brx-IN'],
  ['आसा। घुटने।', 'hi-IN'],
  ['আঁঠু', 'bn-IN'],
  ['হাঁটু', 'as-IN'],
  ['زٲنگہِ', 'ur-IN'],
  ['نوٽ', 'ks-IN'],
  ['زٲنگہِ', 'sd-IN'],
  ['Knee dard hai', 'ur-IN'],
  ['Vedana uni jaisar gudghe chad vakay nakat.', 'kok-IN'],
  ['Jab tak dard khatam nahin hota ghutne zyada na morein.', 'ur-IN'],
  ['Ghutne GHUTNE ghutne', 'ur-IN'],
  ['Knee mein dard', 'hi-IN'],
])('keeps the detected language for weak or competing clues in %s (%s)', (text, detected) => {
  const source = noteLanguage(text, 'auto')
  const expected = noteLanguage(text, detected)
  expect(source.fallback('uncertain', detected)).toBe(expected.fallback('uncertain'))
  expect(source.matches(text, detected)).toBe(true)
})

it.each(['Avoid deep squats.', 'Keep it gentle.', 'Practice slowly.'])(
  'rejects a short English instruction in a transliterated summary (%s)', summary => {
    const document = noteLanguage('Vedana uni jaisar gudghe chad vakay nakat.', 'auto')
    expect(document.matches(summary, 'kok-IN')).toBe(false)
  },
)

it.each([
  ['जानुशूलम् अस्ति।', 'sa-IN', 'hi-IN'],
  ['गुडघ्यात वेदना आहे.', 'mr-IN', 'hi-IN'],
  ['घुँडामा दुखाइ छैन।', 'ne-IN', 'mr-IN'],
  ['আঁঠুত বিষ আছে।', 'as-IN', 'bn-IN'],
  ['হাঁটুতে ব্যথা আছে।', 'bn-IN', 'as-IN'],
  ['گوڏي ۾ سور آهي.', 'sd-IN', 'ur-IN'],
  ['گھٹنے میں درد ہے۔', 'ur-IN', 'ks-IN'],
  ['Ghutne mein dard hai.', 'hi-IN', 'en-IN'],
  ['Avoid deep knee bends.', 'en-IN', 'hi-IN'],
])('uses strong source evidence in %s to select %s over %s', (text, actual, detected) => {
  const correct = noteLanguage(text, actual).fallback('restrictions')
  expect(noteLanguage(text, 'auto').fallback('restrictions', detected)).toBe(correct)
})
