import { poses, type Language, type Slug } from '../catalog'
import { practicePlan } from './comfort'

type RoutineLanguage = Exclude<Language, 'unknown'>
export type RoutinePlan = {
  title: string
  goal: string
  rationale: string
  poseIndices: number[]
  poseSlugs: Slug[]
  estimatedSeconds: number
  guardrails: string[]
  language_code: RoutineLanguage
  fallback: boolean
}

// Keep durations, bilateral holds and any matching catalog flow timings in
// sync with the session that will actually run.
export function routinePlan(
  copy: Pick<RoutinePlan, 'title' | 'goal' | 'rationale'>,
  slugs: readonly Slug[],
  language_code: RoutineLanguage,
  guardrails: readonly string[],
  fallback: boolean,
): RoutinePlan {
  const requested = slugs.map(slug => poses.findIndex(pose => pose.slug === slug))
  const { ids, estimatedSeconds } = practicePlan(requested, guardrails)
  return {
    ...copy, poseIndices: ids, poseSlugs: ids.map(id => poses[id].slug),
    estimatedSeconds, guardrails: [...guardrails], language_code, fallback,
  }
}

const copy = {
  'en-IN': ['A seated pause', 'Standing with ease', 'Move gently with your breath.', 'Short holds give you time to settle into each pose.'],
  'hi-IN': ['बैठकर थोड़ा आराम', 'खड़े होकर सहज अभ्यास', 'साँस के साथ धीरे-धीरे हिलें।', 'हर आसन में थोड़ी देर रुककर सहज हो सकते हैं।'],
  'te-IN': ['కూర్చొని చిన్న విరామం', 'నిలబడి సులభమైన సాధన', 'శ్వాసకు అనుగుణంగా నెమ్మదిగా కదలండి.', 'కాసేపు ఆగితే ప్రతి ఆసనంలో సౌకర్యంగా ఉండవచ్చు.'],
  'ta-IN': ['அமர்ந்து சிறு ஓய்வு', 'நின்று எளிய பயிற்சி', 'மூச்சுக்கு ஏற்ப மெதுவாக அசையுங்கள்.', 'சிறிது நேரம் நிறுத்துவது ஒவ்வொரு நிலையிலும் வசதியாக இருக்க உதவும்.'],
  'kn-IN': ['ಕುಳಿತು ಸ್ವಲ್ಪ ವಿರಾಮ', 'ನಿಂತು ಸರಳ ಅಭ್ಯಾಸ', 'ಉಸಿರಿನೊಂದಿಗೆ ನಿಧಾನವಾಗಿ ಚಲಿಸಿ.', 'ಸ್ವಲ್ಪ ಹೊತ್ತು ನಿಲ್ಲುವುದರಿಂದ ಪ್ರತಿ ಆಸನದಲ್ಲಿ ಆರಾಮವಾಗಿ ಇರಬಹುದು.'],
  'ml-IN': ['ഇരുന്നൊരു ഇടവേള', 'നിന്നുകൊണ്ടുള്ള ലളിതമായ അഭ്യാസം', 'ശ്വാസത്തിനൊപ്പം പതുക്കെ നീങ്ങുക.', 'അൽപനേരം നിൽക്കുന്നത് ഓരോ ആസനത്തിലും സുഖമായി ഇരിക്കാൻ സഹായിക്കും.'],
  'bn-IN': ['বসে একটু বিশ্রাম', 'দাঁড়িয়ে সহজ অনুশীলন', 'শ্বাসের তালে ধীরে নড়াচড়া করুন।', 'কিছুক্ষণ থামলে প্রতিটি আসনে স্বচ্ছন্দ হতে পারবেন।'],
  'gu-IN': ['બેસીને થોડો વિરામ', 'ઊભા રહીને સરળ અભ્યાસ', 'શ્વાસની સાથે ધીમે ધીમે હલો.', 'થોડી વાર થોભવાથી દરેક આસનમાં આરામ મળે છે.'],
  'mr-IN': ['बसून थोडी विश्रांती', 'उभे राहून सहज सराव', 'श्वासाच्या तालावर हळूहळू हालचाल करा.', 'थोडा वेळ थांबल्याने प्रत्येक आसनात सहजता येते.'],
  'pa-IN': ['ਬੈਠ ਕੇ ਥੋੜ੍ਹਾ ਆਰਾਮ', 'ਖੜ੍ਹੇ ਹੋ ਕੇ ਸੌਖਾ ਅਭਿਆਸ', 'ਸਾਹ ਦੇ ਨਾਲ ਹੌਲੀ ਹੌਲੀ ਹਿੱਲੋ।', 'ਥੋੜ੍ਹਾ ਰੁਕਣ ਨਾਲ ਹਰ ਆਸਣ ਵਿੱਚ ਆਰਾਮ ਮਿਲਦਾ ਹੈ।'],
  'od-IN': ['ବସି ଟିକେ ବିରାମ', 'ଠିଆ ହୋଇ ସହଜ ଅଭ୍ୟାସ', 'ଶ୍ୱାସ ସହିତ ଧୀରେ ଧୀରେ ଚଳନ କରନ୍ତୁ।', 'ଅଳ୍ପ ସମୟ ରହିଲେ ପ୍ରତିଟି ଆସନରେ ଆରାମ ମିଳେ।'],
} satisfies Record<RoutineLanguage, [seated: string, standing: string, goal: string, rationale: string]>

