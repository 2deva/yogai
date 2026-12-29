import { poses, type Language, type Slug } from '../catalog'
import { noteEvidence } from '../../server/noteEvidence'
import { practicePlan, suggestedPoses, type ComfortMode } from './comfort'
import { nativeVoiceLanguage } from './voiceLanguage'

type RoutineLanguage = Exclude<Language, 'unknown'>
export type RoutinePlan = {
  title: string
  goal: string
  rationale: string
  poseIndices: number[]
  poseSlugs: Slug[]
  holdSeconds?: number[]
  rounds?: 1 | 2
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

// Holds grow in 5-second steps instead of repeating poses. A gentle hold
// stays between 15 and 60 seconds per side; very short requests may use 10 or 5.
export const HOLD_STEP = 5
export const MIN_HOLD = 15
export const SHORT_HOLD = 10
export const BRIEF_HOLD = 5
export const MAX_HOLD = 60

const sidesOf = (id: number) => poses[id].activeScreenSide ? 2 : 1
const holdSpread = (holds: number[]) => Math.max(...holds) - Math.min(...holds)

type Timed = { poseIndices: number[]; holdSeconds: number[]; rounds: 1 | 2; total: number }

function layout(ids: number[], holds: number[], rounds: 1 | 2): Timed {
  // A closing pose that returns to the opening pose is not repeated where
  // the second round begins.
  const second = rounds === 2 ? (ids[0] === ids.at(-1) ? ids.slice(1) : ids) : []
  const poseIndices = [...ids, ...second]
  const holdSeconds = [...holds, ...(rounds === 2 ? holds.slice(holds.length - second.length) : [])]
  const total = poseIndices.reduce((sum, id, i) => sum + holdSeconds[i] * sidesOf(id), 0)
  return { poseIndices, holdSeconds, rounds, total }
}

// Choose holds (multiples of 5) that bring the routine closest to the
// requested time without passing it, keeping holds as even as possible.
function bestHolds(ids: number[], rounds: 1 | 2, target: number, floor: number) {
  const options: number[] = []
  for (let hold = floor; hold <= MAX_HOLD; hold += HOLD_STEP) options.push(hold)
  let best: { holds: number[]; total: number; spread: number } | undefined
  const holds: number[] = []
  const visit = (index: number) => {
    if (index === ids.length) {
      const total = layout(ids, holds, rounds).total
      if (total > target) return
      const spread = holdSpread(holds)
      if (!best || total > best.total || (total === best.total && spread < best.spread))
        best = { holds: [...holds], total, spread }
      return
    }
    for (const hold of options) {
      holds.push(hold)
      visit(index + 1)
      holds.pop()
    }
  }
  visit(0)
  return best
}

function bestTiming(ids: number[], target: number): Timed {
  // Avoid searching shorter holds for a round that cannot fill the request.
  const longest = layout(ids, ids.map(() => MAX_HOLD), ids.length < 2 ? 1 : 2)
  if (longest.total <= target) return longest

  const candidates: Timed[] = []
  for (const floor of [MIN_HOLD, SHORT_HOLD, BRIEF_HOLD]) {
    for (const rounds of [1, 2] as const) {
      if (rounds === 2 && ids.length < 2) continue
      const found = bestHolds(ids, rounds, target, floor)
      if (found) candidates.push(layout(ids, found.holds, rounds))
    }
    // Prefer the usual minimum hold; only shorten when nothing fits.
    if (candidates.length) break
  }
  if (!candidates.length) {
    // Even the shortest holds run past the request: keep one short round.
    return layout(ids, ids.map(() => BRIEF_HOLD), 1)
  }
  // Use a second round only when one round cannot come as close.
  candidates.sort((a, b) => b.total - a.total || a.rounds - b.rounds ||
    holdSpread(a.holdSeconds) - holdSpread(b.holdSeconds))
  return candidates[0]
}

function timedSequence(ids: number[], minutes: number, comfort: ComfortMode) {
  const target = minutes * 60
  const slots = 5 - ids.length
  let best = bestTiming(ids, target)
  if (best.total < target && slots > 0) {
    const seated = ids.every(id => poses[id].slug.startsWith('seated-'))
    const eligible = suggestedPoses(comfort)
      .filter(slug => slug.startsWith('seated-') === seated)
      .map(slug => poses.findIndex(pose => pose.slug === slug))
      .filter(id => !ids.includes(id))
    // Unused poses with the same side count are interchangeable for timing.
    const single = eligible.filter(id => sidesOf(id) === 1)
    const bilateral = eligible.filter(id => sidesOf(id) === 2)
    const limit = Math.min(slots, eligible.length)
    for (let count = 1; count <= limit && best.total < target; count++) {
      for (let both = 0; both <= count; both++) {
        if (both > bilateral.length || count - both > single.length) continue
        const round = [...ids, ...single.slice(0, count - both), ...bilateral.slice(0, both)]
        const candidate = bestTiming(round, target)
        if (candidate.total > best.total ||
          (candidate.total === best.total && holdSpread(candidate.holdSeconds) < holdSpread(best.holdSeconds)))
          best = candidate
      }
    }
  }
  const { total, ...timed } = best
  return timed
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
  const sequence = minutes ? timedSequence(base.ids, minutes, base.comfort) : { poseIndices: base.ids }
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

// The local recognizer is deterministic and also runs when the browser
// cannot reach the planner. Keep these findings with the practice itself.
export function routineGuardrails<T extends string>(prompt: string, saved: readonly T[]) {
  return [...new Set([...saved, ...noteEvidence(prompt).supported])]
}

export function offlineRoutine(language: Language, guardrails: readonly string[], prompt = '') {
  return localRoutine(prompt, language, routineGuardrails(prompt, guardrails), seatedBreak)
}

export function fallbackRoutine(prompt: string, language: Language, saved: readonly string[]) {
  const guardrails = routineGuardrails(prompt, saved)
  const short = /\b(?:quick|short|brief|one[- ]minute|1\s*min)|छोट|చిన్న|சிறிய|ಚಿಕ್ಕ|ചെറിയ|ছোট|ટૂંક|लहान|ਛੋਟ|ଛୋଟ/i.test(prompt)
  const standing = !guardrails.length &&
    /\b(?:standing|stand)\b|खड़|खड[े़]|నిలబడి|நின்று|ನಿಂತು|നിന്നു|দাঁড়িয়ে|ઊભા|उभे|ਖੜ੍ਹੇ|ଠିଆ/i.test(prompt) &&
    !/\b(?:seated|sitting|desk|chair|no|not|avoid|without|can['’]?t|cannot)\b|बैठ|बसून|కూర్చ|அமர்|உட்கார்|ಕುಳಿತ|ഇരുന്ന|বসে|બેસી|ਬੈਠ|ବସି/i.test(prompt)
  if (standing) return localRoutine(prompt, language, guardrails, short
    ? ['mountain', 'raised-arms'] : ['mountain', 'raised-arms', 'standing-side-bend'])
  if (short || guardrails.includes('back-gentle') || guardrails.includes('shoulder-gentle'))
    return localRoutine(prompt, language, guardrails, seatedBreak)
  const seated: Slug[] = [...seatedBreak, 'seated-side-stretch']
  if (/\b(?:evening|wind down|bedtime|3\s*min)|शाम|संध्याकाळ|సాయంత్ర|மாலை|ಸಂಜೆ|വൈകുന്നേര|সন্ধ্যা|સાંજ|ਸ਼ਾਮ|ସନ୍ଧ୍ୟା/i.test(prompt))
    seated.push('seated-namaste')
  return localRoutine(prompt, language, guardrails, seated)
}
