import { expect, it } from 'vitest'
import { extractComfortResult } from '../api/vision'
import { noteEvidence } from '../server/noteEvidence'
import { practicePlan } from '../src/engine/comfort'
import { poses } from '../src/catalog'
import type { DocumentLanguage } from '../src/engine/noteTypes'

// Each row contrasts an active limit pending recovery with a shared denial.
// The same limit in Latin script exercises transliterated uploads.
const examples = {
  'en-IN': [
    'Until the knee is pain-free, avoid deep squats.',
    'No deep squats pending clearance.',
    'No pain in the knees and shoulders.',
  ],
  'hi-IN': [
    'जब तक दर्द नहीं जाता तब तक घुटने ज़्यादा न मोड़ें।',
    'Jab tak dard nahi jata tab tak ghutne zyada na moden.',
    'घुटनों या कंधों में दर्द नहीं है।',
  ],
  'te-IN': [
    'నొప్పి తగ్గే వరకు మోకాళ్లు ఎక్కువగా వంచవద్దు.',
    'Noppi tagge varaku mokallu ekkuvaga vanchavaddu.',
    'మోకాళ్లలో లేదా భుజాల్లో నొప్పి లేదు.',
  ],
  'ta-IN': [
    'வலி நீங்கும் வரை முழங்காலை அதிகமாக வளைக்க வேண்டாம்.',
    'Vali neengum varai muzhangaalai adhigamaaga valaikka vendaam.',
    'முழங்காலிலும் தோளிலும் வலி இல்லை.',
  ],
  'kn-IN': [
    'ನೋವು ಕಡಿಮೆಯಾಗುವವರೆಗೆ ಮೊಣಕಾಲು ಹೆಚ್ಚು ಬಗ್ಗಿಸಬೇಡಿ.',
    'Novu kadimeyaguvavarege monakalu hechchu baggisabedi.',
    'ಮೊಣಕಾಲು ಮತ್ತು ಭುಜದಲ್ಲಿ ನೋವಿಲ್ಲ.',
  ],
  'ml-IN': [
    'വേദന മാറുന്നതുവരെ കാൽമുട്ട് അധികം മടക്കരുത്.',
    'Vedana maarunnathu vare kaalmuttu adhikam madakkaruthu.',
    'കാൽമുട്ടിലും തോളിലും വേദനയില്ല.',
  ],
  'bn-IN': [
    'ব্যথা না কমা পর্যন্ত হাঁটু বেশি ভাঁজ করবেন না।',
    'Byatha na koma porjonto hantu beshi bhaj korben na.',
    'হাঁটু বা কাঁধে ব্যথা নেই।',
  ],
  'gu-IN': [
    'દુખાવો ન જાય ત્યાં સુધી ઘૂંટણ વધારે ન વાળો.',
    'Dukhavo na jay tya sudhi ghuntan vadhare na valo.',
    'ઘૂંટણ કે ખભામાં દુખાવો નથી.',
  ],
  'mr-IN': [
    'वेदना थांबेपर्यंत गुडघे जास्त वाकवू नका.',
    'Vedana thambeparyant gudghe jast vakavu naka.',
    'गुडघे आणि खांदे दुखत नाहीत.',
  ],
  'pa-IN': [
    'ਜਦੋਂ ਤੱਕ ਦਰਦ ਨਹੀਂ ਹਟਦਾ ਗੋਡੇ ਜ਼ਿਆਦਾ ਨਾ ਮੋੜੋ।',
    'Jadon tak dard nahi hatda gode zyada na moro.',
    'ਗੋਡਿਆਂ ਜਾਂ ਮੋਢਿਆਂ ਵਿੱਚ ਦਰਦ ਨਹੀਂ ਹੈ।',
  ],
  'od-IN': [
    'ଯନ୍ତ୍ରଣା ନ କମିବା ପର୍ଯ୍ୟନ୍ତ ଆଣ୍ଠୁ ବେଶି ମୋଡ଼ନ୍ତୁ ନାହିଁ।',
    'Jantrana na kamiba parjyanta anthu beshi modantu nahin.',
    'ଆଣ୍ଠୁ କିମ୍ବା କାନ୍ଧରେ ଯନ୍ତ୍ରଣା ନାହିଁ।',
  ],
  'as-IN': [
    'বিষ নকমালৈকে আঁঠু বেছিকৈ নভঙাব।',
    'Bikh nokomaloi ke athu besikoi nobhongabo.',
    'আঁঠু আৰু কান্ধত বিষ নাই।',
  ],
  'brx-IN': [
    'सानाया खम जायासिम स्क्वाट दा खालाम।',
    'Sanaya khom jayasim squat da khalam.',
    'हानथु आरो फाफलियाव सानाय गैया।',
  ],
  'doi-IN': [
    'जदूं तगर दर्द नेईं घटदा गोडे मते नेईं मोड़ो।',
    'Jadun tagar dard nein ghatda gode mate nein modo.',
    'गोडे ते मोढे च दर्द नेईं ऐ।',
  ],
  'kok-IN': [
    'वेदना उणी जायसर गुडघे चड वाकय नाकात.',
    'Vedana uni jaisar gudghe chad vakay nakat.',
    'गुडघ्यांत आनी खांद्यांत वेदना ना.',
  ],
  'ks-IN': [
    'یوتام درد کم گژھِ نہٕ سکواٹ مہٕ کٔریو۔',
    'Yotam dard kam gachhi na squat ma karyo.',
    'کوٹھس تہٕ پھۄکس منٛز چھُ نہٕ درد۔',
  ],
  'mai-IN': [
    'जाबत धरि दरद नहि घटैछ ताबत धरि ठेहुन बेसी नहि मोड़ू।',
    'Jabat dhari darad nahi ghataichh tabat dhari thehun besi nahi modu.',
    'ठेहुन आ कान्ह मे दरद नहि अछि।',
  ],
  'mni-IN': [
    'ꯅꯥꯕ ꯐꯇ꯭ꯔꯤꯉꯩ ꯐꯥꯎꯕ ꯁ꯭ꯀ꯭ꯋꯥꯠ ꯇꯧꯒꯅꯨ꯫',
    'Naba phatringei phaoba squat touganu.',
    'ꯈꯨꯛꯎ ꯑꯃꯁꯨꯡ ꯂꯦꯡꯕꯥꯟꯗ ꯅꯥꯕ ꯂꯩꯇꯦ꯫',
  ],
  'ne-IN': [
    'दुखाइ नहटेसम्म घुँडा धेरै नखुम्च्याउनुहोस्।',
    'Dukhai nahatesamma ghunda dherai nakhumchyaunuhos.',
    'घुँडा र काँधमा दुखाइ छैन।',
  ],
  'sa-IN': [
    'यावत् पीडा न शाम्यति तावत् जानुनी अधिकं न नमयेत्।',
    'Yavat pida na shamyati tavat januni adhikam na namayet.',
    'जानुनि स्कन्धे च पीडा नास्ति।',
  ],
  'sat-IN': [
    'ᱦᱟᱹᱥᱩ ᱵᱟᱝ ᱠᱚᱢ ᱦᱟᱹᱵᱤᱡ ᱥᱠᱣᱟᱴ ᱟᱞᱚᱢ ᱠᱚᱨᱟᱣᱟ᱾',
    'Hasu bang kom habij squat alom korawa.',
    'ᱜᱚᱱᱴᱷᱮ ᱟᱨ ᱛᱟᱨᱮᱱ ᱨᱮ ᱦᱟᱹᱥᱩ ᱵᱟᱝ ᱢᱮᱱᱟᱜᱼᱟ᱾',
  ],
  'sd-IN': [
    'جيستائين سور گهٽ نه ٿئي گوڏا گهڻا نه موڙيو.',
    'Jestain soor ghat na thie goda ghana na moriyo.',
    'گوڏن ۽ ڪلهن ۾ سور ناهي.',
  ],
  'ur-IN': [
    'جب تک درد ختم نہیں ہوتا گھٹنے زیادہ نہ موڑیں۔',
    'Jab tak dard khatam nahin hota ghutne zyada na morein.',
    'گھٹنوں اور کندھوں میں درد نہیں ہے۔',
  ],
} satisfies Record<DocumentLanguage, [native: string, latin: string, denial: string]>

