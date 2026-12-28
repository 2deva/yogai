import { expect, it } from 'vitest'
import { extractComfortResult } from '../api/vision'
import { noteEvidence } from '../server/noteEvidence'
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
