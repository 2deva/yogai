import { poses, type Language, type Slug } from '../catalog'
import { practicePlan } from './comfort'
import { nativeVoiceLanguage } from './voiceLanguage'

type RoutineLanguage = Exclude<Language, 'unknown'>
export type RoutinePlan = {
  title: string
  goal: string
  rationale: string
  poseIndices: number[]
  poseSlugs: Slug[]
  holdSeconds?: number[]
  estimatedSeconds: number
  guardrails: string[]
  language_code: RoutineLanguage
  fallback: boolean
}

export function routineLanguage(prompt: string, current: Language): RoutineLanguage {
  return nativeVoiceLanguage(prompt, current) ?? (current === 'unknown' ? 'en-IN' : current)
}

export function requestedMinutes(prompt: string) {
  // The nine Indic digit sets run from offset 0x66 to 0x6f of each
  // consecutive 128-code-point block, starting with Devanagari.
  const text = prompt.normalize('NFC').replace(/[०-९০-৯੦-੯૦-૯୦-୯௦-௯౦-౯೦-೯൦-൯]/gu,
    digit => String((digit.charCodeAt(0) - 0x0966) % 0x80))
  const match = text.match(/(\d+(?:\.\d+)?)\s*[-–]?\s*(?:min(?:ute)?s?\b|मिनि?ट|నిమిష|நிமிட|நிமிஷ|ನಿಮಿಷ|മിനിറ്റ|মিনিট|મિનિટ|ਮਿੰਟ|ਮਿਨਟ|ମିନିଟ)/iu)
  if (match) return Math.max(1, Math.min(15, Math.round(Number(match[1]))))
}

// Repeat the approved sequence at about 20 seconds per side, shortening
// the last round as needed. Never split a left/right pair or repeat a
// pose at a round boundary, even when the sequence ends where it began.
function timedSequence(ids: number[], minutes: number) {
  const cycle = ids[0] === ids.at(-1) ? ids.slice(0, -1) : ids
  const poseIndices: number[] = []
  const sides: number[] = []
  let count = 0
  while (count < minutes * 3) {
    const id = cycle[poseIndices.length % cycle.length]
    const weight = poses[id].activeScreenSide ? 2 : 1
    poseIndices.push(id)
    sides.push(weight)
    count += weight
  }

  // At most one extra side, so the shortest hold is 60 / 4 = 15 s.
  // Give spare seconds to pairs first, then to any single-sided poses.
  const hold = Math.floor(minutes * 60 / count)
  let spare = minutes * 60 - hold * count
  const holdSeconds = sides.map(() => hold)
  for (const weight of [2, 1]) {
    for (let i = 0; i < sides.length && spare >= weight; i++) {
      if (sides[i] !== weight) continue
      holdSeconds[i]++
      spare -= weight
    }
  }
  return { poseIndices, holdSeconds }
}

// Keep durations, bilateral holds and any matching catalog flow timings in
// sync with the session that will actually run.
export function routinePlan(
  copy: Pick<RoutinePlan, 'title' | 'goal' | 'rationale'>,
  slugs: readonly Slug[],
  language_code: RoutineLanguage,
  guardrails: readonly string[],
  fallback: boolean,
  minutes?: number,
): RoutinePlan {
  const requested = slugs.map(slug => poses.findIndex(pose => pose.slug === slug))
  const base = practicePlan(requested, guardrails)
  const sequence = minutes ? timedSequence(base.ids, minutes) : { poseIndices: base.ids }
  const plan = { ...copy, ...sequence, guardrails: [...guardrails], language_code, fallback }
  return {
    ...plan, poseSlugs: plan.poseIndices.map(id => poses[id].slug),
    estimatedSeconds: practicePlan(plan, guardrails).estimatedSeconds,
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

function localRoutine(prompt: string, language: Language, guardrails: readonly string[], slugs: readonly Slug[]) {
  const code = routineLanguage(prompt, language)
  const [seatedTitle, standingTitle, goal, rationale] = copy[code]
  const title = slugs[0].startsWith('seated-') ? seatedTitle : standingTitle
  return routinePlan({ title, goal, rationale }, slugs, code, guardrails, true, requestedMinutes(prompt))
}

const seatedBreak = ['seated-namaste', 'seated-cactus'] as const

// A missing route means the request has not been checked for discomfort.
// Stay seated and avoid overhead reaches or bends in this case.
export function offlineRoutine(language: Language, guardrails: readonly string[], prompt = '') {
  return localRoutine(prompt, language, guardrails, seatedBreak)
}

export function fallbackRoutine(prompt: string, language: Language, guardrails: readonly string[]) {
  const short = /\b(?:quick|short|brief|one[- ]minute|1\s*min)|छोट|చిన్న|சிறிய|ಚಿಕ್ಕ|ചെറിയ|ছোট|ટૂંક|लहान|ਛੋਟ|ଛୋଟ/i.test(prompt)
  const standing = !guardrails.length &&
    /\b(?:standing|stand)\b|खड़|खड[े़]|నిలబడి|நின்று|ನಿಂತು|നിന്നു|দাঁড়িয়ে|ઊભા|उभे|ਖੜ੍ਹੇ|ଠିଆ/i.test(prompt) &&
    !/\b(?:seated|sitting|desk|chair|no|not|avoid|without|can['’]?t|cannot)\b|बैठ|बसून|కూర్చ|அமர்|உட்கார்|ಕುಳಿತ|ഇരുന്ന|বসে|બેસી|ਬੈਠ|ବସି/i.test(prompt)
  if (standing) return localRoutine(prompt, language, guardrails, short
    ? ['mountain', 'raised-arms'] : ['mountain', 'raised-arms', 'standing-side-bend'])
  if (short || guardrails.includes('back-gentle') || guardrails.includes('shoulder-gentle'))
    return offlineRoutine(language, guardrails, prompt)
  const seated: Slug[] = [...seatedBreak, 'seated-side-stretch']
  if (/\b(?:evening|wind down|bedtime|3\s*min)|शाम|संध्याकाळ|సాయంత్ర|மாலை|ಸಂಜೆ|വൈകുന്നേര|সন্ধ্যা|સાંજ|ਸ਼ਾਮ|ସନ୍ଧ୍ୟା/i.test(prompt))
    seated.push('seated-namaste')
  return localRoutine(prompt, language, guardrails, seated)
}
