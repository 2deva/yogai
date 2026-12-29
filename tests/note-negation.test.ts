import { expect, it } from 'vitest'
import { extractComfortResult } from '../api/vision'
import { noteEvidence } from '../server/noteEvidence'
import type { DocumentLanguage } from '../src/engine/noteTypes'

const knee = 'knee-gentle'
const shoulder = 'shoulder-gentle'
const proposed = { is_medical_note: true, outcome: 'restrictions', guardrails: [knee, shoulder] }

// Contrast a current finding followed by a separate denial with a denial
// of the finding itself, including languages with negation suffixes.
const examples = {
  'en-IN': ['Knee pain without swelling.', 'No knee pain.'],
  'hi-IN': ['घुटने में दर्द है पर सूजन नहीं है।', 'घुटने में दर्द नहीं है।'],
  'te-IN': ['మోకాలి నొప్పి ఉంది కానీ వాపు లేదు.', 'మోకాలి నొప్పి లేదు.'],
  'ta-IN': ['முழங்கால் வலி உள்ளது ஆனால் வீக்கம் இல்லை.', 'முழங்கால் வலி இல்லை.'],
  'kn-IN': ['ಮೊಣಕಾಲು ನೋವಿದೆ ಆದರೆ ಊತವಿಲ್ಲ.', 'ಮೊಣಕಾಲಿನಲ್ಲಿ ನೋವಿಲ್ಲ.'],
  'ml-IN': ['കാൽമുട്ടിൽ വേദനയുണ്ട് എന്നാൽ വീക്കമില്ല.', 'കാൽമുട്ടിൽ വേദനയില്ല.'],
  'bn-IN': ['হাঁটুতে ব্যথা আছে তবে ফোলা নেই।', 'হাঁটুতে ব্যথা নেই।'],
  'gu-IN': ['ઘૂંટણમાં દુખાવો છે પણ સોજો નથી.', 'ઘૂંટણમાં દુખાવો નથી.'],
  'mr-IN': ['गुडघ्यात वेदना आहेत पण सूज नाही.', 'गुडघ्यात वेदना नाहीत.'],
  'pa-IN': ['ਗੋਡੇ ਵਿੱਚ ਦਰਦ ਹੈ ਪਰ ਸੋਜ ਨਹੀਂ ਹੈ।', 'ਗੋਡੇ ਵਿੱਚ ਦਰਦ ਨਹੀਂ ਹੈ।'],
  'od-IN': ['ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ଅଛି କିନ୍ତୁ ଫୁଲା ନାହିଁ।', 'ଆଣ୍ଠୁରେ ଯନ୍ତ୍ରଣା ନାହିଁ।'],
  'as-IN': ['আঁঠুত বিষ আছে কিন্তু ফুলা নাই।', 'আঁঠুত বিষ নাই।'],
  'brx-IN': ['हानथुयाव सानाय दं नाथाय फाफलियाव सानाय गैया।', 'हानथुयाव सानाय गैया।'],
  'doi-IN': ['गोडे च दर्द ऐ पर सूजन नेईं ऐ।', 'गोडे च दर्द नेईं ऐ।'],
  'kok-IN': ['गुडघ्यांत वेदना आसा पूण सूज ना.', 'गुडघ्यांत वेदना ना.'],
  'ks-IN': ['زٲنگہِ منٛز چھُ درد مگر پھۄکس منٛز چھُ نہٕ درد۔', 'زٲنگہِ منٛز چھُ نہٕ درد۔'],
  'mai-IN': ['ठेहुन मे दरद अछि मुदा सूजन नहि अछि।', 'ठेहुन मे दरद नहि अछि।'],
  'mni-IN': ['ꯈꯨꯛꯎ ꯅꯥꯕ ꯂꯩꯔꯦ ꯑꯗꯨꯕꯨ ꯂꯦꯡꯕꯥꯟꯗ ꯅꯥꯕ ꯂꯩꯇꯦ꯫', 'ꯈꯨꯛꯎ ꯅꯥꯕ ꯂꯩꯇꯦ꯫'],
  'ne-IN': ['घुँडामा दुखाइ छ तर सुन्निएको छैन।', 'घुँडामा दुखाइ छैन।'],
  'sa-IN': ['जानुनि पीडा अस्ति किन्तु शोथः नास्ति।', 'जानुनि पीडा नास्ति।'],
  'sat-IN': ['ᱜᱚᱱᱴᱷᱮ ᱨᱮ ᱦᱟᱹᱥᱩ ᱢᱮᱱᱟᱜᱼᱟ ᱢᱮᱱᱠᱷᱟᱱ ᱛᱟᱨᱮᱱ ᱨᱮ ᱦᱟᱹᱥᱩ ᱵᱟᱝ ᱢᱮᱱᱟᱜᱼᱟ᱾', 'ᱜᱚᱱᱴᱷᱮ ᱨᱮ ᱦᱟᱹᱥᱩ ᱵᱟᱝ ᱢᱮᱱᱟᱜᱼᱟ᱾'],
  'sd-IN': ['گوڏي ۾ سور آهي پر سوڄ ناهي.', 'گوڏي ۾ سور ناهي.'],
  'ur-IN': ['گھٹنے میں درد ہے لیکن سوجن نہیں ہے۔', 'گھٹنے میں درد نہیں ہے۔'],
} satisfies Record<DocumentLanguage, [finding: string, denial: string]>

