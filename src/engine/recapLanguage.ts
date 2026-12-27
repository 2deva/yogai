import type { Language } from '../catalog'
import { formatElapsed } from '../duration'

type Highlight = {
  corrected: (name: string) => string
  repeat: (name: string) => string
  held: (name: string, seconds: number, upper: boolean) => string
  revisit: (name: string, score: number) => string
}

export const recapLanguage: Record<Exclude<Language, 'unknown'>, Highlight> = {
  'en-IN': {
    corrected: name => `You corrected your form in ${name}.`,
    repeat: name => `You corrected your form several times in ${name}. Practise this cue again.`,
    held: (name, n, upper) => `In ${name}, you held ${upper ? 'upper-body' : 'observed'} alignment for ${formatElapsed(n * 1000)}.`,
    revisit: (name, n) => `Next time, revisit ${name}. Your measured form score was ${n}%.`,
  },
  'hi-IN': {
    corrected: name => `आपने ${name} में अपनी मुद्रा सुधारी।`,
    repeat: name => `आपने ${name} में कई बार मुद्रा सुधारी। इस संकेत का फिर अभ्यास करें।`,
    held: (name, n, upper) => `${name} में आपने ${n} सेकंड तक ${upper ? 'शरीर के ऊपरी हिस्से की' : 'दिखाई दे रहे अंगों की'} स्थिति सही रखी।`,
    revisit: (name, n) => `अगली बार ${name} का फिर अभ्यास करें। आपकी मुद्रा का स्कोर ${n}% था।`,
  },
  'bn-IN': {
    corrected: name => `${name} করার সময় আপনি ভঙ্গি ঠিক করেছেন।`,
    repeat: name => `${name} করার সময় আপনি কয়েকবার ভঙ্গি ঠিক করেছেন। এই নির্দেশটি আবার অনুশীলন করুন।`,
    held: (name, n, upper) => `${name} করার সময় আপনি ${n} সেকেন্ড ধরে শরীরের ${upper ? 'উপরের' : 'দৃশ্যমান'} অংশের ভঙ্গি ঠিক রেখেছেন।`,
    revisit: (name, n) => `পরের বার ${name} আবার অনুশীলন করুন। আপনার ভঙ্গির স্কোর ছিল ${n}%।`,
  },
  'gu-IN': {
    corrected: name => `${name} દરમિયાન તમે તમારી મુદ્રા સુધારી.`,
    repeat: name => `${name} દરમિયાન તમે ઘણી વાર મુદ્રા સુધારી. આ સૂચનનો ફરી અભ્યાસ કરો.`,
    held: (name, n, upper) => `${name} દરમિયાન તમે ${n} સેકન્ડ સુધી શરીરના ${upper ? 'ઉપરના' : 'દેખાતા'} ભાગની સ્થિતિ સાચી રાખી.`,
    revisit: (name, n) => `આગલી વખતે ${name} ફરી કરો. તમારી મુદ્રાનો સ્કોર ${n}% હતો.`,
  },
  'kn-IN': {
    corrected: name => `${name} ಮಾಡುವಾಗ ನೀವು ಭಂಗಿಯನ್ನು ಸರಿಪಡಿಸಿದ್ದೀರಿ.`,
    repeat: name => `${name} ಮಾಡುವಾಗ ನೀವು ಹಲವು ಬಾರಿ ಭಂಗಿಯನ್ನು ಸರಿಪಡಿಸಿದ್ದೀರಿ. ಈ ಸೂಚನೆಯನ್ನು ಮತ್ತೆ ಅಭ್ಯಾಸ ಮಾಡಿ.`,
    held: (name, n, upper) => `${name} ಮಾಡುವಾಗ ನೀವು ${n} ಸೆಕೆಂಡುಗಳ ಕಾಲ ದೇಹದ ${upper ? 'ಮೇಲ್ಭಾಗವನ್ನು' : 'ಕಾಣುವ ಭಾಗವನ್ನು'} ಸರಿಯಾದ ಸ್ಥಿತಿಯಲ್ಲಿ ಇಟ್ಟಿದ್ದೀರಿ.`,
    revisit: (name, n) => `ಮುಂದಿನ ಬಾರಿ ${name} ಮತ್ತೆ ಅಭ್ಯಾಸ ಮಾಡಿ. ನಿಮ್ಮ ಭಂಗಿಯ ಅಂಕ ${n}% ಆಗಿತ್ತು.`,
  },
  'ml-IN': {
    corrected: name => `${name} ചെയ്യുമ്പോൾ നിങ്ങൾ ശരീരനില തിരുത്തി.`,
    repeat: name => `${name} ചെയ്യുമ്പോൾ നിങ്ങൾ പലതവണ ശരീരനില തിരുത്തി. ഈ നിർദേശം വീണ്ടും പരിശീലിക്കൂ.`,
    held: (name, n, upper) => `${name} ചെയ്യുമ്പോൾ നിങ്ങൾ ${n} സെക്കൻഡ് ശരീരത്തിന്റെ ${upper ? 'മുകൾഭാഗം' : 'കാണുന്ന ഭാഗം'} ശരിയായ നിലയിൽ പിടിച്ചു.`,
    revisit: (name, n) => `അടുത്ത തവണ ${name} വീണ്ടും പരിശീലിക്കൂ. നിങ്ങളുടെ ശരീരനിലയുടെ സ്കോർ ${n}% ആയിരുന്നു.`,
  },
  'mr-IN': {
    corrected: name => `${name} करताना तुम्ही तुमची मुद्रा सुधारली.`,
    repeat: name => `${name} करताना तुम्ही अनेकदा मुद्रा सुधारली. या सूचनेचा पुन्हा सराव करा.`,
    held: (name, n, upper) => `${name} करताना तुम्ही ${n} सेकंद शरीराच्या ${upper ? 'वरच्या' : 'दिसणाऱ्या'} भागाची स्थिती योग्य ठेवली.`,
    revisit: (name, n) => `पुढच्या वेळी ${name} पुन्हा करा. तुमच्या मुद्रेचे गुण ${n}% होते.`,
  },
  'od-IN': {
    corrected: name => `${name} କରିବା ସମୟରେ ଆପଣ ନିଜ ମୁଦ୍ରା ସୁଧାରିଲେ।`,
    repeat: name => `${name} କରିବା ସମୟରେ ଆପଣ ଅନେକ ଥର ମୁଦ୍ରା ସୁଧାରିଲେ। ଏହି ନିର୍ଦ୍ଦେଶଟି ପୁଣି ଅଭ୍ୟାସ କରନ୍ତୁ।`,
    held: (name, n, upper) => `${name} କରିବା ସମୟରେ ଆପଣ ${n} ସେକେଣ୍ଡ ଧରି ଶରୀରର ${upper ? 'ଉପର' : 'ଦେଖାଯାଉଥିବା'} ଅଂଶକୁ ଠିକ୍ ସ୍ଥିତିରେ ରଖିଲେ।`,
    revisit: (name, n) => `ଆଗାମୀ ଥର ${name} ପୁଣି ଅଭ୍ୟାସ କରନ୍ତୁ। ଆପଣଙ୍କ ମୁଦ୍ରାର ସ୍କୋର ଥିଲା ${n}%।`,
  },
  'pa-IN': {
    corrected: name => `${name} ਕਰਦਿਆਂ ਤੁਸੀਂ ਆਪਣੀ ਮੁਦਰਾ ਸੁਧਾਰੀ।`,
    repeat: name => `${name} ਕਰਦਿਆਂ ਤੁਸੀਂ ਕਈ ਵਾਰ ਮੁਦਰਾ ਸੁਧਾਰੀ। ਇਸ ਸੁਝਾਅ ਦਾ ਦੁਬਾਰਾ ਅਭਿਆਸ ਕਰੋ।`,
    held: (name, n, upper) => `${name} ਕਰਦਿਆਂ ਤੁਸੀਂ ${n} ਸਕਿੰਟ ਤੱਕ ਸਰੀਰ ਦੇ ${upper ? 'ਉੱਪਰਲੇ' : 'ਦਿਸਦੇ'} ਹਿੱਸੇ ਨੂੰ ਸਹੀ ਸਥਿਤੀ ਵਿੱਚ ਰੱਖਿਆ।`,
    revisit: (name, n) => `ਅਗਲੀ ਵਾਰ ${name} ਦਾ ਦੁਬਾਰਾ ਅਭਿਆਸ ਕਰੋ। ਤੁਹਾਡੀ ਮੁਦਰਾ ਦਾ ਸਕੋਰ ${n}% ਸੀ।`,
  },
  'ta-IN': {
    corrected: name => `${name} செய்யும்போது உங்கள் உடல் நிலையைச் சரிசெய்தீர்கள்.`,
    repeat: name => `${name} செய்யும்போது பலமுறை உடல் நிலையைச் சரிசெய்தீர்கள். இந்த வழிமுறையை மீண்டும் பயிற்சி செய்யுங்கள்.`,
    held: (name, n, upper) => `${name} செய்யும்போது ${n} வினாடிகள் உடலின் ${upper ? 'மேற்பகுதியை' : 'தெரியும் பகுதியை'} சரியான நிலையில் வைத்திருந்தீர்கள்.`,
    revisit: (name, n) => `அடுத்த முறை ${name} மீண்டும் பயிற்சி செய்யுங்கள். உங்கள் உடல் நிலைக்கான மதிப்பெண் ${n}%.`,
  },
  'te-IN': {
    corrected: name => `${name} చేస్తున్నప్పుడు మీరు మీ భంగిమను సరిచేసుకున్నారు.`,
    repeat: name => `${name} చేస్తున్నప్పుడు మీరు పలుమార్లు భంగిమను సరిచేసుకున్నారు. ఈ సూచనను మళ్లీ సాధన చేయండి.`,
    held: (name, n, upper) => `${name} చేస్తున్నప్పుడు మీరు ${n} సెకన్ల పాటు శరీరంలో ${upper ? 'పై భాగాన్ని' : 'కనిపించే భాగాన్ని'} సరైన స్థితిలో ఉంచారు.`,
    revisit: (name, n) => `వచ్చేసారి ${name} మళ్లీ సాధన చేయండి. మీ భంగిమ స్కోరు ${n}%.`,
  },
}
