import { documentLanguages, type DocumentLanguage } from '../src/engine/noteTypes'
import { noteLanguage } from '../server/noteLanguage'
import { afterEach, expect, it, vi } from 'vitest'
import vision, { documentLanguage, extractComfortResult, looksMedical } from '../api/vision'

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
  const none = extractComfortResult(denials[code as DocumentLanguage], { outcome: 'none', guardrails: [] }, code)
  const omitted = extractComfortResult(note, { outcome: 'none', guardrails: [] }, code)
  const unrelated = extractComfortResult(documentLanguages[code as DocumentLanguage], { is_medical_note: false, guardrails: [] }, code)
  const disputed = extractComfortResult(note, { is_medical_note: false, guardrails: [] }, code)
  const uncertain = extractComfortResult('123', { outcome: 'uncertain' }, code)
  expect(restrictions.guardrails).toEqual(['knee-gentle'])
  expect([restrictions.outcome, none.outcome, unrelated.outcome, uncertain.outcome])
    .toEqual(['restrictions', 'none', 'unrelated', 'uncertain'])
  expect(omitted.outcome).toBe(note.match(/सावस्रिनि|ꯗꯥꯛꯇꯔ|ᱰᱟᱠᱛᱚᱨ/) ? 'uncertain' : 'restrictions')
  expect(disputed.outcome).toBe(omitted.outcome === 'restrictions' ? 'uncertain' : 'unrelated')
  if (omitted.outcome === 'restrictions') expect(omitted.guardrails).toEqual(['knee-gentle'])
  for (const result of [restrictions, none, omitted, unrelated, disputed, uncertain]) {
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

const denials = {
  'en-IN': 'Patient has no knee pain and no back pain; cleared for regular yoga',
  'hi-IN': 'घुटने में कोई दर्द नहीं',
  'bn-IN': 'হাঁটুতে কোনো ব্যথা নেই',
  'gu-IN': 'ઘૂંટણમાં દુખાવો નથી',
  'kn-IN': 'ಮೊಣಕಾಲಿನಲ್ಲಿ ನೋವಿಲ್ಲ',
  'ml-IN': 'കാൽമുട്ടിൽ വേദനയില്ല',
  'mr-IN': 'गुडघ्यात वेदना नाहीत',
  'od-IN': 'ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ନାହିଁ',
  'pa-IN': 'ਗੋਡੇ ਵਿੱਚ ਕੋਈ ਦਰਦ ਨਹੀਂ',
  'ta-IN': 'முழங்காலில் வலியில்லை',
  'te-IN': 'మోకాలి నొప్పి లేదు',
  'as-IN': 'আঁঠুত বিষ নাই',
  'brx-IN': 'बेराम गैया',
  'doi-IN': 'गोडे च दर्द नेईं ऐ',
  'kok-IN': 'गुडघ्यांत वेदना ना',
  'ks-IN': 'زٲنگہِ منٛز چھُ نہٕ درد',
  'mai-IN': 'ठेहुन मे दरद नहि अछि',
  'mni-IN': 'ꯈꯨꯕꯨ ꯅꯥꯕ ꯂꯩꯇꯦ',
  'ne-IN': 'घुँडामा दुखाइ छैन',
  'sa-IN': 'जानुशूलं नास्ति',
  'sat-IN': 'ᱦᱟᱹᱥᱩ ᱵᱟᱝ ᱢᱮᱱᱟᱜᱼᱟ',
  'sd-IN': 'گوڏي ۾ سور ناهي',
  'ur-IN': 'گھٹنے میں درد نہیں ہے',
} satisfies Record<DocumentLanguage, string>

it.each(sources)('distinguishes a denial-only note from a conflicting summary in %s', (code, note, script) => {
  const denial = denials[code as DocumentLanguage]
  const result = {
    is_medical_note: true, outcome: 'restrictions', language_code: code, guardrails: ['knee-gentle'],
  }
  for (const scan of [
    extractComfortResult(denial, { ...result, guardrails: ['knee-gentle', 'back-gentle'], summary: note }),
    extractComfortResult(denial, { ...result, outcome: 'none', guardrails: [], summary: denial }),
    extractComfortResult(denial, { language_code: code, outcome: 'none', guardrails: [] }),
  ]) {
    expect(scan).toMatchObject({ outcome: 'none', guardrails: [], tags: [] })
    expect(scan.summary).toMatch(script)
  }
  const conflict = extractComfortResult(note, { ...result, summary: denial })
  expect(conflict).toMatchObject({ outcome: 'uncertain', guardrails: [], tags: [] })
  expect(conflict.summary).toMatch(script)
})

it.each([
  'No balance support needed.', 'The patient does not require knee protection.',
  'No need to avoid deep squats.', 'Shoulder precautions are not required.',
  'No overhead restrictions.', 'No lifting restrictions.', 'No deep bending restrictions.',
  'No lifting restrictions until the next visit.', 'No backache.',
  'No overhead shoulder pain.', 'No pain on overhead reach.',
  'बिना घुटने के दर्द के', 'முழங்கால் வலி இல்லாமல்', 'ઘૂંટણના દુખાવા વગર',
  'No knee pain.', 'Without knee pain.', 'Patient does not have knee pain.', 'Knee injury resolved.',
  'Shoulder pain ruled out.', 'Knee and shoulder pain ruled out.', 'घुटने और कंधे में दर्द नहीं है।',
  'No pain in the knees and shoulders.', 'No pain in knees or shoulders.',
  'No pain in knees, shoulders, or back.', 'No pain in knees, shoulders and neck.',
  'No knee pain when squatting.', 'No shoulder pain before sleep.',
  'No pain or injuries in knees and shoulders.', 'No knee pain or shoulder pain.',
  'No pain in knees or shoulders when exercising.', 'No pain in knees and shoulders on overhead reach.',
  'घुटना मोड़ने पर दर्द नहीं।',
  'Knee, shoulder and back pain ruled out.', 'No previous knee or shoulder injury.',
  'घुटने, कंधे या पीठ में दर्द नहीं है।', 'হাঁটু, কাঁধ বা পিঠে ব্যথা নেই।',
  'Ghutne aur kandhe mein dard nahi hai.', 'گھٹنوں، کندھوں یا کمر میں درد نہیں ہے۔',
  'Patient denies dizziness.', 'No shoulder precautions needed.', 'Balance support is not required.', 'Cleared for yoga.', 'No exercise restrictions.', 'No balance problems.',
  'Ghutne mein dard nahi hai', 'Mokali noppi ledu', 'Muzhangal vali illai',
  'முழங்கால் வலி இல்லை', 'घुटने में दर्द नही है', 'മുട്ടുവേദന ഇല്ല', 'ಮೊಣಕಾಲು ನೋವು ಇಲ್ಲ',
])('does not apply invented restrictions to "%s"', note => {
  const result = extractComfortResult(note, {
    is_medical_note: true, outcome: 'restrictions',
    guardrails: ['knee-gentle', 'back-gentle', 'balance-support', 'shoulder-gentle'],
  })
  expect(result).toMatchObject({ outcome: 'none', guardrails: [], tags: [] })
})

it('does not infer a need for protection from permission to move', () => {
  const result = extractComfortResult('No knee pain. Full knee bends allowed.', {
    is_medical_note: true, outcome: 'restrictions', guardrails: ['knee-gentle'],
  })
  expect(result).toMatchObject({ outcome: 'uncertain', guardrails: [], tags: [] })
})

it.each([
  ['Do not raise arms above shoulders.', 'shoulder-gentle'],
  ['No overhead movement until a shoulder tear is ruled out.', 'shoulder-gentle'],
  ['Avoid overhead lifting until shoulder injury is ruled out.', 'shoulder-gentle'],
  ['No overhead lifting pending clearance.', 'shoulder-gentle'],
  ['No overhead lifting until restrictions are lifted.', 'shoulder-gentle'],
  ['No overhead movement while a shoulder tear is being ruled out.', 'shoulder-gentle'],
  ['Until cleared, do not lift arms overhead.', 'shoulder-gentle'],
  ['Avoid deep squats until pain-free.', 'knee-gentle'],
  ['दर्द मुक्त होने तक गहरे स्क्वैट्स न करें।', 'knee-gentle'],
  ['ठीक होने तक स्क्वाट न करें।', 'knee-gentle'],
  ['Theek hone tak squat na karein.', 'knee-gentle'],
  ['Do not perform deep squats.', 'knee-gentle'],
  ['Deep squats prohibited.', 'knee-gentle'],
  ['Overhead movements prohibited.', 'shoulder-gentle'],
  ['Avoid kneeling till healed.', 'knee-gentle'],
  ['Avoid twists until cleared for regular practice.', 'back-gentle'],
  ['Use support until dizziness is ruled out.', 'balance-support'],
  ['No previous knee injury. Current knee pain.', 'knee-gentle'],
  ['Shoulder pain at rest ruled out, shoulder pain with elevation.', 'shoulder-gentle'],
  ['No prior knee pain. Current knee pain.', 'knee-gentle'],
  ['घुटने में चोट नहीं है। घुटने में दर्द है।', 'knee-gentle'],
  ['घुटने में दर्द है। पहले घुटने में कोई चोट नहीं थी।', 'knee-gentle'],
  ['Ghutne mein chot nahi hai. Ghutne mein dard hai.', 'knee-gentle'],
  ['কাঁধে আঘাত নেই। কাঁধে ব্যথা আছে।', 'shoulder-gentle'],
  ['முழங்காலில் காயம் இல்லை. முழங்காலில் வலி உள்ளது.', 'knee-gentle'],
  ['మోకాలికి గాయం లేదు. మోకాలి నొప్పి ఉంది.', 'knee-gentle'],
  ['گھٹنے میں چوٹ نہیں ہے۔ گھٹنے میں درد ہے۔', 'knee-gentle'],
  ['Do not stand without support.', 'balance-support'],
  ['बिना सहारे खड़े न हों।', 'balance-support'],
  ['Deep squats are not recommended because of knee pain.', 'knee-gentle'],
  ['No deep knee bends after this knee injury.', 'knee-gentle'],
  ['Avoid deep squats.', 'knee-gentle'],
  ['No deep squats.', 'knee-gentle'],
  ['No knee pain, but avoid deep squats.', 'knee-gentle'],
  ['No back pain, avoid deep twists.', 'back-gentle'],
  ['कंधे से ऊपर हाथ न उठाएँ।', 'shoulder-gentle'],
  ['कंधे में दर्द है इसलिए कंधे से ऊपर हाथ न उठाएँ।', 'shoulder-gentle'],
  ['हात खांद्याच्या वर उचलू नका.', 'shoulder-gentle'],
  ['முழங்காலை அதிகம் வளைக்க வேண்டாம்.', 'knee-gentle'],
  ['మోకాలు ఎక్కువగా వంచవద్దు.', 'knee-gentle'],
  ['ہاتھ کندھے سے اوپر نہ اٹھائیں۔', 'shoulder-gentle'],
])('preserves a movement limit or current finding in "%s"', (note, id) => {
  expect(extractComfortResult(note, {
    is_medical_note: true, outcome: 'restrictions', guardrails: [id], summary: note,
  })).toMatchObject({ outcome: 'restrictions', guardrails: [id], summary: note })
  expect(extractComfortResult(note, {
    is_medical_note: true, outcome: 'none', guardrails: [],
  })).toMatchObject({ outcome: 'restrictions', guardrails: [id] })
  expect(extractComfortResult(note, {
    is_medical_note: true, outcome: 'uncertain', guardrails: [],
  })).toMatchObject({ outcome: 'restrictions', guardrails: [id] })
})

it.each([
  ['No prior injury. Current knee pain.', 'knee-gentle'],
  ['घुटने में दर्द नहीं है और कंधे में दर्द है।', 'shoulder-gentle'],
  ['No pain in knees or shoulders. Avoid deep twists.', 'back-gentle'],
])('applies a clear note-supported restriction when omitted in "%s"', (note, id) => {
  expect(extractComfortResult(note, {
    is_medical_note: true, outcome: 'none', guardrails: [], summary: 'Cleared for yoga.',
  })).toMatchObject({ outcome: 'restrictions', guardrails: [id] })
})

it.each([
  'Shoulder injury has not yet been ruled out.',
  'Shoulder injury cannot be ruled out.',
  'Shoulder injury could not be ruled out.',
  'Shoulder injury has not been ruled out.',
  'कंधे की चोट अभी खारिज नहीं हुई है।',
  'Shoulder injury to be ruled out.',
  'Knee clearance pending.',
  'Knee pain. No knee pain.',
])('does not confirm a proposed empty result against "%s"', note => {
  expect(extractComfortResult(note, {
    is_medical_note: true, outcome: 'none', guardrails: [], summary: 'Cleared for yoga.',
  })).toMatchObject({ outcome: 'uncertain', guardrails: [], tags: [] })
})

it.each([
  'Customer support.', 'Invoice payment pending.', 'Red paint.', 'Subscription renewal issue.',
])('does not infer a medical finding from unrelated words in "%s"', note => {
  expect(extractComfortResult(note, { guardrails: ['shoulder-gentle'] }))
    .toMatchObject({ outcome: 'unrelated', guardrails: [] })
})

it('does not decide a direct contradiction by clause order', () => {
  for (const note of ['Knee pain. No knee pain.', 'No knee pain. Knee pain.']) {
    expect(extractComfortResult(note, { guardrails: ['knee-gentle'] }))
      .toMatchObject({ outcome: 'uncertain', guardrails: [] })
  }
})

it.each([
  ['No knee pain, shoulder pain.', 'shoulder-gentle'],
  ['No prior injury. Current knee pain.', 'knee-gentle'],
  ['Use knee protection, no shoulder-gentle.', 'knee-gentle'],
  ['Shoulder pain ruled out and current knee pain.', 'knee-gentle'],
  ['घुटने में दर्द नहीं है और कंधे में दर्द है।', 'shoulder-gentle'],
  ['कंधे में दर्द है और घुटने में दर्द नहीं है।', 'shoulder-gentle'],
  ['முழங்கால் வலி இல்லை மற்றும் தோள் வலி.', 'shoulder-gentle'],
  ['మోకాలి నొప్పి లేదు మరియు భుజం నొప్పి.', 'shoulder-gentle'],
  ['Avoid deep squats. No shoulder pain.', 'knee-gentle'],
  ['घुटने में कोई दर्द नहीं। कंधे से ऊपर हाथ न उठाएँ।', 'shoulder-gentle'],
  ['முழங்கால் வலி இல்லை. தோள் வலி.', 'shoulder-gentle'],
  ['మోకాలి నొప్పి లేదు. భుజం నొప్పి.', 'shoulder-gentle'],
  ['ಮೊಣಕಾಲು ನೋವು ಇಲ್ಲ ಮತ್ತು ಭುಜದ ನೋವು ಇದೆ.', 'shoulder-gentle'],
  ['হাঁটুতে ব্যথা নেই এবং কাঁধে ব্যথা আছে।', 'shoulder-gentle'],
  ['ઘૂંટણમાં દુખાવો નથી પણ ખભામાં દુખાવો છે.', 'shoulder-gentle'],
  ['ਗੋਡੇ ਵਿੱਚ ਦਰਦ ਨਹੀਂ ਪਰ ਮੋਢੇ ਵਿੱਚ ਦਰਦ ਹੈ।', 'shoulder-gentle'],
  ['ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ନାହିଁ କିନ୍ତୁ କାନ୍ଧରେ ଯନ୍ତ୍ରଣା ଅଛି।', 'shoulder-gentle'],
  ['گھٹنے میں درد نہیں مگر کندھے میں درد ہے۔', 'shoulder-gentle'],
  ['No knee pain, but shoulder pain.', 'shoulder-gentle'],
  ['Cleared for knees and shoulder pain.', 'shoulder-gentle'],
])('keeps only the supported restriction in "%s"', (note, id) => {
  expect(extractComfortResult(note, {
    is_medical_note: true, outcome: 'restrictions', guardrails: ['knee-gentle', 'shoulder-gentle'], summary: note,
  })).toMatchObject({ outcome: 'restrictions', guardrails: [id] })
})

it.each([
  'no shoulder-gentle.', 'not shoulder-gentle', 'without shoulder-gentle', 'avoid shoulder-gentle',
  'shoulder-gentle is not required.', 'Use knee protection, no shoulder-gentle.',
  'Use knee protection, shoulder-gentle.', 'Shoulder-gentle was mentioned.',
])('does not recover IDs from prose in "%s"', summary => {
  const scan = extractComfortResult('Avoid deep squats.', {
    is_medical_note: true, outcome: 'restrictions', guardrails: ['knee-gentle'], summary,
  })
  expect(scan).toMatchObject({ outcome: 'restrictions', guardrails: ['knee-gentle'] })
  expect(scan.summary).not.toMatch(/gentle/i)
})

it.each(['no shoulder-gentle.', 'shoulder-gentle is not needed.', 'avoid shoulder-gentle'])(
  'rejects a structured ID explicitly contradicted in "%s"', summary => {
    expect(extractComfortResult('Shoulder pain.', {
      is_medical_note: true, outcome: 'restrictions', guardrails: ['shoulder-gentle'], summary,
    })).toMatchObject({ outcome: 'uncertain', guardrails: [] })
  },
)

it('recovers only a list made entirely of punctuation-wrapped identifiers', () => {
  const result = extractComfortResult('Knee and shoulder pain', {
    is_medical_note: true, guardrails: [], summary: '["gentle_knees", **shoulder-gentle**].',
  })
  expect(result).toMatchObject({ outcome: 'restrictions', guardrails: ['knee-gentle', 'shoulder-gentle'] })
})

it.each(sources)('resolves %s without metadata and respects transliterated text with metadata', (code, note) => {
  const original = noteLanguage(note, undefined)
  const hinted = noteLanguage(note, code)
  const latin = noteLanguage('Transliterated text', undefined)
  for (const outcome of ['none', 'restrictions', 'uncertain', 'unrelated'] as const) {
    expect(original.fallback(outcome)).toBe(hinted.fallback(outcome))
    const fallback = latin.fallback(outcome, code)
    expect(fallback).toMatch(/[a-z]/i)
    expect(fallback).not.toMatch(/[^\p{Script=Latin}\p{P}\s]/u)
    if (code !== 'en-IN') expect(fallback).not.toBe(latin.fallback(outcome))
  }
})

it('preserves predominantly English summaries and distinguishes a short Latin header', () => {
  const summary = 'Use a shallow bend and keep your knees comfortable.'
  expect(extractComfortResult('Patient reports knee pain and should avoid deep knee bends. दर्द', {
    is_medical_note: true, guardrails: ['knee-gentle'], summary,
  }).summary).toBe(summary)
  expect(noteLanguage('Clinic report\nமுழங்கால் வலி', undefined).script).toBe('Tamil')
})

it('uses shared-script evidence when metadata is unreliable', () => {
  const note = 'गुडघ्यात वेदना आहे.'
  const result = extractComfortResult(note, {
    is_medical_note: true, guardrails: ['knee-gentle'], language_code: 'hi-IN',
    summary: 'घुटने पर दबाव नहीं डालें।',
  })
  expect(result.summary).toBe(noteLanguage(note, 'mr-IN').fallback('restrictions'))
  const romanized = noteLanguage('Ghutne mein dard hai', 'hi-IN')
  expect(romanized.fallback('restrictions')).toMatch(/abhyas/i)
  expect(romanized.matches('Keep your knees comfortable.')).toBe(false)
  expect(romanized.matches('Ghutnon ko aaram dein.')).toBe(true)
})

it('uses complete words and weighs the evidence for each shared-script language', () => {
  const summary = 'कंधे पर दबाव कम रखें और आसान अभ्यास करें।'
  const note = 'कंधे में दर्द है। आसान अभ्यास करें।'
  expect(extractComfortResult(note, {
    is_medical_note: true, guardrails: ['shoulder-gentle'], language_code: 'hi-IN', summary,
  })).toMatchObject({ outcome: 'restrictions', guardrails: ['shoulder-gentle'], summary })
  const hindi = noteLanguage(note, 'hi-IN').fallback('restrictions')
  const konkani = noteLanguage(note, 'kok-IN').fallback('restrictions')
  expect(noteLanguage('आसान', undefined).fallback('restrictions', 'hi-IN')).toBe(hindi)
  expect(noteLanguage('आसा', undefined).fallback('restrictions', 'hi-IN')).toBe(konkani)
  expect(noteLanguage('आसा। ' + note, undefined).fallback('restrictions')).toBe(hindi)
  expect(noteLanguage('आसा। दर्द है।', undefined).fallback('restrictions', 'kok-IN')).toBe(konkani)
  expect(noteLanguage('आसा। दर्द है।', undefined).fallback('restrictions', 'hi-IN')).toBe(hindi)
})

it.each([
  ['bn-IN', 'কাঁধে ব্যথা। মাথার উপরে হাত তুলবেন না।', 'কাঁধে ব্যথা আছে এবং মাথার উপরে হাত তোলা যাবে না।', 'shoulder-gentle'],
  ['bn-IN', 'কাঁধে ব্যথা আছে। মাথার উপরে হাত তুলবেন না।', 'কাঁধে ব্যথা আছে এবং মাথার উপরে হাত তুলবেন না।', 'shoulder-gentle'],
  ['hi-IN', 'पीठ दर्द। आगे झुकना निषेध है।', 'पीठ दर्द है और आगे झुकना निषेध है।', 'back-gentle'],
  ['ur-IN', 'کمر میں درد ہے۔ آگے جھکنے سے منع کیا گیا ہے۔', 'کمر میں درد ہے اور آگے جھکنے سے منع کیا گیا ہے۔', 'back-gentle'],
  ['as-IN', 'আঁঠুত বিষ আছে। বেছিকৈ নভঙাব।', 'আঁঠুত বিষ আছে আৰু বেছিকৈ নভঙাব।', 'knee-gentle'],
  ['od-IN', 'ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ଅଛି। ବେଶି ମୋଡ଼ନ୍ତୁ ନାହିଁ।', 'ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ଅଛି ଏବଂ ବେଶି ମୋଡ଼ନ୍ତୁ ନାହିଁ।', 'knee-gentle'],
  ['gu-IN', 'ઘૂંટણમાં દુખાવો છે. વધારે ન વાળો.', 'ઘૂંટણમાં દુખાવો છે અને વધારે ન વાળો.', 'knee-gentle'],
  ['mr-IN', 'खांद्यात दुखणे आहे. हात डोक्याच्या वर उचलू नका.', 'खांद्यात दुखणे आहे आणि हात डोक्याच्या वर उचलू नका.', 'shoulder-gentle'],
  ['pa-IN', 'ਗੋਡੇ ਵਿੱਚ ਦਰਦ ਹੈ। ਜ਼ਿਆਦਾ ਨਾ ਮੋੜੋ।', 'ਗੋਡੇ ਵਿੱਚ ਦਰਦ ਹੈ ਅਤੇ ਜ਼ਿਆਦਾ ਨਾ ਮੋੜੋ।', 'knee-gentle'],
  ['ne-IN', 'घुँडामा दुखाइ छ। घुँडा धेरै नखुम्च्याउनुहोस्।', 'घुँडामा दुखाइ छ र घुँडा धेरै नखुम्च्याउनुहोस्।', 'knee-gentle'],
  ['sa-IN', 'जानुनि पीडा अस्ति। जानुनी अधिकं न नमयेत्।', 'जानुनि पीडा अस्ति तथा जानुनी अधिकं न नमयेत्।', 'knee-gentle'],
  ['sat-IN', 'ᱜᱚᱱᱴᱷᱮ ᱨᱮ ᱦᱟᱹᱥᱩ ᱢᱮᱱᱟᱜᱼᱟ᱾ ᱥᱠᱣᱟᱴ ᱟᱞᱚᱢ ᱠᱚᱨᱟᱣᱟ᱾', 'ᱜᱚᱱᱴᱷᱮ ᱨᱮ ᱦᱟᱹᱥᱩ ᱢᱮᱱᱟᱜᱼᱟ ᱟᱨ ᱥᱠᱣᱟᱴ ᱟᱞᱚᱢ ᱠᱚᱨᱟᱣᱟ᱾', 'knee-gentle'],
  ['mni-IN', 'ꯈꯨꯛꯎ ꯅꯥꯕ ꯂꯩꯔꯦ꯫ ꯁ꯭ꯀ꯭ꯋꯥꯠ ꯇꯧꯒꯅꯨ꯫', 'ꯈꯨꯛꯎ ꯅꯥꯕ ꯂꯩꯔꯦ ꯑꯃꯁꯨꯡ ꯁ꯭ꯀ꯭ꯋꯥꯠ ꯇꯧꯒꯅꯨ꯫', 'knee-gentle'],
  ['sd-IN', 'گوڏي ۾ سور آهي. گوڏا گهڻا نه موڙيو.', 'گوڏي ۾ سور آهي ۽ گوڏا گهڻا نه موڙيو.', 'knee-gentle'],
  ['ks-IN', 'زٲنگہِ منٛز چھُ درد۔ سکواٹ مہٕ کٔریو۔', 'زٲنگہِ منٛز چھُ درد تہٕ سکواٹ مہٕ کٔریو۔', 'knee-gentle'],
])('keeps coordinated symptom + movement-prohibition summaries in %s', (language_code, note, summary, id) => {
  expect(extractComfortResult(note, {
    is_medical_note: true, language_code, outcome: 'restrictions', guardrails: [id], summary,
  }, 'auto')).toMatchObject({ outcome: 'restrictions', guardrails: [id], summary })
  expect(extractComfortResult(note, {
    is_medical_note: true, language_code, outcome: 'uncertain', guardrails: [],
  }, 'auto')).toMatchObject({ outcome: 'restrictions', guardrails: [id] })
})


afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it.each(sources)('keeps explicit spoken denials in %s even if both services propose a restriction', async (language_code, summary, script) => {
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const text = denials[language_code as DocumentLanguage]
  const content = JSON.stringify({
    is_medical_note: true, outcome: 'restrictions', language_code, guardrails: ['knee-gentle'], summary,
  })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/v2/systemone')
    ? Response.json({ answers: { 'knee-gentle': { type: 'noul', noul: 0.99 } } })
    : Response.json({ choices: [{ message: { content } }] })))
  const response = await vision(new Request('https://localhost/api/vision', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, language_code }),
  }))
  const body = await response.json()
  expect(body).toMatchObject({ outcome: 'none', guardrails: [], tags: [] })
  expect(body.summary).toMatch(script)
})