const limits = Object.entries(examples).flatMap(([language_code, [native, latin]]) => [
  { language_code, note: native },
  { language_code, note: latin },
])

it.each(limits)('keeps limits pending recovery in $language_code — $note', ({ language_code, note }) => {
  const proposal = { is_medical_note: true, language_code }
  expect(extractComfortResult(note, {
    ...proposal, outcome: 'restrictions', guardrails: ['knee-gentle'], summary: note,
  })).toMatchObject({ outcome: 'restrictions', guardrails: ['knee-gentle'] })
  expect(extractComfortResult(note, {
    ...proposal, outcome: 'none', guardrails: [],
  })).toMatchObject({ outcome: 'restrictions', guardrails: ['knee-gentle'] })
  expect(extractComfortResult(note, { language_code, guardrails: ['knee-gentle'] }))
    .toMatchObject({ outcome: 'restrictions', guardrails: ['knee-gentle'] })
})

const knee = 'knee-gentle'
const shoulder = 'shoulder-gentle'
const both = { outcome: 'restrictions', guardrails: [knee, shoulder], tags: ['gentle_knees', 'gentle_shoulders'] }

it.each([
  ['No overhead movement until a shoulder tear is ruled out.', shoulder],
  ['No overhead activity due to shoulder pain.', shoulder],
  ['No deep knee flexion due to knee pain.', knee],
  ['No overhead activities because of a shoulder injury.', shoulder],
  ['No knee flexion following a knee sprain.', knee],
  ['No overhead arm movements due to shoulder pain.', shoulder],
  ['No strenuous overhead activity because of a shoulder injury.', shoulder],
  ['No repetitive knee flexion owing to knee pain.', knee],
  ['భుజం నొప్పి కారణంగా చేతులు తలపైకి ఎత్తకండి.', shoulder],
  ['தோள் வலி காரணமாகக் கைகளைத் தலைக்கு மேலே உயர்த்தாதீர்கள்.', shoulder],
  ['কাঁধে ব্যথার কারণে মাথার উপরে হাত তুলবেন না।', shoulder],
  ['खांदा दुखत असल्यामुळे हात डोक्यावर उचलू नका.', shoulder],
  ['گھٹنے میں درد کی وجہ سے گھٹنے زیادہ نہ موڑیں۔', knee],
])('keeps the movement prohibited in “%s” even when a symptom explains it', (note, id) => {
  expect(noteEvidence(note)).toMatchObject({ onlyDenials: false, supported: [id] })
  for (const proposal of [
    { outcome: 'restrictions', guardrails: [id], summary: note },
    { outcome: 'none', guardrails: [], summary: 'No restrictions.' },
    { outcome: 'uncertain', guardrails: [] },
    { outcome: 'restrictions', guardrails: [] },
    { guardrails: [] },
  ]) {
    const result = extractComfortResult(note, { is_medical_note: true, ...proposal })
    expect(result).toMatchObject({ outcome: 'restrictions', guardrails: [id] })
    const standing = practicePlan('surya', result.guardrails).ids.map(index => poses[index].slug)
    expect(standing).not.toContain(id === shoulder ? 'raised-arms' : 'chair')
  }
})

