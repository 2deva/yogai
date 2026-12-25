import { breath, poses, type Language, type Slug } from '../catalog'
import type { Side } from './mirrorMath'

type Script = {
  name: string
  setup: string | ((right: boolean) => string)
  breath: string
  release: string
  modification: string
}
type Lines = Omit<Script, 'setup' | 'name'> & { setup: string; transition: string }

const hindi: Record<Slug, Script> = {
  mountain: {
    name: 'ताड़ासन',
    setup: 'पैर पास रखकर सीधे खड़े हो जाइए। बाँहें ढीली छोड़िए।',
    breath: 'धीरे साँस लीजिए। हर साँस के साथ रीढ़ को लंबा होने दीजिए।',
    release: 'कंधे ढीले छोड़िए और थोड़ा आराम कीजिए।',
    modification: 'पैरों में थोड़ा फ़ासला रखिए। चाहें तो दीवार का सहारा लीजिए।',
  },
  'raised-arms': {
    name: 'ऊर्ध्व हस्तासन',
    setup: 'साँस लेते हुए दोनों बाँहें ऊपर उठाइए। हथेलियाँ आमने-सामने रखें।',
    breath: 'साँस सहज रखिए और उँगलियों को हल्के से ऊपर खींचिए।',
    release: 'साँस छोड़ते हुए धीरे से दोनों हाथ नीचे लाइए।',
    modification: 'हाथ कंधों तक ही उठाइए, चाहें तो एक-एक करके।',
  },
  'five-pointed-star': {
    name: 'तारा आसन',
    setup: 'पैर फैलाइए और दोनों बाँहें कंधों की ऊँचाई पर खोलिए।',
    breath: 'आराम से साँस लेते रहिए। दोनों तरफ़ हल्का खिंचाव महसूस कीजिए।',
    release: 'साँस छोड़ते हुए हाथ नीचे लाइए और पैर पास ले आइए।',
    modification: 'पैर थोड़े पास ले आइए और हाथ कमर पर रखिए।',
  },
  'warrior-ii': {
    name: 'वीरभद्रासन दो',
    setup: right => `पैर फैलाइए, ${right ? 'दायाँ' : 'बायाँ'} घुटना मोड़िए और बाँहें दोनों तरफ़ खोलिए।`,
    breath: 'साँस धीमी रखिए। कंधे ढीले छोड़कर बाँहें फैलाए रखिए।',
    release: 'साँस लेते हुए आगे का पैर सीधा कीजिए और बाँहें नीचे लाइए।',
    modification: 'पैरों का फ़ासला कम कीजिए और घुटना बस थोड़ा मोड़िए।',
  },
  goddess: {
    name: 'उत्कट कोणासन',
    setup: 'पैर फैलाकर पंजे बाहर की ओर घुमाइए और दोनों घुटने मोड़िए।',
    breath: 'तलवों को ज़मीन पर टिकाए रखिए। साँस सहज चलने दीजिए।',
    release: 'साँस लेते हुए घुटने सीधे कीजिए और पैर पास ले आइए।',
    modification: 'घुटने हल्के से मोड़िए। चाहें तो कुर्सी का सहारा लीजिए।',
  },
  'standing-side-bend': {
    name: 'पार्श्व ताड़ासन',
    setup: right => right
      ? 'बाईं बाँह ऊपर उठाइए और धीरे से दाईं ओर झुकिए।'
      : 'दाईं बाँह ऊपर उठाइए और धीरे से बाईं ओर झुकिए।',
    breath: 'धीरे साँस लीजिए। कमर के एक तरफ़ का खिंचाव महसूस कीजिए।',
    release: 'साँस लेते हुए सीधे हो जाइए और हाथ नीचे लाइए।',
    modification: 'एक हाथ कमर पर रखिए और बस थोड़ा सा झुकिए।',
  },
  tree: {
    name: 'वृक्षासन',
    setup: right => `नज़र एक जगह टिकाइए। ${right ? 'दायाँ तलवा बाईं' : 'बायाँ तलवा दाईं'} पिंडली पर रखिए।`,
    breath: 'उसी बिंदु पर नज़र रखिए और आराम से साँस लेते रहिए।',
    release: 'साँस छोड़ते हुए पैर धीरे से ज़मीन पर रखिए।',
    modification: 'पंजा ज़मीन पर टिकाए रखिए या दीवार का सहारा लीजिए।',
  },
  triangle: {
    name: 'त्रिकोणासन',
    setup: right => `पैर फैलाइए। ${right ? 'दाईं' : 'बाईं'} ओर हाथ बढ़ाते हुए धीरे से झुकिए।`,
    breath: 'साँस सहज रखिए और कमर के दोनों ओर लंबाई महसूस कीजिए।',
    release: 'साँस लेते हुए सीधे हो जाइए और पैर पास लाइए।',
    modification: 'नीचे वाला हाथ पिंडली पर या योग ब्लॉक पर टिकाइए।',
  },
  chair: {
    name: 'उत्कटासन',
    setup: 'घुटने मोड़कर ऐसे बैठिए जैसे पीछे कुर्सी हो। बाँहें ऊपर उठाइए।',
    breath: 'वज़न एड़ियों पर रखिए और आराम से साँस लेते रहिए।',
    release: 'साँस लेते हुए खड़े हो जाइए और बाँहें नीचे लाइए।',
    modification: 'घुटने बस थोड़े मोड़िए या कुर्सी पर बैठ जाइए।',
  },
  'warrior-i': {
    name: 'वीरभद्रासन एक',
    setup: right => `${right ? 'बायाँ' : 'दायाँ'} पैर पीछे रखिए, आगे का घुटना मोड़िए और बाँहें उठाइए।`,
    breath: 'साँस धीमी रखिए। पैर टिकाए रखकर सीना हल्का सा उठाइए।',
    release: 'साँस छोड़ते हुए आगे का पैर सीधा कीजिए और पीछे वाला पैर आगे लाइए।',
    modification: 'दोनों पैरों में कम फ़ासला रखिए और हाथ कमर पर रखिए।',
  },
}

