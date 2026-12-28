// Preserve letters, digits and combining vowel signs across scripts, including
// the Indic virama. Punctuation separates words instead of joining commands.
export const normalizeSpeech = (text: string) =>
  text.normalize('NFC').toLowerCase()
    .replace(/[\u200c\u200d]/gu, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()

// Apply this veto both locally and to actions proposed by the coach. An
// ambiguous negative can still be answered, but must not change the session.
const negatives = new Set([
  'வேண்டாம்', 'வேண்டா', 'இல்லை', 'ಬೇಡ', 'ಬೇಡಿ', 'ಇಲ್ಲ', 'വേണ്ട', 'അല്ല',
  'না', 'নয়', 'नका', 'नाही', 'નથી', 'નહીં', 'ના', 'ਨਹੀਂ', 'ਨਾ', 'ନାହିଁ', 'ନୁହେଁ',
  'no', 'not', 'never', 'dont', 'don', 'cannot', 'without',
  'मत', 'मतकरो', 'न', 'ना', 'नहीं', 'नही', 'नइ', 'नको',
  'mat', 'maat', 'nahi', 'nahin', 'nhi', 'nai', 'na',
  'వద్దు', 'వొద్దు', 'కాదు', 'వద్దండి', 'లేదు', 'వద్దని',
  'vaddu', 'vaddhu', 'vadu', 'oddu', 'oddhu', 'kaadu', 'kadu', 'ledu',
])
export function negatedCommand(transcript: string) {
  return normalizeSpeech(transcript).split(' ').some(word =>
    negatives.has(word) ||
    /(?:ாதீர்கள்|ಬೇಡಿ|ക്കരുത്|രുത്|ନ୍ତୁନି)$/.test(word) ||
    /(?:వద్దు|ొద్దు|కండి|చేయకు|ఆపకు|కూడదు|aapaku|akandi|vaddu|vaddhu)$/.test(word),
  )
}

const fallbackActions = ['pause', 'resume', 'next', 'skip', 'previous', 'stop', 'easier', 'repeat'] as const
export type FallbackAction = typeof fallbackActions[number]

// A server confirmation is only valid for these controls. Keep the veto on
// both sides of the request, including after a slow or stale response.
export function acceptsFallbackAction(action: unknown, transcript: string): action is FallbackAction {
  return fallbackActions.some(id => id === action) && !negatedCommand(transcript) &&
    !/[?？؟]/u.test(transcript)
}

// Match whole requests only. In particular, "why did the next pose change?"
// belongs to the conversational coach and is never an instruction to skip.
// Short requests to wait are reversible. End practice only with an explicit
// stop or end command.
const phrases = {
  pause: [
    'நிறுத்துங்கள்', 'ಸ್ವಲ್ಪ ನಿಲ್ಲಿಸಿ', 'നിർത്തൂ', 'থামুন',
    'थांबा', 'થોભો', 'ਰੁਕੋ', 'ଟିକେ ରୁହନ୍ତୁ',
    'pause',
    'रुक जाओ', 'रुक जाइए', 'रुको', 'रुकिए', 'रुकें', 'ठहरो', 'ठहरिए', 'पॉज़', 'पॉज',
    'ruk jao', 'ruk jaao', 'ruko', 'rukiye', 'thahro',
    'ఆపు', 'ఆపండి', 'ఆగు', 'ఆగండి', 'aapu', 'apu', 'aapandi', 'aagu', 'aagandi',
  ],
  stop: [
    'பயிற்சியை முடிக்கவும்', 'ಅಭ್ಯಾಸ ಮುಗಿಸಿ', 'പരിശീലനം അവസാനിപ്പിക്കൂ', 'অনুশীলন শেষ করুন',
    'सराव संपवा', 'અભ્યાસ પૂરો કરો', 'ਅਭਿਆਸ ਖਤਮ ਕਰੋ', 'ଅଭ୍ୟାସ ଶେଷ କରନ୍ତୁ',
    'பயிற்சியை நிறுத்துங்கள்', 'பயிற்சியை முடித்துவிடுங்கள்',
    'ಅಭ್ಯಾಸ ನಿಲ್ಲಿಸಿ', 'ಅಭ್ಯಾಸವನ್ನು ನಿಲ್ಲಿಸಿ', 'ಅಭ್ಯಾಸವನ್ನು ಮುಗಿಸಿ',
    'പരിശീലനം നിർത്തൂ', 'പരിശീലനം അവസാനിപ്പിക്കുക',
    'অনুশীলন বন্ধ করুন', 'ব্যায়াম বন্ধ করুন',
    'सराव थांबवा', 'सराव बंद करा', 'व्यायाम थांबवा',
    'અભ્યાસ બંધ કરો', 'કસરત બંધ કરો',
    'ਅਭਿਆਸ ਬੰਦ ਕਰੋ', 'ਕਸਰਤ ਬੰਦ ਕਰੋ',
    'ଅଭ୍ୟାସ ବନ୍ଦ କରନ୍ତୁ', 'ବ୍ୟାୟାମ ବନ୍ଦ କରନ୍ତୁ',
    'stop', 'stop it', 'end practice', 'end session', 'end workout', 'stop practice', 'stop session', 'stop workout',
    'अभ्यास बंद कीजिए', 'अभ्यास बंद करिए', 'अभ्यास बंद करें', 'अभ्यास खत्म कीजिए', 'अभ्यास समाप्त कीजिए',
    'सत्र बंद कीजिए', 'सत्र समाप्त कीजिए', 'abhyas band kijiye', 'abhyas band karo',
    'बंद करो', 'बंद कीजिए', 'खत्म करो', 'ख़त्म करो', 'अभ्यास बंद करो', 'अभ्यास समाप्त करें', 'सत्र समाप्त करें', 'band karo', 'khatam karo', 'khatm karo',
    'సాధన ఆపేయండి', 'సాధన ముగించండి', 'వ్యాయామం ఆపండి', 'వ్యాయామం ఆపేయండి',
    'ఆపేయి', 'ఆపేయండి', 'ముగించండి', 'సాధన ఆపండి', 'aapey', 'aapeyandi', 'muginchandi',
  ],
  resume: [
    'தொடருங்கள்', 'ಮುಂದುವರಿಸಿ', 'തുടരൂ', 'চালিয়ে যান',
    'पुढे सुरू ठेवा', 'सुरू ठेवा', 'ચાલુ રાખો', 'ਜਾਰੀ ਰੱਖੋ', 'ଚାଲୁ ରଖନ୍ତୁ',
    'resume', 'continue',
    'जारी रखो', 'जारी रखें', 'जारी रखिए', 'फिर से शुरू करो', 'शुरू करो', 'शुरू कीजिए',
    'jaari rakho', 'jari rakho', 'shuru karo', 'phir se shuru karo',
    'కొనసాగించు', 'కొనసాగించండి', 'మళ్లీ మొదలుపెట్టు', 'మళ్ళీ మొదలుపెట్టండి',
    'konasaginchu', 'konasaginchandi', 'malli modalu pettu',
  ],
  next: [
    'அடுத்த ஆசனம்', 'ಮುಂದಿನ ಆಸನ', 'അടുത്ത ആസനം', 'পরের আসন',
    'पुढचे आसन', 'આગલું આસન', 'ਅਗਲਾ ਆਸਣ', 'ପରବର୍ତ୍ତୀ ଆସନ',
    'next',
    'आगे', 'आगे बढ़ो', 'आगे बढ़िए', 'आगे चलो', 'अगला', 'अगला आसन',
    'aage', 'aage badho', 'aage chalo', 'agla', 'agla asan', 'agla aasan',
    'తర్వాత', 'తరువాత', 'తదుపరి', 'ముందుకు', 'ముందుకు వెళ్ళు', 'తర్వాతి ఆసనం',
    'tarvata', 'taruvata', 'tharvatha', 'tarvatha', 'munduku',
  ],
  skip: [
    'தவிர்க்கவும்', 'ಬಿಟ್ಟುಬಿಡಿ', 'ഒഴിവാക്കൂ', 'বাদ দিন',
    'वगळा', 'છોડી દો', 'ਛੱਡ ਦਿਓ', 'ଛାଡ଼ି ଦିଅନ୍ତୁ',
    'இந்த ஆசனத்தைத் தவிர்க்கவும்', 'ಈ ಆಸನವನ್ನು ಬಿಟ್ಟುಬಿಡಿ', 'ഈ ആസനം ഒഴിവാക്കൂ', 'এই আসনটি বাদ দিন',
    'हे आसन वगळा', 'આ આસન છોડી દો', 'ਇਹ ਆਸਣ ਛੱਡ ਦਿਓ', 'ଏହି ଆସନ ଛାଡ଼ି ଦିଅନ୍ତୁ',
    'skip', 'छोड़ो', 'छोड़ दीजिए', 'छोड़ दो', 'यह आसन छोड़ दो', 'यह आसन छोड़ें', 'chhod do', 'chod do',
    'వదిలేయండి', 'వదిలేయి', 'దాటవేయండి', 'ఈ ఆసనం వదిలేయండి', 'vadiley', 'vadileyandi',
  ],
  repeat: [
    'மறுபடியும்', 'ಮತ್ತೊಮ್ಮೆ', 'ഒന്നുകൂടി', 'আরেকবার',
    'पुन्हा', 'ફરીથી', 'ਦੁਬਾਰਾ', 'ଆଉ ଥରେ',
    'repeat',
    'दोहराओ', 'दोहराइए', 'फिर से', 'एक बार और', 'दोबारा', 'फिर से करो',
    'dobara', 'phir se', 'fir se', 'phir se karo', 'dohrao', 'ek baar aur',
    'మళ్లీ', 'మళ్ళీ', 'మళ్లీ చేయండి', 'మళ్ళీ చేయండి', 'మరోసారి', 'ఇంకోసారి',
    'malli', 'malli cheyyi', 'malli cheyandi', 'marosari', 'inkosari',
  ],
  flip: [
    'பக்கம் மாற்றுங்கள்', 'ಬದಿ ಬದಲಿಸಿ', 'വശം മാറ്റൂ', 'পাশ বদলান',
    'बाजू बदला', 'બાજુ બદલો', 'ਪਾਸਾ ਬਦਲੋ', 'ପଟ ବଦଳାନ୍ତୁ',
    'flip', 'switch sides', 'change sides', 'switch side', 'change side', 'other side',
    'दूसरी तरफ', 'दूसरी तरफ़', 'तरफ बदलो', 'दिशा बदलो', 'दूसरी ओर', 'dusri taraf', 'doosri taraf',
    'మరో వైపు', 'వైపు మార్చండి', 'maro vaipu',
  ],
  easier: [
    'எளிதாகச் செய்யுங்கள்', 'ಸುಲಭವಾಗಿ ಮಾಡಿ', 'എളുപ്പമാക്കൂ', 'সহজ করে দিন',
    'सोपं करा', 'સરળ કરો', 'ਸੌਖਾ ਕਰੋ', 'ସହଜ କରନ୍ତୁ',
    'make this easier', 'make it easier', 'easier', 'easier version', 'make it gentle', 'gentler',
    'आसान', 'आसान करो', 'आसान बनाओ', 'और आसान', 'थोड़ा आसान', 'आसान कीजिए', 'आसान बनाइए',
    'aasaan', 'asaan', 'aasaan karo', 'aasaan banao', 'aasaan kar do', 'aasan', 'aasan karo', 'asan karo', 'asaan karo',
    'సులభం', 'సులభంగా', 'సులభంగా చేయండి', 'తేలికగా', 'సులభం చేయండి',
    'sulabham', 'sulabam', 'sulabhanga', 'telikaga', 'thelikaga',
  ],
  'hold longer': [
    'இன்னும் பத்து வினாடிகள்', 'ಇನ್ನೂ ಹತ್ತು ಸೆಕೆಂಡು', 'പത്ത് സെക്കൻഡ് കൂടി', 'আরও দশ সেকেন্ড',
    'आणखी दहा सेकंद', 'દસ સેકન્ડ વધુ', 'ਦਸ ਸਕਿੰਟ ਹੋਰ', 'ଆଉ ଦଶ ସେକେଣ୍ଡ',
    'more time', 'थोड़ी देर और', 'दस सेकंड और', 'थोड़ा और समय', 'thodi der aur', 'das second aur',
    'ఇంకొంచెం సేపు', 'ఇంకా పది సెకన్లు', 'inkonchem sepu',
  ],
}
const commands = new Map<string, string>()
for (const [action, aliases] of Object.entries(phrases))
  for (const alias of aliases) commands.set(normalizeSpeech(alias), action)

export function localCommand(transcript: string) {
  if (negatedCommand(transcript)) return null
  const words = normalizeSpeech(transcript).replace(/^(ok |okay |yogai )+/, '')
  const request = words
    .replace(/^(please |can you |could you |कृपया |ज़रा |जरा |प्लीज़ |प्लीज |దయచేసి |ప్లీజ్ |தயவுசெய்து |ದಯವಿಟ್ಟು |ദയവായി |দয়া করে |કૃપા કરીને |ਕਿਰਪਾ ਕਰਕੇ |ଦୟାକରି )+/, '')
    .replace(/ (please|प्लीज़|प्लीज|ప్లీజ్)$/, '')
  // “Next?” is ambiguous. A polite request must still match a whole
  // command after removing its courtesy words and final punctuation.
  if (/[?？؟]/u.test(transcript) && (request === words || /[?？؟].*[\p{L}\p{N}]/su.test(transcript))) return null
  const bare = request
    .replace(/ now$/, '')
    .replace(/^(stop|end) (the|my|this) (session|practice|workout)$/, 'stop')
    .replace(/^(skip|repeat) ((this|that)( one| pose| asana)?|the (pose|asana))$/, '$1')
    .replace(/^(pause|stop|resume|skip|repeat|next|continue|flip|easier) (करो|कीजिए|karo|చెయ్యి|చేయండి|cheyyi|cheyandi)$/, '$1')
  const extend = /^(hold|stay)( here| this)?( a bit| a little)? longer$/.test(bare)
    || /^(give me|add) (ten|10|more)( more)? seconds$/.test(bare)
  const action = extend ? 'hold longer' : commands.get(bare)
  return action ? { kind: 'command' as const, action } : null
}