it.each([
  ['en-IN', 'Knee pain.', 'Avoid overhead lifting.'],
  ['en-IN', 'No deep knee flexion.', 'No overhead activity.'],
  ['hi-IN', 'घुटने ज़्यादा न मोड़ें।', 'हाथ सिर से ऊपर मत उठाएँ।'],
  ['te-IN', 'మోకాళ్లు ఎక్కువగా వంచవద్దు.', 'చేతులు తలపైకి ఎత్తకండి.'],
  ['ta-IN', 'முழங்காலை அதிகமாக வளைக்க வேண்டாம்.', 'கைகளைத் தலைக்கு மேலே உயர்த்தாதீர்கள்.'],
  ['bn-IN', 'হাঁটু বেশি ভাঁজ করবেন না।', 'মাথার ওপরে হাত তুলবেন না।'],
  ['bn-IN', 'হাঁটু বেশি ভাঁজ করতে নেই।', 'মাথার উপরে হাত তুলতে নেই।'],
  ['mr-IN', 'गुडघे जास्त वाकवू नका.', 'हात डोक्यावर उचलू नका.'],
  ['gu-IN', 'ઘૂંટણ વધારે ન વાળો.', 'માથા ઉપર હાથ ઊંચા ન કરો.'],
  ['kn-IN', 'ಮೊಣಕಾಲು ಹೆಚ್ಚು ಬಗ್ಗಿಸಬೇಡಿ.', 'ತಲೆಯ ಮೇಲೆ ಕೈಗಳನ್ನು ಎತ್ತಬೇಡಿ.'],
  ['ml-IN', 'കാൽമുട്ട് അധികം മടക്കരുത്.', 'തലയ്ക്ക് മുകളിൽ കൈകൾ ഉയർത്തരുത്.'],
  ['od-IN', 'ଆଣ୍ଠୁ ବେଶି ମୋଡ଼ନ୍ତୁ ନାହିଁ।', 'ମୁଣ୍ଡ ଉପରକୁ ହାତ ଉଠାନ୍ତୁ ନାହିଁ।'],
  ['pa-IN', 'ਗੋਡੇ ਜ਼ਿਆਦਾ ਨਾ ਮੋੜੋ।', 'ਸਿਰ ਤੋਂ ਉੱਪਰ ਹੱਥ ਨਾ ਚੁੱਕੋ।'],
  ['as-IN', 'আঁঠু বেছিকৈ নভঙাব।', 'মূৰৰ ওপৰলৈ হাত নুঠাব।'],
  ['ne-IN', 'घुँडा धेरै नखुम्च्याउनुहोस्।', 'हात टाउकोमाथि नउठाउनुहोस्।'],
  ['ur-IN', 'گھٹنے زیادہ نہ موڑیں۔', 'سر سے اوپر ہاتھ نہ اٹھائیں۔'],
])('recovers both regions from empty and partial %s proposals for “%s %s”', (language_code, first, second) => {
  const note = first + ' ' + second
  for (const [guardrails, summary] of [[[], ''], [[knee], first], [[shoulder], second]] as const) {
    const scan = extractComfortResult(note, {
      is_medical_note: true, language_code, outcome: guardrails.length ? 'restrictions' : 'none', guardrails, summary,
    })
    expect(scan).toMatchObject(both)
    expect(scan.summary).not.toBe(summary)
    expect(extractComfortResult(note, { language_code, outcome: 'uncertain', guardrails })).toMatchObject(both)
  }
})

