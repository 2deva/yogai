import { poses, type Language, type Slug } from '../catalog'
import { comfortMode } from './comfort'
import { poseName } from './guidedLines'

type Code = Exclude<Language, 'unknown'>
type Protection = 'shoulder-gentle' | 'knee-gentle' | 'back-gentle' | 'balance-support'

const anyOf = (...patterns: RegExp[]) => new RegExp(patterns.map(p => p.source).join('|'), 'iu')

// Reviewed, neutral routine goals, one per voice language.
const neutralGoal: Record<Code, string> = {
  'en-IN': 'Move gently with your breath.',
  'hi-IN': 'साँस के साथ धीरे-धीरे हिलें।',
  'te-IN': 'శ్వాసకు అనుగుణంగా నెమ్మదిగా కదలండి.',
  'ta-IN': 'மூச்சுக்கு ஏற்ப மெதுவாக அசையுங்கள்.',
  'kn-IN': 'ಉಸಿರಿನೊಂದಿಗೆ ನಿಧಾನವಾಗಿ ಚಲಿಸಿ.',
  'ml-IN': 'ശ്വാസത്തിനൊപ്പം പതുക്കെ നീങ്ങുക.',
  'bn-IN': 'শ্বাসের তালে ধীরে নড়াচড়া করুন।',
  'gu-IN': 'શ્વાસની સાથે ધીમે ધીમે હલો.',
  'mr-IN': 'श्वासाच्या तालावर हळूहळू हालचाल करा.',
  'pa-IN': 'ਸਾਹ ਦੇ ਨਾਲ ਹੌਲੀ ਹੌਲੀ ਹਿੱਲੋ।',
  'od-IN': 'ଶ୍ୱାସ ସହିତ ଧୀରେ ଧୀରେ ଚଳନ କରନ୍ତୁ।',
}

