import { flowById, type FlowId, type Language } from '../../catalog'
import { flowCopy } from './flows'

// The three guided routines already have translated goals. Keep the remaining
// descriptions on Home so they don't become spoken introductions in practice.
type CardDescriptions = Record<Exclude<FlowId, 'desk-reset' | 'evening-unwind' | 'balance-basics'>, string>
const descriptions: Record<Exclude<Language, 'unknown'>, CardDescriptions> = {
  'en-IN': {
    desk: flowById('desk').badge!,
    surya: flowById('surya').badge!,
    morning: 'Stretch to each side, then step wide.',
    'balance-strength': 'Build leg strength as you practise balancing.',
    'strength-mobility': 'Bend your knees and stretch your hips.',
    full: 'Move through ten standing poses in a row.',
  },
  'hi-IN': {
    desk: 'लैपटॉप के सामने बैठे-बैठे अभ्यास करें।',
    surya: 'खड़े होकर योग की आसान शुरुआत करें।',
    morning: 'दोनों ओर खिंचाव करें, फिर पैर फैलाकर खड़े हों।',
    'balance-strength': 'संतुलन का अभ्यास करते हुए पैर मज़बूत करें।',
    'strength-mobility': 'घुटने मोड़ें और कूल्हों में खिंचाव महसूस करें।',
    full: 'खड़े होकर एक के बाद एक दस आसन करें।',
  },
  'te-IN': {
    desk: 'ల్యాప్‌టాప్ ముందు కూర్చుని సాధన చేయండి.',
    surya: 'నిలబడి సులభమైన ఆసనాలతో మొదలుపెట్టండి.',
    morning: 'రెండు వైపులా ఒళ్లు సాగదీసి, తర్వాత కాళ్లు ఎడంగా పెట్టండి.',
    'balance-strength': 'సమతుల్యం పాటిస్తూ కాళ్ల బలం పెంచుకోండి.',
    'strength-mobility': 'మోకాళ్లు వంచి, తుంటి కండరాలను సాగదీయండి.',
    full: 'నిలబడి వరుసగా పది ఆసనాలు చేయండి.',
  },
  'ta-IN': {
    desk: 'மடிக்கணினி முன் அமர்ந்தபடியே பயிற்சி செய்யுங்கள்.',
    surya: 'நின்றபடி எளிய ஆசனங்களுடன் தொடங்குங்கள்.',
    morning: 'இருபுறமும் உடலை நீட்டி, பின் கால்களை அகற்றி நில்லுங்கள்.',
    'balance-strength': 'சமநிலைப் பயிற்சியுடன் கால்களுக்கு வலு சேருங்கள்.',
    'strength-mobility': 'முழங்கால்களை மடக்கி இடுப்புத் தசைகளை நீட்டுங்கள்.',
    full: 'நின்றபடி பத்து ஆசனங்களை வரிசையாகச் செய்யுங்கள்.',
  },
  'kn-IN': {
    desk: 'ಲ್ಯಾಪ್‌ಟಾಪ್ ಮುಂದೆ ಕುಳಿತೇ ಅಭ್ಯಾಸ ಮಾಡಿ.',
    surya: 'ನಿಂತು ಮಾಡುವ ಸರಳ ಆಸನಗಳಿಂದ ಆರಂಭಿಸಿ.',
    morning: 'ಎರಡೂ ಬದಿಗೆ ಮೈ ಚಾಚಿ, ನಂತರ ಕಾಲುಗಳನ್ನು ಅಗಲಿಸಿ ನಿಲ್ಲಿ.',
    'balance-strength': 'ಸಮತೋಲನ ಕಾಯ್ದುಕೊಳ್ಳುತ್ತಾ ಕಾಲುಗಳ ಬಲ ಹೆಚ್ಚಿಸಿ.',
    'strength-mobility': 'ಮೊಣಕಾಲುಗಳನ್ನು ಬಾಗಿಸಿ ಸೊಂಟದ ಸ್ನಾಯುಗಳನ್ನು ಚಾಚಿ.',
    full: 'ನಿಂತು ಹತ್ತು ಆಸನಗಳನ್ನು ಒಂದರ ನಂತರ ಒಂದಾಗಿ ಮಾಡಿ.',
  },
  'ml-IN': {
    desk: 'ലാപ്‌ടോപ്പിന് മുന്നിൽ ഇരുന്നുതന്നെ പരിശീലിക്കൂ.',
    surya: 'നിന്നുകൊണ്ടുള്ള ലളിതമായ ആസനങ്ങളിൽ തുടങ്ങൂ.',
    morning: 'ഇരുവശത്തേക്കും ശരീരം നീട്ടി, പിന്നെ കാലുകൾ അകറ്റി നിൽക്കൂ.',
    'balance-strength': 'സന്തുലനം പാലിച്ച് കാലുകൾക്ക് കരുത്ത് കൂട്ടൂ.',
    'strength-mobility': 'കാൽമുട്ടുകൾ മടക്കി ഇടുപ്പിലെ പേശികൾ നീട്ടൂ.',
    full: 'നിന്നുകൊണ്ട് പത്ത് ആസനങ്ങൾ ക്രമത്തിൽ ചെയ്യൂ.',
  },
  'bn-IN': {
    desk: 'ল্যাপটপের সামনে বসেই অভ্যাস করুন।',
    surya: 'দাঁড়িয়ে সহজ কিছু আসন দিয়ে শুরু করুন।',
    morning: 'দুই পাশে শরীর প্রসারিত করে তারপর পা ফাঁক করে দাঁড়ান।',
    'balance-strength': 'ভারসাম্য রাখার অভ্যাস করে পায়ের জোর বাড়ান।',
    'strength-mobility': 'হাঁটু ভাঁজ করে নিতম্বের পেশিতে টান দিন।',
    full: 'দাঁড়িয়ে একে একে দশটি আসন করুন।',
  },
  'gu-IN': {
    desk: 'લૅપટૉપ સામે બેઠાં બેઠાં જ અભ્યાસ કરો.',
    surya: 'ઊભા રહીને સરળ આસનોથી શરૂઆત કરો.',
    morning: 'બંને બાજુ શરીર ખેંચો, પછી પગ પહોળા કરીને ઊભા રહો.',
    'balance-strength': 'સંતુલન જાળવવાનો અભ્યાસ કરતાં પગ મજબૂત બનાવો.',
    'strength-mobility': 'ઘૂંટણ વાળો અને થાપાના સ્નાયુઓને ખેંચો.',
    full: 'ઊભા રહીને એક પછી એક દસ આસનો કરો.',
  },
  'mr-IN': {
    desk: 'लॅपटॉपसमोर बसल्या बसल्याच सराव करा.',
    surya: 'उभं राहून सोप्या आसनांनी सुरुवात करा.',
    morning: 'दोन्ही बाजूंना अंग ताणा, मग पाय पसरून उभं राहा.',
    'balance-strength': 'तोल सांभाळण्याचा सराव करत पाय बळकट करा.',
    'strength-mobility': 'गुडघे वाकवा आणि खुब्याचे स्नायू ताणा.',
    full: 'उभं राहून एकामागून एक दहा आसनं करा.',
  },
  'pa-IN': {
    desk: 'ਲੈਪਟਾਪ ਅੱਗੇ ਬੈਠੇ ਹੀ ਅਭਿਆਸ ਕਰੋ।',
    surya: 'ਖੜ੍ਹੇ ਹੋ ਕੇ ਸੌਖੇ ਆਸਣਾਂ ਨਾਲ ਸ਼ੁਰੂ ਕਰੋ।',
    morning: 'ਦੋਵੇਂ ਪਾਸੇ ਸਰੀਰ ਖਿੱਚੋ, ਫਿਰ ਪੈਰ ਖੋਲ੍ਹ ਕੇ ਖੜ੍ਹੇ ਹੋਵੋ।',
    'balance-strength': 'ਸੰਤੁਲਨ ਦਾ ਅਭਿਆਸ ਕਰਦਿਆਂ ਲੱਤਾਂ ਮਜ਼ਬੂਤ ਕਰੋ।',
    'strength-mobility': 'ਗੋਡੇ ਮੋੜੋ ਤੇ ਕੁੱਲ੍ਹਿਆਂ ਦੀਆਂ ਮਾਸਪੇਸ਼ੀਆਂ ਖਿੱਚੋ।',
    full: 'ਖੜ੍ਹੇ ਹੋ ਕੇ ਇੱਕ ਤੋਂ ਬਾਅਦ ਇੱਕ ਦਸ ਆਸਣ ਕਰੋ।',
  },
  'od-IN': {
    desk: 'ଲାପଟପ୍ ଆଗରେ ବସି ବସି ଅଭ୍ୟାସ କରନ୍ତୁ।',
    surya: 'ଠିଆ ହୋଇ ସରଳ ଆସନରୁ ଆରମ୍ଭ କରନ୍ତୁ।',
    morning: 'ଦୁଇ ପାଖକୁ ଦେହ ଟାଣନ୍ତୁ, ତାପରେ ପାଦ ମେଲାଇ ଠିଆ ହୁଅନ୍ତୁ।',
    'balance-strength': 'ସନ୍ତୁଳନ ଅଭ୍ୟାସ କରି ଗୋଡ଼କୁ ଶକ୍ତ କରନ୍ତୁ।',
    'strength-mobility': 'ଆଣ୍ଠୁ ମୋଡ଼ି ନିତମ୍ବର ପେଶୀକୁ ଟାଣନ୍ତୁ।',
    full: 'ଠିଆ ହୋଇ ଗୋଟିଏ ପରେ ଗୋଟିଏ ଦଶଟି ଆସନ କରନ୍ତୁ।',
  },
}

export function homeFlowCopy(id: FlowId, language: Language) {
  const { name, goal } = flowCopy(id, language)
  const code = language === 'unknown' ? 'en-IN' : language
  const description = goal ?? descriptions[code][id as keyof CardDescriptions]
  return { name, description }
}