function localRoutine(language: Language, guardrails: readonly string[], slugs: readonly Slug[]) {
  const code = language === 'unknown' ? 'en-IN' : language
  const [seatedTitle, standingTitle, goal, rationale] = copy[code]
  const title = slugs[0].startsWith('seated-') ? seatedTitle : standingTitle
  return routinePlan({ title, goal, rationale }, slugs, code, guardrails, true)
}

const seatedBreak = ['seated-namaste', 'seated-cactus'] as const

// A missing route means the request has not been checked for discomfort.
// Stay seated and avoid overhead reaches or bends in this case.
export function offlineRoutine(language: Language, guardrails: readonly string[]) {
  return localRoutine(language, guardrails, seatedBreak)
}

export function fallbackRoutine(prompt: string, language: Language, guardrails: readonly string[]) {
  const short = /\b(?:quick|short|brief|one[- ]minute|1\s*min)|छोट|చిన్న|சிறிய|ಚಿಕ್ಕ|ചെറിയ|ছোট|ટૂંક|लहान|ਛੋਟ|ଛୋଟ/i.test(prompt)
  const standing = !guardrails.length &&
    /\b(?:standing|stand)\b|खड़|खड[े़]|నిలబడి|நின்று|ನಿಂತು|നിന്നു|দাঁড়িয়ে|ઊભા|उभे|ਖੜ੍ਹੇ|ଠିଆ/i.test(prompt) &&
    !/\b(?:seated|sitting|desk|chair|no|not|avoid|without|can['’]?t|cannot)\b|बैठ|बसून|కూర్చ|அமர்|உட்கார்|ಕುಳಿತ|ഇരുന്ന|বসে|બેસી|ਬੈਠ|ବସି/i.test(prompt)
  if (standing) return localRoutine(language, guardrails, short
    ? ['mountain', 'raised-arms'] : ['mountain', 'raised-arms', 'standing-side-bend'])
  if (short || guardrails.includes('back-gentle') || guardrails.includes('shoulder-gentle'))
    return offlineRoutine(language, guardrails)
  const seated: Slug[] = [...seatedBreak, 'seated-side-stretch']
  if (/\b(?:evening|wind down|bedtime|3\s*min)|शाम|संध्याकाळ|సాయంత్ర|மாலை|ಸಂಜೆ|വൈകുന്നേര|সন্ধ্যা|સાંજ|ਸ਼ਾਮ|ସନ୍ଧ୍ୟା/i.test(prompt))
    seated.push('seated-namaste')
  return localRoutine(language, guardrails, seated)
}