// Movements each protection keeps out of a routine, named in the 11 voice
// languages. Pose names are checked separately from the catalog.
const movements: Record<Protection, RegExp> = {
  'shoulder-gentle': anyOf(
    /over[- ]?head|above (?:(?:the|your|my) )?(?:head|shoulders?)|arms? (?:up|high)|raise (?:both |your |the )?(?:arms?|hands?)|lift (?:both |your |the )?(?:arms?|hands?)|reach(?:ing)? (?:up|high)|arms? overhead/,
    /सिर के ऊपर|सिर से ऊपर|हाथ ऊपर|हाथों को ऊपर|ऊपर उठा|कंधों से ऊपर|हाथों को सिर/,
    /తలపైకి|తల పైకి|తలపై|తల మీదుగా|చేతులు పైకి|చేతులను పైకి|భుజాల పైకి|తలకు పైన/,
    /தலைக்கு மேல்|தலைக்குமேல்|கைகளை மேலே|கைகளை உயர்த்த|தோளுக்கு மேல்/,
    /ತಲೆಯ ಮೇಲೆ|ತಲೆಯ ಮೇಲಕ್ಕೆ|ಕೈಗಳನ್ನು ಮೇಲಕ್ಕೆ|ಕೈ ಮೇಲಕ್ಕೆ|ಭುಜದ ಮೇಲೆ/,
    /തലയ്ക്ക് മുകളിൽ|തലയ്ക്കു മുകളിൽ|കൈകൾ ഉയർത്ത|കൈകൾ മുകളിലേക്ക്|തോളിന് മുകളിൽ/,
    /মাথার ওপর|মাথার উপর|হাত উপরে|হাত তুল|কাঁধের ওপর|কাঁধের উপর/,
    /માથાથી ઉપર|માથા ઉપર|હાથ ઉપર|હાથ ઊંચ|ખભાથી ઉપર/,
    /डोक्याच्या वर|डोक्यावर|हात वर|हात उचल|खांद्याच्या वर/,
    /ਸਿਰ ਤੋਂ ਉੱਪਰ|ਸਿਰ ਉੱਪਰ|ਹੱਥ ਉੱਪਰ|ਹੱਥ ਚੁੱਕ|ਮੋਢਿਆਂ ਤੋਂ ਉੱਪਰ/,
    /ମୁଣ୍ଡ ଉପର|ମୁଣ୍ଡ ଉପରକୁ|ହାତ ଉପର|ହାତ ଉଠା|କାନ୍ଧ ଉପର/,
      /(?:बाँहें|बाहें|हाथ|भुजाएँ) ऊपर|ऊपर उठा|ऊपर ले जा/,
    /చేతులు పైక|చేతులను పైక|పైకెత్త|చేతులు పైకెత్త/,
    /கைகளை.{0,8}மேலே|கைகளை.{0,8}உயர்த்த|மேலே தூக்க/,
    /ಕೈಗಳನ್ನು.{0,6}ಮೇಲ|ಮೇಲಕ್ಕೆತ್ತಿ|ಮೇಲೆತ್ತಿ/,
    /കൈകളും ഉയർത്ത|കൈകൾ ഉയർത്ത|ഉയർത്തൂ/,
    /হাত ওপরে|হাত উপরে|ওপরে তুল|উপরে তুল/,
    /હાથ ઉપર|ઉપર લાવ/,
    /हात वर|वर उचल/,
    /ਬਾਹਾਂ ਉੱਪਰ|ਹੱਥ ਉੱਪਰ|ਉੱਪਰ ਚੁੱਕ/,
    /ହାତ ଉପର|ଉପରକୁ ଉଠା/,
),
  'knee-gentle': anyOf(
    /deep(?:ly)? (?:knee|bend)|bend (?:your |the )?knees|knees? (?:deeply )?bent|squat|kneel|lunge|chair pose/,
    /घुटने मोड़|घुटनों को मोड़|गहरी|उकड़|स्क्व[ाैॉ]ट|घुटने झुका/,
    /మోకాళ్లు వంచ|మోకాళ్ళు వంచ|మోకాలు వంచ|లోతుగా|స్క్వాట్|కూర్చునే భంగిమ/,
    /முழங்கால்.{0,4}வளை|முழங்கால்களை வளை|ஆழமாக|ஸ்குவாட்|மண்டியிட/,
    /ಮೊಣಕಾಲು.{0,6}ಬಗ್ಗ|ಮೊಣಕಾಲುಗಳನ್ನು ಬಗ್ಗ|ಆಳವಾಗಿ|ಸ್ಕ್ವಾಟ್/,
    /കാൽമുട്ട്.{0,6}മടക്ക|കാൽമുട്ടുകൾ മടക്ക|ആഴത്തിൽ|സ്ക്വാട്ട്/,
    /হাঁটু.{0,6}ভাঁজ|হাঁটু মুড়|গভীর|স্কোয়াট/,
    /ઘૂંટણ.{0,6}વાળ|ઊંડ|સ્ક્વોટ/,
    /गुडघे.{0,6}वाक|गुडघे दुमड|खोल|स्क्व[ाैॉ]ट/,
    /ਗੋਡੇ.{0,6}ਮੋੜ|ਡੂੰਘ|ਸਕੁਐਟ/,
    /ଆଣ୍ଠୁ.{0,6}ମୋଡ|ଗଭୀର|ସ୍କ୍ୱାଟ/,
      /घुटने मोड़|घुटने मोड़कर/,
    /మోకాళ్లు వంచ|మోకాళ్ళు వంచ/,
    /முழங்கால்.{0,8}மடக்க|முழங்கால்களை மடக்க/,
    /ಮೊಣಕಾಲು.{0,8}ಬಾಗಿಸ/,
    /കാൽമുട്ടു.{0,4} മടക്ക|കാൽമുട്ടുകൾ മടക്ക/,
    /হাঁটু ভাঁজ/,
    /ઘૂંટણ વાળ/,
    /गुडघे वाक/,
    /ਗੋਡੇ ਮੋੜ/,
    /ଆଣ୍ଠୁ ମୋଡ/,
),
  'back-gentle': anyOf(
    /twist|forward (?:bend|fold)|side bend|back ?bend|deep bend|bend (?:your |the )?(?:back|spine|torso)|arch/,
    /मोड़|झुक|आगे की ओर|कमर|रीढ़|पीठ को/,
    /మెలితిప్ప|వంగ|ముందుకు వంచ|పక్కకు వంచ|నడుము|వెన్ను/,
    /முறுக்க|குனி|முன்னால் வளை|பக்கவாட்டில் வளை|முதுகு/,
    /ತಿರುಚ|ಬಾಗ|ಮುಂದಕ್ಕೆ ಬಗ್ಗ|ಪಕ್ಕಕ್ಕೆ ಬಾಗ|ಬೆನ್ನ/,
    /തിരിഞ്ഞ|കുനിയ|മുന്നോട്ട്|വശത്തേക്ക്|നടുവ്|മുതുക/,
    /মোচড়|ঝুঁক|সামনে ঝুঁক|পাশে ঝুঁক|কোমর|পিঠ/,
    /મરડ|ઝૂક|આગળ નમ|બાજુમાં વળ|કમર|પીઠ/,
    /पिळवट|वाक|पुढे वाक|बाजूला वाक|कंबर|पाठ/,
    /ਮਰੋੜ|ਝੁਕ|ਅੱਗੇ ਝੁਕ|ਪਾਸੇ ਝੁਕ|ਲੱਕ|ਪਿੱਠ/,
    /ମୋଡ|ନଇଁ|ଆଗକୁ ନଇଁ|ପାର୍ଶ୍ୱ|ଅଣ୍ଟା|ପିଠି/,
  ),
  'balance-support': anyOf(
    /balanc|one leg|single[- ]leg|one foot|tree pose/,
    /संतुलन|एक पैर|एक टांग|एक पाँव|वृक्ष/,
    /సమతుల్య|ఒక కాలు|ఒంటి కాలు|చెట్టు/,
    /சமநிலை|ஒரு கால்|மரம்/,
    /ಸಮತೋಲನ|ಒಂದು ಕಾಲ|ಮರ/,
    /സന്തുലിത|ബാലൻസ്|ഒറ്റക്കാല|ഒരു കാൽ|മരം/,
    /ভারসাম্য|এক পা|এক পায়ে|গাছ/,
    /સંતુલન|એક પગ|વૃક્ષ/,
    /संतुलन|तोल|एका पाया|वृक्ष/,
    /ਸੰਤੁਲਨ|ਇੱਕ ਲੱਤ|ਇੱਕ ਪੈਰ|ਰੁੱਖ/,
    /ସନ୍ତୁଳନ|ଗୋଟିଏ ଗୋଡ|ଏକ ଗୋଡ|ବୃକ୍ଷ/,
  ),
}