const telugu: Record<Slug, Script> = {
  mountain: {
    name: 'తాడాసనం',
    setup: 'పాదాలు దగ్గరగా ఉంచి నిటారుగా నిలబడండి. చేతులు వదులుగా ఉంచండి.',
    breath: 'నెమ్మదిగా ఊపిరి పీల్చుకుంటూ వెన్నెముకను మరికాస్త నిటారుగా ఉంచండి.',
    release: 'భుజాలు వదులుగా వదిలి కాసేపు విశ్రాంతి తీసుకోండి.',
    modification: 'పాదాల మధ్య కొద్దిగా ఖాళీ ఉంచండి. కావాలంటే గోడను పట్టుకోండి.',
  },
  'raised-arms': {
    name: 'ఊర్ధ్వ హస్తాసనం',
    setup: 'ఊపిరి పీల్చుకుంటూ చేతులు పైకెత్తండి. అరచేతులు ఎదురెదురుగా ఉంచండి.',
    breath: 'నిదానంగా శ్వాస తీసుకుంటూ చేతి వేళ్లను మెల్లగా పైకి చాచండి.',
    release: 'ఊపిరి వదులుతూ రెండు చేతులూ మెల్లగా దించండి.',
    modification: 'భుజాల ఎత్తు వరకే చేతులు ఎత్తండి. కావాలంటే ఒక్కో చెయ్యి ఎత్తండి.',
  },
  'five-pointed-star': {
    name: 'నక్షత్రాసనం',
    setup: 'కాళ్లు వెడంగా పెట్టి రెండు చేతులూ భుజాల ఎత్తులో పక్కలకు చాచండి.',
    breath: 'హాయిగా శ్వాస తీసుకుంటూ రెండు వైపులా చేతులు చాచి ఉంచండి.',
    release: 'ఊపిరి వదులుతూ చేతులు దించి పాదాలు దగ్గరకు తీసుకురండి.',
    modification: 'పాదాలు కాస్త దగ్గరగా పెట్టి చేతులు నడుముపై ఉంచండి.',
  },
  'warrior-ii': {
    name: 'రెండో వీరభద్రాసనం',
    setup: right => `కాళ్లు వెడంగా పెట్టండి. ${right ? 'కుడి' : 'ఎడమ'} మోకాలు వంచి చేతులు పక్కలకు చాచండి.`,
    breath: 'నెమ్మదిగా శ్వాస తీసుకోండి. భుజాలు సడలించి చేతులు చాచి ఉంచండి.',
    release: 'ఊపిరి పీల్చుకుంటూ ముందు కాలు నిటారుగా చేసి చేతులు దించండి.',
    modification: 'పాదాల మధ్య దూరం తగ్గించి ముందు మోకాలు కాస్తే వంచండి.',
  },
  goddess: {
    name: 'ఉత్కట కోణాసనం',
    setup: 'కాళ్లు వెడంగా పెట్టి పాదాలు బయటికి తిప్పండి. మోకాళ్లు వంచండి.',
    breath: 'పాదాలు నేలకు ఆనించి నిదానంగా శ్వాస తీసుకోండి.',
    release: 'ఊపిరి పీల్చుకుంటూ కాళ్లు నిటారుగా చేసి పాదాలు దగ్గరకు తీసుకురండి.',
    modification: 'మోకాళ్లు కొద్దిగా వంచండి. కావాలంటే కుర్చీని పట్టుకోండి.',
  },
  'standing-side-bend': {
    name: 'పార్శ్వ తాడాసనం',
    setup: right => right
      ? 'ఎడమ చెయ్యి పైకెత్తి మెల్లగా కుడి వైపు వంగండి.'
      : 'కుడి చెయ్యి పైకెత్తి మెల్లగా ఎడమ వైపు వంగండి.',
    breath: 'నెమ్మదిగా ఊపిరి పీల్చుకుంటూ నడుము పక్కగా సాగడాన్ని గమనించండి.',
    release: 'ఊపిరి పీల్చుకుంటూ నిటారుగా నిలబడి చెయ్యి దించండి.',
    modification: 'ఒక చెయ్యి నడుముపై ఉంచి కొద్దిగా మాత్రమే వంగండి.',
  },
  tree: {
    name: 'వృక్షాసనం',
    setup: right => `ఒకే చోట దృష్టి నిలపండి. ${right ? 'కుడి పాదం ఎడమ' : 'ఎడమ పాదం కుడి'} కాలి పిక్కకు ఆనించండి.`,
    breath: 'చూపు అక్కడే నిలిపి నిదానంగా శ్వాస తీసుకుంటూ ఉండండి.',
    release: 'ఊపిరి వదులుతూ పాదాన్ని మెల్లగా నేలపై పెట్టండి.',
    modification: 'కాలి వేళ్లు నేలపై ఉంచండి లేదా గోడను పట్టుకోండి.',
  },
  triangle: {
    name: 'త్రికోణాసనం',
    setup: right => `కాళ్లు వెడంగా పెట్టి ${right ? 'కుడి' : 'ఎడమ'} వైపు చెయ్యి చాస్తూ మెల్లగా వంగండి.`,
    breath: 'నిదానంగా శ్వాస తీసుకుంటూ నడుము రెండు వైపులా సాగడాన్ని గమనించండి.',
    release: 'ఊపిరి పీల్చుకుంటూ పైకి వచ్చి పాదాలు దగ్గరకు తీసుకురండి.',
    modification: 'కింది చేతిని మోకాలి కాస్త కింద లేదా యోగా బ్లాక్‌పై ఆనించండి.',
  },
  chair: {
    name: 'ఉత్కటాసనం',
    setup: 'కుర్చీలో కూర్చున్నట్టు మోకాళ్లు వంచి వెనక్కి కూర్చోండి. చేతులు పైకెత్తండి.',
    breath: 'బరువు మడమలపై ఉంచి హాయిగా శ్వాస తీసుకోండి.',
    release: 'ఊపిరి పీల్చుకుంటూ నిటారుగా నిలబడి చేతులు దించండి.',
    modification: 'మోకాళ్లు కొద్దిగా వంచండి లేదా కుర్చీలో కూర్చోండి.',
  },
  'warrior-i': {
    name: 'మొదటి వీరభద్రాసనం',
    setup: right => `${right ? 'ఎడమ' : 'కుడి'} పాదం వెనక్కి పెట్టండి. ముందు మోకాలు వంచి చేతులు పైకెత్తండి.`,
    breath: 'నెమ్మదిగా ఊపిరి పీల్చుకోండి. పాదాలు నేలకు ఆనించి ఛాతీని కాస్త లేపండి.',
    release: 'ఊపిరి వదులుతూ ముందు కాలు నిటారుగా చేసి వెనుక పాదం ముందుకు తీసుకురండి.',
    modification: 'పాదాల మధ్య దూరం తగ్గించి చేతులు నడుముపై ఉంచండి.',
  },
}