function expectProtection(note: string, id: string) {
  expect(noteEvidence(note).supported).toEqual([id])
  for (const result of [
    { ...proposed, guardrails: [id], summary: note },
    { is_medical_note: true, outcome: 'none', guardrails: [] },
  ]) {
    expect(extractComfortResult(note, result)).toMatchObject({ outcome: 'restrictions', guardrails: [id] })
  }
}

it.each(Object.entries(examples))('scopes the negation in %s', (_, [finding, denial]) => {
  expectProtection(finding, knee)
  expect(noteEvidence(denial).supported).toEqual([])
  expect(extractComfortResult(denial, proposed)).toMatchObject({ outcome: 'none', guardrails: [] })
})

it.each([
  ['Shoulder pain: no arms above shoulder height.', shoulder],
  ['I have shoulder pain so no hands above shoulder height.', shoulder],
  ['Shoulder pain. No arms above shoulder height.', shoulder],
  ['No overhead activity due to shoulder pain.', shoulder],
  ['Shoulder pain without swelling.', shoulder],
  ['Shoulder pain. No shoulder swelling.', shoulder],
  ['Knee pain without swelling or redness.', knee],
  ['Previous knee injury: do not sit too low.', knee],
  ['Past shoulder injury: avoid lifting.', shoulder],
  ['Back pain without visible swelling.', 'back-gentle'],
  ['Dizziness without nausea.', 'balance-support'],
  ['कंधे में दर्द है पर सूजन नहीं है।', shoulder],
  ['कंधे में दर्द है सूजन नहीं है।', shoulder],
  ['कंधे में सूजन के बिना दर्द है।', shoulder],
  ['विनायक के कंधे में दर्द है।', shoulder],
  ['Kandhe mein dard hai par sujan nahi hai.', shoulder],
  ['మోకాలి నొప్పి వాపు లేకుండా ఉంది.', knee],
  ['முழங்கால் வலி வீக்கம் இல்லாமல் உள்ளது.', knee],
  ['முழங்கால் வலி வீக்கமில்லை.', knee],
  ['ಮೊಣಕಾಲು ನೋವು ಊತವಿಲ್ಲ.', knee],
  ['হাঁটুতে ফোলা ছাড়া ব্যথা আছে।', knee],
  ['गुडघ्यात वेदना आहेत सूज नाही.', knee],
  ['گھٹنے میں درد ہے سوجن نہیں ہے۔', knee],
  ['घुटने में दर्द है इसलिए गहराई से न बैठें।', knee],
  ['হাঁটুতে ব্যথা আছে তাই গভীরভাবে বসবেন না।', knee],
  ['گھٹنے میں درد ہے اس لیے نیچے نہ بیٹھیں۔', knee],
])('retains the finding in “%s”', expectProtection)

it.each([
  ['No knee pain: no arms above shoulder height.', shoulder],
  ['No shoulder pain so no deep squats.', knee],
  ['Knee pain without swelling in the shoulder.', knee],
  ['Knee pain without swelling or shoulder pain.', knee],
  ['घुटने में दर्द है पर कंधे में दर्द नहीं है।', knee],
])('rejects only the unsupported region in “%s”', (note, id) => {
  expect(noteEvidence(note).supported).toEqual([id])
  expect(extractComfortResult(note, proposed)).toMatchObject({ outcome: 'restrictions', guardrails: [id] })
})

it('keeps a finding and an instruction about different regions', () => {
  const note = 'Knee pain so no hands above shoulder height.'
  expect(noteEvidence(note).supported).toEqual([knee, shoulder])
  expect(extractComfortResult(note, { guardrails: [knee] }).guardrails).toEqual([knee, shoulder])
})

it('keeps a conflicting clearance even when it mentions swelling', () => {
  const note = 'Shoulder pain. Shoulder swelling: cleared for yoga.'
  expect(noteEvidence(note).supported).toEqual([])
  expect(extractComfortResult(note, { guardrails: [shoulder] })).toMatchObject({ outcome: 'uncertain', guardrails: [] })
})

it.each([
  'No shoulder pain.', 'No pain.', 'Shoulder pain: none.', 'Knee pain: no.',
  'Shoulder pain: no pain with elevation.', 'Knee pain resolved.', 'Shoulder injury: ruled out.',
  'Knee pain: cleared for yoga.', 'Shoulder is pain-free.', 'No pain with arms above shoulder height.',
  'No shoulder pain without swelling.', 'No swelling or knee pain.', 'Without swelling or shoulder pain.',
  'Knee pain without swelling has resolved.', 'No swelling with arms above shoulder height.',
  'Shoulder pain: no overhead activity restrictions.', 'No knee swelling.',
  'Knee pain: no restrictions on bending.', 'कंधे में दर्द: नहीं है।', 'घुटना मोड़ने पर दर्द नहीं।',
  'घुटने में दर्द या सूजन नहीं है।', 'మోకాలి నొప్పి లేదా వాపు లేదు.',
  'முழங்கால் வலி இல்லாமல்', 'হাঁটুতে ব্যথা নেই তবে ফোলা আছে।',
])('keeps a denial or clearance in “%s”', note => {
  expect(noteEvidence(note).supported).toEqual([])
  expect(extractComfortResult(note, proposed)).toMatchObject({ outcome: 'none', guardrails: [] })
})