// Poses whose defining movement a protection removes or softens.
const protectedPoses: Record<Protection, Slug[]> = {
  'shoulder-gentle': ['raised-arms'],
  'knee-gentle': ['tree', 'chair', 'warrior-i', 'warrior-ii', 'goddess'],
  'back-gentle': ['standing-side-bend', 'triangle', 'seated-side-stretch'],
  'balance-support': ['tree'],
}

function namesPose(text: string, slug: Slug, code: Code) {
  const lower = text.toLocaleLowerCase()
  return [poses.find(p => p.slug === slug)!.name, poseName(slug, code)]
    .some(name => lower.includes(name.normalize('NFC').toLocaleLowerCase()))
}

export function goalContradictsProtection(goal: string, guardrails: readonly string[], code: Code) {
  const mode = comfortMode(guardrails)
  const active = (Object.keys(movements) as Protection[]).filter(id => mode.guardrails.includes(id))
  const text = goal.normalize('NFC')
  return active.some(id => movements[id].test(text) ||
    protectedPoses[id].some(slug => namesPose(text, slug, code)))
}

// Replace a generated goal that asks for a protected movement with neutral,
// reviewed copy in the routine's language.
export function safeRoutineGoal(goal: string, guardrails: readonly string[], code: Code) {
  return guardrails.length && goalContradictsProtection(goal, guardrails, code) ? neutralGoal[code] : goal
}