// Keep the coach speaking in the selected language even where only general
// guidance is available. The instructor video demonstrates the specific pose.
type OtherLanguage = Exclude<Language, 'unknown' | 'en-IN' | 'hi-IN' | 'te-IN'>
const prompts: Record<OtherLanguage, [setup: string, release: string, modification: string, shoulders: string]> = {
  'ta-IN': ['பார்த்தபடி மெதுவாக இந்த ஆசனத்தைச் செய்யுங்கள்.', 'மெதுவாக இயல்பு நிலைக்குத் திரும்புங்கள்.', 'வசதியான அளவுக்கு மட்டும் அசையுங்கள்.', 'கைகளைத் தோள் உயரத்துக்கு மேல் உயர்த்த வேண்டாம்.'],
  'kn-IN': ['ತೋರಿಸಿದಂತೆ ನಿಧಾನವಾಗಿ ಈ ಆಸನವನ್ನು ಮಾಡಿ.', 'ನಿಧಾನವಾಗಿ ಮೊದಲಿನ ಸ್ಥಿತಿಗೆ ಬನ್ನಿ.', 'ಆರಾಮವಾಗಿರುವಷ್ಟು ಮಾತ್ರ ಚಲಿಸಿ.', 'ಕೈಗಳನ್ನು ಭುಜದ ಎತ್ತರಕ್ಕಿಂತ ಮೇಲೆ ಎತ್ತಬೇಡಿ.'],
  'ml-IN': ['കാണുന്നതുപോലെ പതുക്കെ ഈ ആസനം ചെയ്യൂ.', 'പതുക്കെ പഴയ നിലയിലേക്ക് മടങ്ങൂ.', 'സൗകര്യമുള്ളത്ര മാത്രം നീങ്ങൂ.', 'കൈകൾ തോളിനേക്കാൾ മുകളിലേക്ക് ഉയർത്തരുത്.'],
  'bn-IN': ['দেখে দেখে আসনটি ধীরে করুন।', 'ধীরে ধীরে আগের অবস্থায় ফিরুন।', 'যতটা আরাম লাগে ততটাই করুন।', 'হাত কাঁধের চেয়ে উঁচুতে তুলবেন না।'],
  'mr-IN': ['दाखवल्याप्रमाणे हळूहळू आसन करा.', 'सावकाश पुन्हा मूळ स्थितीत या.', 'आरामात जमेल तितकीच हालचाल करा.', 'हात खांद्याच्या वर नेऊ नका.'],
  'gu-IN': ['બતાવ્યા પ્રમાણે ધીમે ધીમે આસન કરો.', 'ધીમે ધીમે મૂળ સ્થિતિમાં આવો.', 'આરામથી થાય એટલું જ કરો.', 'હાથ ખભાથી ઉપર ન ઉઠાવો.'],
  'pa-IN': ['ਵੇਖ ਕੇ ਹੌਲੀ ਹੌਲੀ ਇਹ ਆਸਣ ਕਰੋ।', 'ਹੌਲੀ ਹੌਲੀ ਪਹਿਲੀ ਸਥਿਤੀ ਵਿੱਚ ਆਓ।', 'ਜਿੰਨਾ ਆਰਾਮ ਨਾਲ ਹੁੰਦਾ ਹੈ, ਓਨਾ ਹੀ ਕਰੋ।', 'ਹੱਥ ਮੋਢਿਆਂ ਤੋਂ ਉੱਪਰ ਨਾ ਚੁੱਕੋ।'],
  'od-IN': ['ଦେଖି ଦେଖି ଧୀରେ ଏହି ଆସନ କରନ୍ତୁ।', 'ଧୀରେ ଧୀରେ ପୂର୍ବ ଅବସ୍ଥାକୁ ଫେରନ୍ତୁ।', 'ଯେତିକି ସୁବିଧା ଲାଗୁଛି ସେତିକି କରନ୍ତୁ।', 'କାନ୍ଧଠାରୁ ଉପରକୁ ହାତ ଉଠାନ୍ତୁ ନାହିଁ।'],
}