it.each([
  'No pain on overhead activity.', 'No overhead arm pain.', 'No restrictions on deep knee flexion.',
  'No knee pain with deep flexion.', 'No overhead activity restrictions.', 'No shoulder soreness.',
  'భుజం నొప్పి లేదు.', 'মাথার ওপরে হাত তুললে কাঁধে ব্যথা নেই।',
])('does not turn a symptom denial or clearance into a prohibition in “%s”', note => {
  expect(extractComfortResult(note, { is_medical_note: true, outcome: 'none', guardrails: [] }))
    .toMatchObject({ outcome: 'none', guardrails: [], tags: [] })
})

it.each(Object.entries(examples))('keeps the native %s limit in a partially extracted mixed note', (language_code, [native]) => {
  expect(extractComfortResult(native + ' Avoid overhead lifting.', {
    is_medical_note: true, language_code, outcome: 'restrictions', guardrails: [shoulder],
  })).toMatchObject(both)
})

it('reconciles omissions and denied proposals independently across all regions', () => {
  const note = 'No back pain. Knee pain. Avoid overhead lifting. I need a chair to stand.'
  expect(extractComfortResult(note, { guardrails: [knee, 'back-gentle'], summary: 'Protect the knees and back.' }))
    .toMatchObject({
      outcome: 'restrictions', guardrails: [knee, shoulder, 'balance-support'],
      tags: ['gentle_knees', 'gentle_shoulders', 'no_balance_holds'],
    })
})

it.each(Object.entries(examples))('shares a denial across body regions in %s', (language_code, [, , note]) => {
  expect(extractComfortResult(note, {
    is_medical_note: true, language_code, outcome: 'restrictions', guardrails: ['shoulder-gentle'],
  })).toMatchObject({ outcome: 'none', guardrails: [] })
  expect(extractComfortResult(note, { language_code, guardrails: ['shoulder-gentle'] }))
    .toMatchObject({ outcome: 'none', guardrails: [] })

  // A blanket rejection would pass the check above, but would also erase
  // unrelated restrictions when the denial appears in a summary.
  const evidence = noteEvidence(note)
  expect(evidence.contradicts('knee-gentle', 'summary')).toBe(true)
  expect(evidence.contradicts('shoulder-gentle', 'summary')).toBe(true)
  expect(evidence.contradicts('back-gentle', 'summary')).toBe(false)
})
