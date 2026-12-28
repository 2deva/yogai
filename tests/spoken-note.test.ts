import { afterEach, expect, it, vi } from 'vitest'
import vision, { extractComfortResult } from '../api/vision'
import { noteEvidence } from '../server/noteEvidence'
import type { DocumentLanguage } from '../src/engine/noteTypes'

const spoken = {
  'en-IN': "My right knee hurts, don't sit too low.",
  'hi-IN': 'दाएँ घुटने में दर्द है, गहराई से न बैठें।',
  'bn-IN': 'ডান হাঁটুতে ব্যথা আছে, গভীরভাবে বসবেন না।',
  'gu-IN': 'જમણા ઘૂંટણમાં દુખાવો છે, બહુ નીચે ન બેસો.',
  'kn-IN': 'ಬಲ ಮೊಣಕಾಲಿನಲ್ಲಿ ನೋವಿದೆ, ತುಂಬಾ ಕೆಳಗೆ ಕುಳಿತುಕೊಳ್ಳಬೇಡಿ.',
  'ml-IN': 'വലത് കാൽമുട്ടിൽ വേദനയുണ്ട്, താഴെ ഇരിക്കരുത്.',
  'mr-IN': 'उजव्या गुडघ्यात दुखत आहे, खूप खाली बसू नका.',
  'od-IN': 'ଡାହାଣ ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ଅଛି, ଗଭୀର ଭାବରେ ବସନ୍ତୁ ନାହିଁ।',
  'pa-IN': 'ਸੱਜੇ ਗੋਡੇ ਵਿੱਚ ਦਰਦ ਹੈ, ਬਹੁਤ ਹੇਠਾਂ ਨਾ ਬੈਠੋ।',
  'ta-IN': 'வலது முழங்காலில் வலி உள்ளது, ஆழமாக உட்காராதீர்கள்.',
  'te-IN': 'కుడి మోకాలిలో నొప్పి ఉంది, లోతుగా కూర్చోవద్దు.',
  'as-IN': 'আঁঠুত বিষ আছে, তলত নবহিব।',
  'brx-IN': 'हानथुयाव सानाय दं, स्क्वाट दा खालाम।',
  'doi-IN': 'गोडे च दर्द ऐ, मता थल्ले नेईं बैठो।',
  'kok-IN': 'गुडघ्यांत वेदना आसा, चड सकयल बसूं नाकात.',
  'ks-IN': 'زٲنگہِ منٛز چھُ درد، سکواٹ مہٕ کٔریو۔',
  'mai-IN': 'ठेहुन मे दरद अछि, बेसी नीचाँ नहि बैसू।',
  'mni-IN': 'ꯈꯨꯛꯎ ꯅꯥꯕ ꯂꯩꯔꯦ, ꯁ꯭ꯀ꯭ꯋꯥꯠ ꯇꯧꯒꯅꯨ꯫',
  'ne-IN': 'घुँडामा दुखाइ छ, धेरै तल नबस्नुहोस्।',
  'sa-IN': 'जानुनि पीडा अस्ति, जानुनी अधिकं न नमयेत्।',
  'sat-IN': 'ᱜᱚᱱᱴᱷᱮ ᱨᱮ ᱦᱟᱹᱥᱩ ᱢᱮᱱᱟᱜᱼᱟ, ᱥᱠᱣᱟᱴ ᱟᱞᱚᱢ ᱠᱚᱨᱟᱣᱟ᱾',
  'sd-IN': 'گوڏي ۾ سور آهي، هيٺ نه ويهو.',
  'ur-IN': 'دائیں گھٹنے میں درد ہے، زیادہ نیچے نہ بیٹھیں۔',
} satisfies Record<DocumentLanguage, string>

const proposed = { is_medical_note: true, outcome: 'restrictions', guardrails: ['knee-gentle'] }
const confirmed = { outcome: 'restrictions', guardrails: ['knee-gentle'], tags: ['gentle_knees'] }

