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
  'no', 'not', 'never', 'dont', 'don', 'cannot', 'without',
  'मत', 'मतकरो', 'न', 'ना', 'नहीं', 'नही', 'नइ', 'नको',
  'mat', 'maat', 'nahi', 'nahin', 'nhi', 'nai', 'na',
  'వద్దు', 'వొద్దు', 'కాదు', 'వద్దండి', 'లేదు', 'వద్దని',
  'vaddu', 'vaddhu', 'vadu', 'oddu', 'oddhu', 'kaadu', 'kadu', 'ledu',
])
export function negatedCommand(transcript: string) {
  return normalizeSpeech(transcript).split(' ').some(word =>
    negatives.has(word) ||
    /(?:వద్దు|ొద్దు|కండి|చేయకు|ఆపకు|కూడదు|aapaku|akandi|vaddu|vaddhu)$/.test(word),
  )
}

// Match whole requests only. In particular, "why did the next pose change?"
// belongs to the conversational coach and is never an instruction to skip.
// Short requests to wait are reversible. End practice only with an explicit
// stop or end command.
const phrases = {
  pause: [
    'pause',
    'रुक जाओ', 'रुक जाइए', 'रुको', 'रुकिए', 'रुकें', 'ठहरो', 'ठहरिए', 'पॉज़', 'पॉज',
    'ruk jao', 'ruk jaao', 'ruko', 'rukiye', 'thahro',
    'ఆపు', 'ఆపండి', 'ఆగు', 'ఆగండి', 'aapu', 'apu', 'aapandi', 'aagu', 'aagandi',
  ],
  stop: [
    'stop', 'end practice', 'end session',
    'बंद करो', 'बंद कीजिए', 'खत्म करो', 'ख़त्म करो', 'अभ्यास बंद करो', 'band karo', 'khatam karo', 'khatm karo',
    'ఆపేయి', 'ఆపేయండి', 'ముగించండి', 'సాధన ఆపండి', 'aapey', 'aapeyandi', 'muginchandi',
  ],
  resume: [
    'resume', 'continue',
    'जारी रखो', 'जारी रखें', 'जारी रखिए', 'फिर से शुरू करो', 'शुरू करो', 'शुरू कीजिए',
    'jaari rakho', 'jari rakho', 'shuru karo', 'phir se shuru karo',
    'కొనసాగించు', 'కొనసాగించండి', 'మళ్లీ మొదలుపెట్టు', 'మళ్ళీ మొదలుపెట్టండి',
    'konasaginchu', 'konasaginchandi', 'malli modalu pettu',
  ],
  next: [
    'next',
    'आगे', 'आगे बढ़ो', 'आगे बढ़िए', 'आगे चलो', 'अगला', 'अगला आसन',
    'aage', 'aage badho', 'aage chalo', 'agla', 'agla asan', 'agla aasan',
    'తర్వాత', 'తరువాత', 'తదుపరి', 'ముందుకు', 'ముందుకు వెళ్ళు', 'తర్వాతి ఆసనం',
    'tarvata', 'taruvata', 'tharvatha', 'tarvatha', 'munduku',
  ],
  skip: [
    'skip', 'छोड़ो', 'छोड़ दीजिए', 'छोड़ दो', 'chhod do', 'chod do',
    'వదిలేయండి', 'వదిలేయి', 'దాటవేయండి', 'vadiley', 'vadileyandi',
  ],
  repeat: [
    'repeat',
    'दोहराओ', 'दोहराइए', 'फिर से', 'एक बार और', 'दोबारा', 'फिर से करो',
    'dobara', 'phir se', 'fir se', 'phir se karo', 'dohrao', 'ek baar aur',
    'మళ్లీ', 'మళ్ళీ', 'మళ్లీ చేయండి', 'మళ్ళీ చేయండి', 'మరోసారి', 'ఇంకోసారి',
    'malli', 'malli cheyyi', 'malli cheyandi', 'marosari', 'inkosari',
  ],
  flip: [
    'flip', 'switch sides', 'दूसरी तरफ', 'दूसरी तरफ़', 'तरफ बदलो', 'dusri taraf', 'doosri taraf',
    'మరో వైపు', 'వైపు మార్చండి', 'maro vaipu',
  ],
  easier: [
    'make this easier', 'make it easier', 'easier', 'easier version', 'make it gentle', 'gentler',
    'आसान', 'आसान करो', 'आसान बनाओ', 'और आसान', 'थोड़ा आसान', 'आसान कीजिए', 'आसान बनाइए',
    'aasaan', 'asaan', 'aasaan karo', 'aasaan banao', 'aasaan kar do', 'aasan', 'aasan karo', 'asan karo', 'asaan karo',
    'సులభం', 'సులభంగా', 'సులభంగా చేయండి', 'తేలికగా', 'సులభం చేయండి',
    'sulabham', 'sulabam', 'sulabhanga', 'telikaga', 'thelikaga',
  ],
  'hold longer': [
    'more time', 'थोड़ी देर और', 'दस सेकंड और', 'थोड़ा और समय', 'thodi der aur', 'das second aur',
    'ఇంకొంచెం సేపు', 'ఇంకా పది సెకన్లు', 'inkonchem sepu',
  ],
}
const commands = new Map<string, string>()
for (const [action, aliases] of Object.entries(phrases))
  for (const alias of aliases) commands.set(normalizeSpeech(alias), action)

export function localCommand(transcript: string) {
  if (negatedCommand(transcript)) return null
  const bare = normalizeSpeech(transcript)
    .replace(/^(please |can you |could you |ok |okay |yogai |कृपया |ज़रा |जरा |प्लीज़ |प्लीज |దయచేసి |ప్లీజ్ )+/, '')
    .replace(/ (please|प्लीज़|प्लीज|ప్లీజ్)$/, '')
    .replace(/^(pause|stop|resume|skip|repeat|next|continue|flip|easier) (करो|कीजिए|karo|చెయ్యి|చేయండి|cheyyi|cheyandi)$/, '$1')
  const extend = /^(hold|stay)( here| this)?( a bit| a little)? longer$/.test(bare)
    || /^(give me|add) (ten|10|more)( more)? seconds$/.test(bare)
  const action = extend ? 'hold longer' : commands.get(bare)
  return action ? { kind: 'command' as const, action } : null
}
