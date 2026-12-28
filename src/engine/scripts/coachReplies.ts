import type { Language } from '../../catalog'

type Replies = {
  greeting: [native: string, romanized: string]
  patience: string
  shoulders: string
  knees: string
  back: string
  balance: string
}

// Explanations describe the active practice limits without diagnosing a
// condition or asking the student to perform a different movement.
export const coachReplies: Record<Exclude<Language, 'unknown'>, Replies> = {
  'en-IN': {
    greeting: ['Hello', 'Hello'], patience: 'Take your time.',
    shoulders: 'For shoulder comfort, we’re avoiding overhead reaches.',
    knees: 'For knee comfort, we’re avoiding deep knee bends.',
    back: 'For back comfort, we’re keeping bends small.',
    balance: 'For balance, we’re keeping both feet on the ground.',
  },
  'hi-IN': {
    greeting: ['नमस्ते', 'Namaste'], patience: 'आराम से कीजिए।',
    shoulders: 'कंधों के आराम के लिए हम हाथ सिर के ऊपर नहीं उठा रहे हैं।',
    knees: 'घुटनों के आराम के लिए हम उन्हें ज़्यादा नहीं मोड़ रहे हैं।',
    back: 'पीठ के आराम के लिए हम थोड़ा ही झुक रहे हैं।',
    balance: 'संतुलन के लिए हम दोनों पैर ज़मीन पर रख रहे हैं।',
  },
  'te-IN': {
    greeting: ['నమస్కారం', 'Namaskaram'], patience: 'తొందర లేదు.',
    shoulders: 'భుజాల సౌకర్యం కోసం చేతులను తలపైకి ఎత్తడం లేదు.',
    knees: 'మోకాళ్ల సౌకర్యం కోసం వాటిని ఎక్కువగా వంచడం లేదు.',
    back: 'వీపుకు ఇబ్బంది లేకుండా కొద్దిగానే వంగుతున్నాం.',
    balance: 'సమతుల్యం కోసం రెండు పాదాలనూ నేలపై ఉంచుతున్నాం.',
  },
  'ta-IN': {
    greeting: ['வணக்கம்', 'Vanakkam'], patience: 'அவசரம் இல்லை.',
    shoulders: 'தோள்களின் வசதிக்காகக் கைகளைத் தலைக்கு மேல் உயர்த்துவதில்லை.',
    knees: 'முழங்கால்களின் வசதிக்காக அவற்றை அதிகமாக மடக்குவதில்லை.',
    back: 'முதுகுக்கு இதமாகச் சற்றே வளைகிறோம்.',
    balance: 'சமநிலைக்காக இரண்டு பாதங்களையும் தரையில் வைத்திருக்கிறோம்.',
  },
  'kn-IN': {
    greeting: ['ನಮಸ್ಕಾರ', 'Namaskara'], patience: 'ಅವಸರವಿಲ್ಲ.',
    shoulders: 'ಭುಜಗಳ ಆರಾಮಕ್ಕಾಗಿ ಕೈಗಳನ್ನು ತಲೆಯ ಮೇಲೆ ಎತ್ತುತ್ತಿಲ್ಲ.',
    knees: 'ಮೊಣಕಾಲುಗಳ ಆರಾಮಕ್ಕಾಗಿ ಅವುಗಳನ್ನು ಹೆಚ್ಚು ಬಾಗಿಸುತ್ತಿಲ್ಲ.',
    back: 'ಬೆನ್ನಿನ ಆರಾಮಕ್ಕಾಗಿ ಸ್ವಲ್ಪವೇ ಬಾಗುತ್ತಿದ್ದೇವೆ.',
    balance: 'ಸಮತೋಲನಕ್ಕಾಗಿ ಎರಡೂ ಪಾದಗಳನ್ನು ನೆಲದ ಮೇಲೆ ಇಡುತ್ತಿದ್ದೇವೆ.',
  },
  'ml-IN': {
    greeting: ['നമസ്കാരം', 'Namaskaram'], patience: 'തിരക്കില്ല.',
    shoulders: 'തോളുകളുടെ ആശ്വാസത്തിന് കൈകൾ തലയ്ക്കു മുകളിലേക്ക് ഉയർത്തുന്നില്ല.',
    knees: 'കാൽമുട്ടുകളുടെ ആശ്വാസത്തിന് അവ അധികം മടക്കുന്നില്ല.',
    back: 'പുറത്തിന് ആയാസമാകാതെ അല്പം മാത്രം വളയുന്നു.',
    balance: 'സന്തുലനത്തിനായി രണ്ടു പാദങ്ങളും നിലത്ത് വയ്ക്കുന്നു.',
  },
  'bn-IN': {
    greeting: ['নমস্কার', 'Nomoskar'], patience: 'তাড়াহুড়ো নেই।',
    shoulders: 'কাঁধের আরামের জন্য আমরা মাথার ওপর হাত তুলছি না।',
    knees: 'হাঁটুর আরামের জন্য আমরা হাঁটু বেশি ভাঁজ করছি না।',
    back: 'পিঠের আরামের জন্য আমরা অল্প ঝুঁকছি।',
    balance: 'ভারসাম্যের জন্য আমরা দুই পা মাটিতে রাখছি।',
  },
  'gu-IN': {
    greeting: ['નમસ્તે', 'Namaste'], patience: 'ઉતાવળ નથી.',
    shoulders: 'ખભાના આરામ માટે આપણે હાથ માથાથી ઉપર ઉઠાવતા નથી.',
    knees: 'ઘૂંટણના આરામ માટે આપણે ઘૂંટણ વધારે વાળતા નથી.',
    back: 'પીઠના આરામ માટે આપણે થોડું જ નમીએ છીએ.',
    balance: 'સંતુલન માટે આપણે બંને પગ જમીન પર રાખીએ છીએ.',
  },
  'mr-IN': {
    greeting: ['नमस्कार', 'Namaskar'], patience: 'घाई नाही.',
    shoulders: 'खांद्यांच्या आरामासाठी आपण हात डोक्याच्या वर उचलत नाही.',
    knees: 'गुडघ्यांच्या आरामासाठी आपण गुडघे जास्त वाकवत नाही.',
    back: 'पाठीच्या आरामासाठी आपण थोडेच वाकतो.',
    balance: 'तोल सांभाळण्यासाठी आपण दोन्ही पाय जमिनीवर ठेवतो.',
  },
  'pa-IN': {
    greeting: ['ਸਤ ਸ੍ਰੀ ਅਕਾਲ', 'Sat Sri Akal'], patience: 'ਕੋਈ ਕਾਹਲੀ ਨਹੀਂ।',
    shoulders: 'ਮੋਢਿਆਂ ਦੇ ਆਰਾਮ ਲਈ ਅਸੀਂ ਹੱਥ ਸਿਰ ਤੋਂ ਉੱਪਰ ਨਹੀਂ ਚੁੱਕ ਰਹੇ।',
    knees: 'ਗੋਡਿਆਂ ਦੇ ਆਰਾਮ ਲਈ ਅਸੀਂ ਗੋਡੇ ਜ਼ਿਆਦਾ ਨਹੀਂ ਮੋੜ ਰਹੇ।',
    back: 'ਪਿੱਠ ਦੇ ਆਰਾਮ ਲਈ ਅਸੀਂ ਥੋੜ੍ਹਾ ਹੀ ਝੁਕ ਰਹੇ ਹਾਂ।',
    balance: 'ਸੰਤੁਲਨ ਲਈ ਅਸੀਂ ਦੋਵੇਂ ਪੈਰ ਜ਼ਮੀਨ ਉੱਤੇ ਰੱਖ ਰਹੇ ਹਾਂ।',
  },
  'od-IN': {
    greeting: ['ନମସ୍କାର', 'Namaskar'], patience: 'ତରବର ହୁଅନ୍ତୁ ନାହିଁ।',
    shoulders: 'କାନ୍ଧର ଆରାମ ପାଇଁ ଆମେ ହାତ ମୁଣ୍ଡ ଉପରକୁ ଉଠାଉନାହୁଁ।',
    knees: 'ଆଣ୍ଠୁର ଆରାମ ପାଇଁ ଆମେ ଆଣ୍ଠୁ ଅଧିକ ମୋଡ଼ୁନାହୁଁ।',
    back: 'ପିଠିର ଆରାମ ପାଇଁ ଆମେ ଅଳ୍ପ ନଉଁଛୁ।',
    balance: 'ସନ୍ତୁଳନ ପାଇଁ ଆମେ ଦୁଇ ପାଦ ଭୂମିରେ ରଖୁଛୁ।',
  },
}