it.each(Object.entries(spoken))('retains spoken pain followed by a movement limit in %s', (language_code, note) => {
  expect(noteEvidence(note)).toMatchObject({ onlyDenials: false, supported: ['knee-gentle'] })
  expect(extractComfortResult(note, { ...proposed, language_code, summary: note })).toMatchObject(confirmed)
  for (const outcome of ['none', 'uncertain']) {
    expect(extractComfortResult(note, { language_code, outcome, guardrails: [] })).toMatchObject(confirmed)
  }
})

it.each([
  'ডান হাঁটুতে ব্যথা আছে এবং গভীরভাবে বসবেন না।',
  'घुटने में दर्द है और ज़्यादा ज़ोर न लगाएँ।',
  'Ghutne mein dard hai, neeche mat baitho.',
  'গভীরভাবে বসবেন না, হাঁটুতে ব্যথা আছে।',
  'ଗଭୀର ଭାବରେ ବସନ୍ତୁ ନାହିଁ, ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ଅଛି।',
  'Knee pain and please do not overdo it.',
  'Please do not overdo it, knee pain.',
  'Knee pain on the mat, don’t sit too low.',
  'Knee pain, please do not overdo it, no shoulder pain.',
])('isolates a negative instruction in “%s”', note => {
  expect(noteEvidence(note)).toMatchObject({ onlyDenials: false, supported: ['knee-gentle'] })
})

it('does not spread an unfamiliar negative imperative to either adjacent finding', () => {
  expect(noteEvidence('Knee pain, do not overdo it, shoulder pain.').supported)
    .toEqual(['knee-gentle', 'shoulder-gentle'])
})

it.each([
  'গভীরভাবে বসবেন না।', 'गहराई से न बैठें।', 'ଗଭୀର ଭାବରେ ବସନ୍ତୁ ନାହିଁ।',
  'లోతుగా కూర్చోవద్దు.', 'ஆழமாக உட்காராதீர்கள்.', 'زیادہ نیچے نہ بیٹھیں۔',
  "Don't sit too low.", 'নেই।', 'नहीं है।', 'ନାହିଁ।', 'లేదు.', 'இல்லை.', 'نہیں۔',
])('never treats a regionless instruction or bare absence as a denial in “%s”', clause => {
  const evidence = noteEvidence(clause)
  expect(evidence.onlyDenials).toBe(false)
  expect(evidence.contradicts('knee-gentle', 'summary')).toBe(false)
  expect(extractComfortResult('My knee hurts.', { ...proposed, summary: clause })).toMatchObject(confirmed)
})

it.each([
  'Knee, shoulder no pain.', 'No knee and shoulder pain.', 'No knee pain or shoulder pain.', 'No knee pain when sitting.',
  'बैठने पर घुटने में दर्द नहीं होता।', 'বসলে হাঁটুতে ব্যথা নেই।',
  'ବସିଲେ ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ନାହିଁ।', 'కూర్చున్నప్పుడు మోకాలి నొప్పి లేదు.',
  'உட்காரும்போது முழங்காலில் வலி இல்லை.', 'بیٹھنے سے گھٹنے میں درد نہیں ہوتا۔',
])('keeps shared denials and pain-free movement in “%s”', note => {
  expect(extractComfortResult(note, proposed)).toMatchObject({ outcome: 'none', guardrails: [] })
})

it.each([
  'Knee pain, no knee pain.', 'হাঁটুতে ব্যথা আছে, হাঁটুতে ব্যথা নেই।',
  'घुटने में दर्द नहीं है, घुटने में दर्द है।', 'No knee pain, do not sit low.',
])('leaves conflicting or unscoped advice uncertain in “%s”', note => {
  expect(extractComfortResult(note, proposed)).toMatchObject({ outcome: 'uncertain', guardrails: [] })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('recovers spoken Bengali knee pain at the JSON endpoint even when extraction reports no restrictions', async () => {
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const content = JSON.stringify({ is_medical_note: true, language_code: 'bn-IN', outcome: 'none', guardrails: [] })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => url.endsWith('/v2/systemone')
    ? Response.json({ answers: {} })
    : Response.json({ choices: [{ message: { content } }] })))
  const response = await vision(new Request('https://localhost/api/vision', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: spoken['bn-IN'], language_code: 'bn-IN' }),
  }))
  expect(await response.json()).toMatchObject({ ...confirmed, summary: expect.stringMatching(/\p{Script=Bengali}/u) })
})
