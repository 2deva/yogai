import type { Language } from '../../catalog'

type Feedback = {
  encouragement: { support: string; effort: string; focus: string }
  easier: string
  arms: string
  legs: string
  posture: string
  upcoming: (pose: string) => string
}

// Short, reusable clips. An offer leaves the current variation unchanged.
// A preview names what comes later without asking for an early transition.
const scripts: Record<Exclude<Language, 'unknown'>, Feedback> = {
  'en-IN': {
    encouragement: { support: 'I’m here with you.', effort: 'I see your effort.', focus: 'Lovely focus!' },
    easier: 'If this feels hard, you can choose an easier version.',
    arms: 'That’s it. Your arms are in a better position now.',
    legs: 'Good adjustment with your legs.',
    posture: 'Nice adjustment. Keep breathing easily.',
    upcoming: pose => `Keep breathing. After this, we’ll move into ${pose}.`,
  },
  'hi-IN': {
    encouragement: { support: 'मैं आपके साथ हूँ।', effort: 'आपकी मेहनत दिख रही है।', focus: 'बहुत अच्छा ध्यान है!' },
    easier: 'मुश्किल लगे तो आप आसान तरीका चुन सकते हैं।',
    arms: 'बहुत अच्छे। अब बाँहों की स्थिति बेहतर है।',
    legs: 'बहुत अच्छे। आपने पैरों की स्थिति सुधार ली।',
    posture: 'अब मुद्रा बेहतर है। साँस सहज रखिए।',
    upcoming: pose => `साँस लेते रहिए। इसके बाद हम ${pose} करेंगे।`,
  },
  'te-IN': {
    encouragement: { support: 'నేను మీతోనే ఉన్నాను.', effort: 'మీ కృషి కనిపిస్తోంది.', focus: 'చక్కని ఏకాగ్రత!' },
    easier: 'కష్టంగా అనిపిస్తే సులభమైన పద్ధతిని ఎంచుకోవచ్చు.',
    arms: 'బాగుంది. ఇప్పుడు చేతుల స్థితి మెరుగైంది.',
    legs: 'బాగుంది. కాళ్లను చక్కగా సర్దుకున్నారు.',
    posture: 'ఇప్పుడు భంగిమ మెరుగైంది. హాయిగా శ్వాస తీసుకోండి.',
    upcoming: pose => `శ్వాస తీసుకుంటూ ఉండండి. దీని తర్వాత ${pose} చేద్దాం.`,
  },
  'ta-IN': {
    encouragement: { support: 'நான் உங்களுடன் இருக்கிறேன்.', effort: 'உங்கள் முயற்சி தெரிகிறது.', focus: 'அருமையான கவனம்!' },
    easier: 'கடினமாக இருந்தால் எளிதான முறையைத் தேர்வு செய்யலாம்.',
    arms: 'நன்று. கைகளின் நிலை இப்போது நன்றாக இருக்கிறது.',
    legs: 'கால்களின் நிலையை நன்றாகச் சரிசெய்தீர்கள்.',
    posture: 'இப்போது நன்றாக இருக்கிறது. இயல்பாக மூச்சு விடுங்கள்.',
    upcoming: pose => `இயல்பாக மூச்சு விடுங்கள். இதற்குப் பிறகு ${pose} செய்வோம்.`,
  },
  'kn-IN': {
    encouragement: { support: 'ನಾನು ನಿಮ್ಮೊಂದಿಗಿದ್ದೇನೆ.', effort: 'ನಿಮ್ಮ ಪ್ರಯತ್ನ ಕಾಣುತ್ತಿದೆ.', focus: 'ಚೆನ್ನಾಗಿ ಗಮನ ಕೊಡುತ್ತಿದ್ದೀರಿ!' },
    easier: 'ಕಷ್ಟವೆನಿಸಿದರೆ ಸುಲಭವಾದ ವಿಧಾನವನ್ನು ಆಯ್ಕೆ ಮಾಡಬಹುದು.',
    arms: 'ಚೆನ್ನಾಗಿದೆ. ಈಗ ಕೈಗಳ ಸ್ಥಿತಿ ಉತ್ತಮವಾಗಿದೆ.',
    legs: 'ಕಾಲುಗಳ ಸ್ಥಿತಿಯನ್ನು ಚೆನ್ನಾಗಿ ಸರಿಪಡಿಸಿದ್ದೀರಿ.',
    posture: 'ಈಗ ಭಂಗಿ ಉತ್ತಮವಾಗಿದೆ. ಸಹಜವಾಗಿ ಉಸಿರಾಡಿ.',
    upcoming: pose => `ಉಸಿರಾಡುತ್ತಿರಿ. ಇದರ ನಂತರ ${pose} ಮಾಡೋಣ.`,
  },
  'ml-IN': {
    encouragement: { support: 'ഞാൻ നിങ്ങളോടൊപ്പമുണ്ട്.', effort: 'നിങ്ങളുടെ ശ്രമം കാണാം.', focus: 'നല്ല ഏകാഗ്രത!' },
    easier: 'ബുദ്ധിമുട്ട് തോന്നിയാൽ എളുപ്പമുള്ള രീതി തിരഞ്ഞെടുക്കാം.',
    arms: 'നന്നായി. ഇപ്പോൾ കൈകളുടെ സ്ഥിതി മെച്ചപ്പെട്ടു.',
    legs: 'കാലുകളുടെ സ്ഥിതി നന്നായി ശരിയാക്കി.',
    posture: 'ഇപ്പോൾ ശരീരനില മെച്ചപ്പെട്ടു. സ്വാഭാവികമായി ശ്വസിക്കൂ.',
    upcoming: pose => `ശ്വസിച്ചുകൊണ്ടിരിക്കൂ. ഇതിന് ശേഷം ${pose} ചെയ്യാം.`,
  },
  'bn-IN': {
    encouragement: { support: 'আমি আপনার সঙ্গে আছি।', effort: 'আপনার চেষ্টা চোখে পড়ছে।', focus: 'দারুণ মনোযোগ!' },
    easier: 'কঠিন লাগলে সহজ পদ্ধতিটা বেছে নিতে পারেন।',
    arms: 'খুব ভালো। এখন হাতের অবস্থান আরও ভালো হয়েছে।',
    legs: 'পায়ের অবস্থান সুন্দরভাবে ঠিক করেছেন।',
    posture: 'এখন ভঙ্গি আরও ভালো হয়েছে। স্বাভাবিকভাবে শ্বাস নিন।',
    upcoming: pose => `শ্বাস নিতে থাকুন। এর পরে আমরা ${pose} করব।`,
  },
  'mr-IN': {
    encouragement: { support: 'मी तुमच्यासोबत आहे.', effort: 'तुमचे प्रयत्न दिसत आहेत.', focus: 'छान एकाग्रता!' },
    easier: 'कठीण वाटत असेल तर सोपी पद्धत निवडू शकता.',
    arms: 'छान. आता हातांची स्थिती सुधारली आहे.',
    legs: 'पायांची स्थिती छान सुधारलीत.',
    posture: 'आता मुद्रा सुधारली आहे. सहज श्वास घ्या.',
    upcoming: pose => `श्वास घेत राहा. यानंतर आपण ${pose} करूया.`,
  },
  'gu-IN': {
    encouragement: { support: 'હું તમારી સાથે છું.', effort: 'તમારી મહેનત દેખાય છે.', focus: 'સરસ એકાગ્રતા!' },
    easier: 'અઘરું લાગે તો તમે સરળ રીત પસંદ કરી શકો છો.',
    arms: 'સરસ. હવે હાથની સ્થિતિ સુધરી છે.',
    legs: 'તમે પગની સ્થિતિ સરસ રીતે સુધારી.',
    posture: 'હવે મુદ્રા સુધરી છે. સહજ રીતે શ્વાસ લો.',
    upcoming: pose => `શ્વાસ લેતા રહો. આ પછી આપણે ${pose} કરીશું.`,
  },
  'pa-IN': {
    encouragement: { support: 'ਮੈਂ ਤੁਹਾਡੇ ਨਾਲ ਹਾਂ।', effort: 'ਤੁਹਾਡੀ ਮਿਹਨਤ ਦਿਸ ਰਹੀ ਹੈ।', focus: 'ਬਹੁਤ ਵਧੀਆ ਧਿਆਨ ਹੈ!' },
    easier: 'ਜੇ ਔਖਾ ਲੱਗੇ ਤਾਂ ਤੁਸੀਂ ਸੌਖਾ ਤਰੀਕਾ ਚੁਣ ਸਕਦੇ ਹੋ।',
    arms: 'ਬਹੁਤ ਵਧੀਆ। ਹੁਣ ਬਾਹਾਂ ਦੀ ਸਥਿਤੀ ਬਿਹਤਰ ਹੈ।',
    legs: 'ਤੁਸੀਂ ਲੱਤਾਂ ਦੀ ਸਥਿਤੀ ਚੰਗੀ ਤਰ੍ਹਾਂ ਸੁਧਾਰੀ ਹੈ।',
    posture: 'ਹੁਣ ਮੁਦਰਾ ਬਿਹਤਰ ਹੈ। ਸਹਿਜ ਨਾਲ ਸਾਹ ਲਓ।',
    upcoming: pose => `ਸਾਹ ਲੈਂਦੇ ਰਹੋ। ਇਸ ਤੋਂ ਬਾਅਦ ਅਸੀਂ ${pose} ਕਰਾਂਗੇ।`,
  },
  'od-IN': {
    encouragement: { support: 'ମୁଁ ଆପଣଙ୍କ ସହ ଅଛି।', effort: 'ଆପଣଙ୍କ ଉଦ୍ୟମ ଦେଖାଯାଉଛି।', focus: 'ଚମତ୍କାର ଏକାଗ୍ରତା!' },
    easier: 'କଷ୍ଟ ଲାଗିଲେ ଆପଣ ସହଜ ଉପାୟ ବାଛିପାରିବେ।',
    arms: 'ବହୁତ ଭଲ। ଏବେ ହାତର ସ୍ଥିତି ଆହୁରି ଭଲ ହୋଇଛି।',
    legs: 'ଗୋଡ଼ର ସ୍ଥିତି ଭଲ ଭାବେ ସୁଧାରିଲେ।',
    posture: 'ଏବେ ମୁଦ୍ରା ସୁଧୁରିଛି। ସହଜରେ ଶ୍ୱାସ ନିଅନ୍ତୁ।',
    upcoming: pose => `ଶ୍ୱାସ ନେଉଥାନ୍ତୁ। ଏହା ପରେ ଆମେ ${pose} କରିବା।`,
  },
}

export const feedbackLines = (language: Language) => scripts[language === 'unknown' ? 'en-IN' : language]