type MainLanguage = 'en-IN' | 'hi-IN' | 'te-IN'
const shoulderSetups: Partial<Record<Slug, Record<MainLanguage, Script['setup']>>> = {
  'raised-arms': {
    'en-IN': 'Keep your hands at or below shoulder height.',
    'hi-IN': 'हाथ कंधों की ऊँचाई तक ही उठाइए।',
    'te-IN': 'చేతులు భుజాల ఎత్తు వరకే ఎత్తండి.',
  },
  'five-pointed-star': {
    'en-IN': 'Step wide. Open your arms no higher than your shoulders.',
    'hi-IN': 'पैर फैलाइए। बाँहें दोनों तरफ़ कंधों की ऊँचाई तक ही खोलिए।',
    'te-IN': 'కాళ్లు వెడంగా పెట్టండి. చేతులు భుజాల ఎత్తు వరకే పక్కలకు చాచండి.',
  },
  'warrior-ii': {
    'en-IN': 'Step wide, bend the front knee and keep arms below shoulder height.',
    'hi-IN': 'पैर फैलाकर आगे का घुटना मोड़िए। बाँहें कंधों से नीचे रखिए।',
    'te-IN': 'కాళ్లు వెడంగా పెట్టి ముందు మోకాలు వంచండి. చేతులు భుజాల కింద ఉంచండి.',
  },
  goddess: {
    'en-IN': 'Toes out, hands on hips. Bend both knees gently.',
    'hi-IN': 'पंजे बाहर की ओर, हाथ कमर पर रखिए। धीरे से घुटने मोड़िए।',
    'te-IN': 'పాదాలు బయటికి తిప్పండి. చేతులు నడుముపై ఉంచి మోకాళ్లు వంచండి.',
  },
  'standing-side-bend': {
    'en-IN': right => `Hands on hips, lean gently to your ${right ? 'right' : 'left'}.`,
    'hi-IN': right => `हाथ कमर पर रखकर धीरे से ${right ? 'दाईं' : 'बाईं'} ओर झुकिए।`,
    'te-IN': right => `చేతులు నడుముపై ఉంచి ${right ? 'కుడి' : 'ఎడమ'} వైపు మెల్లగా వంగండి.`,
  },
  triangle: {
    'en-IN': right => `Lean to your ${right ? 'right' : 'left'}. Rest your top hand on your hip.`,
    'hi-IN': right => `${right ? 'दाईं' : 'बाईं'} ओर झुकिए। ऊपर वाला हाथ कमर पर ही रखिए।`,
    'te-IN': right => `${right ? 'కుడి' : 'ఎడమ'} వైపు వంగండి. పై చెయ్యి నడుముపై ఉంచండి.`,
  },
  chair: {
    'en-IN': 'Rest your hands on your hips and sit back gently.',
    'hi-IN': 'हाथ कमर पर रखकर घुटने मोड़िए, जैसे कुर्सी पर बैठ रहे हों।',
    'te-IN': 'చేతులు నడుముపై ఉంచి కుర్చీలో కూర్చున్నట్టు మోకాళ్లు వంచండి.',
  },
  'warrior-i': {
    'en-IN': 'Keep your hands on your hips and bend the front knee.',
    'hi-IN': 'हाथ कमर पर रखिए और आगे का घुटना मोड़िए।',
    'te-IN': 'చేతులు నడుముపై ఉంచి ముందు మోకాలు వంచండి.',
  },
}

