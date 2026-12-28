import { findFlow, flowById, type FlowId, type Language } from '../../catalog'

type FlowCopy = { name: string; goal?: string; announcement?: string }
type GuidedId = 'desk-reset' | 'evening-unwind' | 'balance-basics'
type Translation = {
  announce: (name: string) => string
  next: string
} & Record<Exclude<FlowId, GuidedId>, string> & Record<GuidedId, [name: string, goal: string]>

// Keep the spoken introduction short so the first pose instruction follows straight away.
const translations: Record<Exclude<Language, 'unknown' | 'en-IN'>, Translation> = {
  'hi-IN': {
    announce: name => `अब ${name}।`,
    next: 'अगला सुझाया गया अभ्यास',
    desk: 'बैठकर सुकून के पल',
    surya: 'खड़े होकर सरल सूर्य अभ्यास',
    morning: 'सुबह की स्फूर्ति',
    'balance-strength': 'संतुलन और ताकत',
    'strength-mobility': 'ताकत और लचीलापन',
    full: 'दस आसनों का पूरा अभ्यास',
    'desk-reset': ['काम के बीच एक मिनट का विराम', 'बैठकर धीरे साँस लें और सीना खोलें।'],
    'evening-unwind': ['शाम का सुकून', 'धीमी साँसों के साथ बैठकर हल्का खिंचाव करें।'],
    'balance-basics': ['खड़े होकर संतुलन की शुरुआत', 'सरल आसनों में स्थिर खड़े रहना सीखें।'],
  },
  'te-IN': {
    announce: name => `ఇప్పుడు ${name}.`,
    next: 'తర్వాత చేయదగిన సాధన',
    desk: 'కూర్చుని కాసేపు విశ్రాంతి',
    surya: 'నిలబడి చేసే సరళమైన సూర్య సాధన',
    morning: 'ఉదయాన్నే ఉత్సాహం',
    'balance-strength': 'సమతుల్యం, బలం',
    'strength-mobility': 'బలం, కదలికల్లో సౌలభ్యం',
    full: 'పది ఆసనాల పూర్తి సాధన',
    'desk-reset': ['పని మధ్యలో ఒక నిమిషం విరామం', 'కూర్చుని నెమ్మదిగా శ్వాస తీసుకుంటూ ఛాతీని విప్పండి.'],
    'evening-unwind': ['సాయంత్రం హాయిగా విశ్రాంతి', 'కూర్చుని నెమ్మదిగా శ్వాస తీసుకుంటూ ఒళ్లు సున్నితంగా సాగదీయండి.'],
    'balance-basics': ['నిలబడి సమతుల్య సాధన', 'సులభమైన ఆసనాల్లో స్థిరంగా నిలబడటం నేర్చుకోండి.'],
  },
  'ta-IN': {
    announce: name => `இப்போது ${name}.`,
    next: 'அடுத்து பரிந்துரைக்கும் பயிற்சி',
    desk: 'அமர்ந்தபடி அமைதிப் பயிற்சி',
    surya: 'நின்றபடி எளிய சூரியப் பயிற்சி',
    morning: 'காலைப் புத்துணர்ச்சி',
    'balance-strength': 'சமநிலையும் வலிமையும்',
    'strength-mobility': 'வலிமையும் நெகிழ்வும்',
    full: 'பத்து ஆசனங்களின் முழுப் பயிற்சி',
    'desk-reset': ['வேலைக்கு இடையே ஒரு நிமிட ஓய்வு', 'அமர்ந்து மெதுவாக மூச்சை இழுத்து மார்பை விரிக்கவும்.'],
    'evening-unwind': ['மாலை நேர ஓய்வு', 'அமர்ந்தபடி மெதுவாகச் சுவாசித்து உடலை மெல்ல நீட்டுங்கள்.'],
    'balance-basics': ['நின்றபடி சமநிலைப் பயிற்சி', 'எளிய ஆசனங்களில் நிலையாக நிற்கக் கற்றுக்கொள்ளுங்கள்.'],
  },
  'kn-IN': {
    announce: name => `ಈಗ ${name}.`,
    next: 'ಮುಂದೆ ಮಾಡಬಹುದಾದ ಅಭ್ಯಾಸ',
    desk: 'ಕುಳಿತು ಮನಸ್ಸಿಗೆ ನೆಮ್ಮದಿ',
    surya: 'ನಿಂತು ಮಾಡುವ ಸರಳ ಸೂರ್ಯಾಭ್ಯಾಸ',
    morning: 'ಬೆಳಗಿನ ಉಲ್ಲಾಸ',
    'balance-strength': 'ಸಮತೋಲನ ಮತ್ತು ಬಲ',
    'strength-mobility': 'ಬಲ ಮತ್ತು ಚಲನೆಯ ಸುಲಭತೆ',
    full: 'ಹತ್ತು ಆಸನಗಳ ಪೂರ್ಣ ಅಭ್ಯಾಸ',
    'desk-reset': ['ಕೆಲಸದ ನಡುವೆ ಒಂದು ನಿಮಿಷದ ವಿರಾಮ', 'ಕುಳಿತು ನಿಧಾನವಾಗಿ ಉಸಿರಾಡುತ್ತಾ ಎದೆ ಹಿಗ್ಗಿಸಿ.'],
    'evening-unwind': ['ಸಂಜೆಯ ವಿಶ್ರಾಂತಿ', 'ಕುಳಿತು ನಿಧಾನವಾಗಿ ಉಸಿರಾಡುತ್ತಾ ಮೈಯನ್ನು ಮೃದುವಾಗಿ ಚಾಚಿ.'],
    'balance-basics': ['ನಿಂತು ಸಮತೋಲನದ ಅಭ್ಯಾಸ', 'ಸರಳ ಆಸನಗಳಲ್ಲಿ ಸ್ಥಿರವಾಗಿ ನಿಲ್ಲಲು ಕಲಿಯಿರಿ.'],
  },
  'ml-IN': {
    announce: name => `ഇനി ${name}.`,
    next: 'അടുത്തതായി ചെയ്യാവുന്ന പരിശീലനം',
    desk: 'ഇരുന്ന് അൽപം വിശ്രമം',
    surya: 'നിന്ന് ചെയ്യുന്ന ലളിതമായ സൂര്യാഭ്യാസം',
    morning: 'പ്രഭാതത്തിലെ ഉന്മേഷം',
    'balance-strength': 'സന്തുലനവും കരുത്തും',
    'strength-mobility': 'കരുത്തും മെയ്‌വഴക്കവും',
    full: 'പത്ത് ആസനങ്ങളുടെ പൂർണ പരിശീലനം',
    'desk-reset': ['ജോലിക്കിടെ ഒരു മിനിറ്റ് ഇടവേള', 'ഇരുന്ന് പതുക്കെ ശ്വാസമെടുത്ത് നെഞ്ച് വിരിക്കുക.'],
    'evening-unwind': ['വൈകുന്നേരത്തെ വിശ്രമം', 'ഇരുന്ന് പതുക്കെ ശ്വസിച്ച് ശരീരം മെല്ലെ നീട്ടുക.'],
    'balance-basics': ['നിന്നുകൊണ്ടുള്ള സന്തുലന പരിശീലനം', 'ലളിതമായ ആസനങ്ങളിൽ ഉറച്ചു നിൽക്കാൻ പഠിക്കൂ.'],
  },
  'bn-IN': {
    announce: name => `এবার ${name}।`,
    next: 'এরপর যে অনুশীলনটি করতে পারেন',
    desk: 'বসে একটু স্বস্তি',
    surya: 'দাঁড়িয়ে সহজ সূর্য অনুশীলন',
    morning: 'সকালের স্ফূর্তি',
    'balance-strength': 'ভারসাম্য ও শক্তি',
    'strength-mobility': 'শক্তি ও নমনীয়তা',
    full: 'দশটি আসনের পূর্ণ অনুশীলন',
    'desk-reset': ['কাজের ফাঁকে এক মিনিটের বিরতি', 'বসে ধীরে শ্বাস নিয়ে বুক মেলুন।'],
    'evening-unwind': ['সন্ধ্যার আরাম', 'বসে ধীরে শ্বাস নিন আর আলতো করে শরীর মেলে ধরুন।'],
    'balance-basics': ['দাঁড়িয়ে ভারসাম্যের প্রথম পাঠ', 'সহজ আসনে স্থির হয়ে দাঁড়াতে শিখুন।'],
  },
  'gu-IN': {
    announce: name => `હવે ${name}.`,
    next: 'આગળ કરી શકાય એવો અભ્યાસ',
    desk: 'બેસીને થોડી શાંતિ',
    surya: 'ઊભા રહીને સરળ સૂર્ય અભ્યાસ',
    morning: 'સવારની સ્ફૂર્તિ',
    'balance-strength': 'સંતુલન અને શક્તિ',
    'strength-mobility': 'શક્તિ અને લવચીકતા',
    full: 'દસ આસનોનો સંપૂર્ણ અભ્યાસ',
    'desk-reset': ['કામ વચ્ચે એક મિનિટનો વિરામ', 'બેસીને ધીમે શ્વાસ લો અને છાતી ખોલો.'],
    'evening-unwind': ['સાંજનો આરામ', 'બેસીને ધીમે શ્વાસ લેતાં શરીરને હળવેથી ખેંચો.'],
    'balance-basics': ['ઊભા રહીને સંતુલનનો અભ્યાસ', 'સરળ આસનોમાં સ્થિર ઊભા રહેતાં શીખો.'],
  },
  'mr-IN': {
    announce: name => `आता ${name}.`,
    next: 'पुढचा सुचवलेला सराव',
    desk: 'बसून थोडा निवांतपणा',
    surya: 'उभं राहून सोपा सूर्याभ्यास',
    morning: 'सकाळचा उत्साह',
    'balance-strength': 'तोल आणि ताकद',
    'strength-mobility': 'ताकद आणि लवचीकता',
    full: 'दहा आसनांचा संपूर्ण सराव',
    'desk-reset': ['कामातून मिनिटभर विश्रांती', 'बसून हळूच श्वास घ्या आणि छाती फुलवा.'],
    'evening-unwind': ['संध्याकाळचा निवांत वेळ', 'बसून सावकाश श्वास घेत अंग हलकेच ताणा.'],
    'balance-basics': ['उभं राहून तोल सांभाळण्याचा सराव', 'सोप्या आसनांमध्ये स्थिर उभं राहायला शिका.'],
  },
  'pa-IN': {
    announce: name => `ਹੁਣ ${name}।`,
    next: 'ਅੱਗੇ ਤੁਸੀਂ ਇਹ ਅਭਿਆਸ ਕਰ ਸਕਦੇ ਹੋ',
    desk: 'ਬੈਠ ਕੇ ਕੁਝ ਪਲ ਸਕੂਨ ਦੇ',
    surya: 'ਖੜ੍ਹੇ ਹੋ ਕੇ ਸੌਖਾ ਸੂਰਜ ਅਭਿਆਸ',
    morning: 'ਸਵੇਰ ਦੀ ਤਾਜ਼ਗੀ',
    'balance-strength': 'ਸੰਤੁਲਨ ਅਤੇ ਤਾਕਤ',
    'strength-mobility': 'ਤਾਕਤ ਅਤੇ ਲਚਕ',
    full: 'ਦਸ ਆਸਣਾਂ ਦਾ ਪੂਰਾ ਅਭਿਆਸ',
    'desk-reset': ['ਕੰਮ ਵਿਚਾਲੇ ਇੱਕ ਮਿੰਟ ਦਾ ਵਿਰਾਮ', 'ਬੈਠ ਕੇ ਹੌਲੀ ਸਾਹ ਲਓ ਤੇ ਛਾਤੀ ਖੋਲ੍ਹੋ।'],
    'evening-unwind': ['ਸ਼ਾਮ ਦਾ ਸਕੂਨ', 'ਬੈਠ ਕੇ ਹੌਲੀ ਸਾਹ ਲੈਂਦਿਆਂ ਸਰੀਰ ਨੂੰ ਹਲਕਾ ਜਿਹਾ ਖਿੱਚੋ।'],
    'balance-basics': ['ਖੜ੍ਹੇ ਹੋ ਕੇ ਸੰਤੁਲਨ ਦਾ ਅਭਿਆਸ', 'ਸੌਖੇ ਆਸਣਾਂ ਵਿੱਚ ਅਡੋਲ ਖੜ੍ਹੇ ਰਹਿਣਾ ਸਿੱਖੋ।'],
  },
  'od-IN': {
    announce: name => `ଏବେ ${name}।`,
    next: 'ଏହା ପରେ କରିପାରିବେ',
    desk: 'ବସି କିଛି ସମୟ ଆରାମ',
    surya: 'ଠିଆ ହୋଇ ସରଳ ସୂର୍ଯ୍ୟ ଅଭ୍ୟାସ',
    morning: 'ସକାଳର ସ୍ଫୂର୍ତ୍ତି',
    'balance-strength': 'ସନ୍ତୁଳନ ଓ ଶକ୍ତି',
    'strength-mobility': 'ଶକ୍ତି ଓ ନମନୀୟତା',
    full: 'ଦଶଟି ଆସନର ସମ୍ପୂର୍ଣ୍ଣ ଅଭ୍ୟାସ',
    'desk-reset': ['କାମ ମଝିରେ ଏକ ମିନିଟ୍ ବିରତି', 'ବସି ଧୀରେ ଶ୍ୱାସ ନିଅନ୍ତୁ ଓ ଛାତି ମେଲାନ୍ତୁ।'],
    'evening-unwind': ['ସନ୍ଧ୍ୟାର ଆରାମ', 'ବସି ଧୀରେ ଶ୍ୱାସ ନେଇ ଦେହକୁ ହାଲୁକା ଭାବେ ଟାଣନ୍ତୁ।'],
    'balance-basics': ['ଠିଆ ହୋଇ ସନ୍ତୁଳନ ଅଭ୍ୟାସ', 'ସରଳ ଆସନରେ ସ୍ଥିର ହୋଇ ଠିଆ ହେବା ଶିଖନ୍ତୁ।'],
  },
}

export function flowCopy(id: FlowId, language: Language): FlowCopy {
  if (language === 'unknown' || language === 'en-IN') {
    const { name, goal } = flowById(id)
    return goal ? { name, goal, announcement: `Let’s begin ${name}.` } : { name }
  }
  const row = translations[language]
  const entry = row[id]
  if (typeof entry === 'string') return { name: entry }
  const [name, goal] = entry
  return { name, goal, announcement: row.announce(name) }
}

// History keeps canonical names for the coach. Translate only for display.
export function flowLabel(key: string, language: Language) {
  const flow = findFlow(key)
  return flow ? flowCopy(flow.id, language).name : key
}

export function nextFlowLabel(language: Language) {
  return language === 'unknown' || language === 'en-IN' ? 'Next recommended flow' : translations[language].next
}