function script(slug: Slug, code: MainLanguage): Script {
  if (code === 'hi-IN') return hindi[slug]
  if (code === 'te-IN') return telugu[slug]
  const pose = poses.find(p => p.slug === slug)!
  if (slug === 'standing-side-bend') return {
    ...pose,
    setup: right => right
      ? 'Raise your left arm and lean gently to your right.'
      : 'Raise your right arm and lean gently to your left.',
  }
  return pose
}

export function poseName(slug: Slug, code: MainLanguage) {
  return script(slug, code).name
}

// The standalone Telugu switch announcement is longer than the entire
// entry phase. Say the switch and the new side's setup as a single line.
export function inlineSideSwitch(language: Language, side: string | null) {
  return language === 'te-IN' && side?.toLowerCase() === 'left' ? 'మరో వైపు మారండి. ' : ''
}

export function guidedLines(
  slug: Slug,
  language: Language,
  guardrails: readonly string[] = [],
  side: Side = 'RIGHT',
): Lines {
  const code = language === 'unknown' ? 'en-IN' : language
  const gentle = guardrails.includes('shoulder-gentle')
  if (code !== 'hi-IN' && code !== 'te-IN' && code !== 'en-IN') {
    const [follow, release, modification, shoulders] = prompts[code]
    const setup = gentle ? shoulders : follow
    return { setup, breath: breath[code][1], release, modification, transition: setup }
  }
  const pose = script(slug, code)
  const instruction = (gentle && shoulderSetups[slug]?.[code]) || pose.setup
  const setup = inlineSideSwitch(code, side) +
    (typeof instruction === 'string' ? instruction : instruction(side === 'RIGHT'))
  const transition = code === 'hi-IN' ? `अब ${pose.name}। ${setup}`
    : code === 'te-IN' ? `ఇప్పుడు ${pose.name}. ${setup}`
      : `Next, ${pose.name}. ${setup}`
  return {
    setup, transition,
    breath: gentle && slug === 'raised-arms' ? script('mountain', code).breath : pose.breath,
    release: pose.release,
    modification: gentle && slug === 'raised-arms' ? setup : pose.modification,
  }
}
