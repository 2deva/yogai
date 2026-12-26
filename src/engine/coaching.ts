import { poses, type Language, type Slug } from '../catalog'
import { coachLanguage } from './coachLanguage'
import { cueKeyFor, cueText } from '../voice/cues'
import { guidedLines, poseName } from './guidedLines'
import { localCommand, negatedCommand, normalizeSpeech } from './commands'
import { opposite, type Side } from './mirrorMath'
import { hasNextSide, remainingMs, targetMs, type SessionState } from './sessionMachine'

export { guidedLines, localCommand, negatedCommand }

// Calm 4-beat coaching arc for every pose/side.
export type Phase = 'enter' | 'align' | 'hold' | 'release'
export const ENTER_MS = 4500
export const RELEASE_MS = 3000
// A correction is only surfaced once the same drift persists this long.
export const DRIFT_MS = 1500
// If alignment never locks, stop correcting after this long in Align and
// switch to a supportive hold (without praising alignment).
export const ALIGN_MAX_MS = 8000

export type Drift = { key: string | null; since: number; steady: string | null }
export const freshDrift = (): Drift => ({ key: null, since: 0, steady: null })
// Track how long the same correction has been showing. A changed or cleared
// correction restarts the 1.5 s debounce.
export function trackDrift(d: Drift, cue: string | null, now: number): Drift {
  if (!cue) return freshDrift()
  if (cue !== d.key) return { key: cue, since: now, steady: null }
  return now - d.since >= DRIFT_MS ? { ...d, steady: cue } : d
}

export type Beat = {
  phase: Phase
  // Tiny pill label, e.g. "Hold · 12s left".
  pill: string
  // One short on-screen instruction (8–12 words).
  text: string
  // Candidate script only. The lifecycle authorizes actual speech, including
  // moving the release out of the active hold and into completion.
  speak: 'setup' | 'correction' | 'breath' | 'release' | 'modification' | 'framing' | null
  // Pre-generated studio cue key for corrections.
  cueKey: string | null
  remainingSeconds: number
}

// A change to one of these instructions must interrupt any stale posture
// cue, even if that cue has already started playing.
export function isLimitCue(key?: string | null) {
  return key === 'limit_shoulders' || !!key?.startsWith('ease_')
}

export function guidancePriority(b?: Beat) {
  if (b?.speak === 'release') return 'release'
  return b && isLimitCue(b.cueKey) ? b.cueKey : null
}

export const phaseLabel: Record<Phase, string> = {
  enter: 'Enter',
  align: 'Align',
  hold: 'Hold',
  release: 'Release',
}

export function phaseOf(
  s: SessionState,
  _steadyCue: string | null,
  alignedNow: boolean,
): Phase {
  const practice = s.practice?.[s.side] ?? 0
  if (remainingMs(s) <= RELEASE_MS) return 'release'
  if (practice < ENTER_MS) return 'enter'
  if (s.locked || alignedNow) return 'hold'
  // Supportive hold: after the align window, stop correcting.
  if (practice >= ENTER_MS + ALIGN_MAX_MS) return 'hold'
  return 'align'
}

const secs = (ms: number) => Math.max(0, Math.ceil(ms / 1000))

export function beat(
  s: SessionState,
  live: {
    cue: string | null
    score: number | null
    steadyCue: string | null
    cueKey: string | null
    demo?: boolean
    framing?: string
    partial?: boolean
    language?: Language
    guardrails?: readonly string[]
  },
): Beat {
  const pose = poses[s.ids[s.index]]
  const remainingSeconds = secs(remainingMs(s))
  const code = live.language ?? 'unknown'
  const copy = coachLanguage(code)
  if (!pose)
    return { phase: 'release', pill: copy.done, text: '', speak: null, cueKey: null, remainingSeconds: 0 }
  const lines = guidedLines(pose.slug, code, live.guardrails ?? s.comfort, s.side)
  if (s.paused)
    return {
      phase: phaseOf(s, live.steadyCue, false),
      pill: copy.paused,
      text: copy.resume,
      speak: null,
      cueKey: null,
      remainingSeconds,
    }
  const alignedNow = !live.partial && live.score === 100
  const phase = live.demo
    ? remainingMs(s) <= RELEASE_MS
      ? 'release'
      : (s.practice?.[s.side] ?? 0) < ENTER_MS
        ? 'enter'
        : 'hold'
    : phaseOf(s, live.steadyCue, alignedNow)
  const time = code === 'en-IN' || code === 'unknown' ? remainingSeconds + 's left'
    : copy.time(remainingSeconds).replace(/[.।]$/, '')
  const pill = copy[phase] + (phase === 'hold' || phase === 'align' ? ' · ' + time : '')
  const base = { phase, pill, remainingSeconds, cueKey: null as string | null }
  // If tracking drops, do not keep coaching a hold or release while the clock
  // is frozen. Preview deliberately has no score and uses its own clock.
  if (!live.demo && live.score === null) {
    const key = cueKeyFor(live.cue, null)
    // The standing clip can explicitly ask the student to stand up.
    const framing = key !== 'step_into_view' ? key
      : pose.slug.startsWith('seated-') ? 'frame_seated'
      : live.framing === 'upper' ? 'frame_legs' : key
    return {
      ...base,
      pill: copy.camera,
      text: cueText(framing, code) ?? (framing === 'frame_legs' ? copy.legs : copy.view),
      speak: 'framing', cueKey: framing,
    }
  }
  // Keep visible safety limits ahead of setup and midpoint breathing, even
  // during the quiet final seconds before the actual release.
  const ease = !live.demo && limitCorrection(live.cue, code, live.score)
  if (ease) return {
    ...base, ...ease,
    speak: live.steadyCue === live.cue ? 'correction' : null,
  }
  if (phase === 'release') return { ...base, text: lines.release, speak: 'release' }
  if (s.easier)
    return { ...base, text: lines.modification, speak: 'modification' }
  if (phase === 'enter')
    return { ...base, text: s.index > 0 && s.side === 'RIGHT' ? lines.transition : lines.setup, speak: 'setup' }
  if (phase === 'hold') {
    const supportive = !live.demo && (live.partial || (!s.locked && !alignedNow))
    const english = code === 'unknown' || code === 'en-IN'
    return {
      ...base,
      text: !english ? lines.breath : supportive
        ? 'Stay comfortable here — ' + lower(lines.breath)
        : 'Steady there — ' + breathShort(lines.breath) + ', ' + remainingSeconds + 's left.',
      speak: 'breath',
    }
  }
  if (live.steadyCue) {
    const cueKey = directionalCue(live.cueKey, pose.slug, s.side)
    const correction = cueKey ? cueText(cueKey, code) : undefined
    return { ...base, text: correction ?? live.steadyCue + '.', speak: 'correction', cueKey }
  }
  return { ...base, text: lines.setup, speak: null }
}
// Only the arm opposite the lean should rise in a side stretch.
function directionalCue(key: string | null, slug: Slug | undefined, side: Side) {
  if (key === 'reach_higher' && (slug === 'seated-side-stretch' || slug === 'standing-side-bend'))
    return side === 'RIGHT' ? 'lift_left_arm' : 'lift_right_arm'
  return key
}

function limitCorrection(cue: string | null, code: Language, score: number | null) {
  const key = cueKeyFor(cue, score)
  const text = isLimitCue(key) && cueText(key, code)
  return text ? { cueKey: key, text } : undefined
}
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)
function breathShort(b: string) {
  // "Breathe slowly and evenly, ..." -> "breathe slowly"
  const m = b.toLowerCase().match(/^(breathe|keep breathing)[^,.]*/)
  return m ? m[0].replace('keep breathing', 'breathe') : 'breathe slowly'
}

export type SessionClockContext = {
  pose: string
  sanskrit: string
  side: string | null
  phase: SessionState['lifecycle']['phase']
  beat: Beat['phase']
  elapsedSec: number
  remainingSec: number
  targetSec: number
  howToSteps: Omit<ReturnType<typeof guidedLines>, 'transition'>
  language: Language
  alignmentScore: number | null
  topIssue: string | null
  // Keep the original fields available to earlier clients.
  holdSeconds: number
  targetSeconds: number
  remainingSeconds: number
  alignedSeconds: number
  poseIndex: number
  totalPoses: number
  nextPose: string
  nextSide: string | null
  breath: string
  modification: string
  framing: string
  cue: string | null
  score: number | null
  guardrails: string[]
  adaptationReason: string
  partial: boolean
  paused: boolean
  easier: boolean
  revision: string
}
export type SessionSnapshot = SessionClockContext

// What comes after the current pose/side. Bilateral poses go to the other side first.
export function nextStep(s: SessionState): { nextPose: string; nextSide: string | null } {
  const pose = poses[s.ids[s.index]]
  if (hasNextSide(s))
    return { nextPose: pose.name, nextSide: opposite(s.side).toLowerCase() }
  const next = poses[s.ids[s.index + 1]]
  if (!next) return { nextPose: 'the end of the session', nextSide: null }
  return {
    nextPose: next.name,
    nextSide: next.activeScreenSide ? 'right' : null,
  }
}

export function snapshot(
  s: SessionState,
  b: Beat,
  live: {
    cue: string | null
    score: number | null
    guardrails: string[]
    framing: string
    partial?: boolean
    language?: Language
  },
): SessionClockContext {
  const pose = poses[s.ids[s.index]]
  const language = !live.language || live.language === 'unknown' ? 'en-IN' : live.language
  const lines = pose && guidedLines(pose.slug, language, live.guardrails, s.side)
  // The UI beat may be a render behind the store when a turn begins.
  const elapsedSec = Math.floor(s.practice[s.side] / 1000)
  const targetSec = pose ? secs(targetMs(s)) : 0
  const remainingSec = pose ? secs(remainingMs(s)) : 0
  const preview = s.simulated || live.framing === 'preview'
  const alignmentScore = preview || !pose ? null : live.score
  const topIssue = preview || !pose || cueKeyFor(live.cue, alignmentScore) === 'step_into_view'
    ? null : live.cue
  const ease = limitCorrection(topIssue, language, alignmentScore)?.text
  const upper = !!live.partial || pose?.slug.startsWith('seated-')
  const howToSteps = {
    setup: ease ?? lines?.setup ?? '',
    breath: lines?.breath ?? '',
    modification: ease ?? lines?.modification ?? '',
    release: lines?.release ?? '',
  }
  const next = nextStep(s)
  return {
    pose: pose?.name ?? '',
    sanskrit: pose?.sanskrit ?? '',
    side: pose?.activeScreenSide ? s.side.toLowerCase() : null,
    phase: s.lifecycle.phase,
    beat: b.phase,
    elapsedSec, targetSec, remainingSec, howToSteps, language, alignmentScore, topIssue,
    holdSeconds: elapsedSec,
    targetSeconds: targetSec,
    remainingSeconds: remainingSec,
    alignedSeconds: preview ? 0 : Math.floor((upper ? s.upperHeld : s.held)[s.side] / 1000),
    poseIndex: Math.min(s.index + 1, s.ids.length),
    totalPoses: s.ids.length,
    nextPose: next.nextPose,
    nextSide: next.nextSide,
    breath: howToSteps.breath,
    modification: howToSteps.modification,
    framing: preview ? 'preview' : live.framing,
    cue: topIssue,
    score: alignmentScore,
    guardrails: live.guardrails,
    adaptationReason: s.adaptationReason,
    partial: !preview && !!upper,
    paused: s.paused,
    easier: !!s.easier,
    revision: s.index + '-' + s.side,
  }
}

// Instant, local answers for predictable questions (0 ms, no LLM round trip).
export type LocalAnswer = { kind: 'answer'; text: string } | { kind: 'command'; action: string }
function snapshotLines(snap: SessionSnapshot, code: Language) {
  if (snap.language === code) return snap.howToSteps
  // A first auto-detected reply can precede the language change in React.
  const pose = poses.find(p => p.name === snap.pose)
  if (!pose) return snap.howToSteps
  const lines = guidedLines(pose.slug, code, snap.guardrails, snap.side === 'left' ? 'LEFT' : 'RIGHT')
  const ease = limitCorrection(snap.topIssue, code, snap.alignmentScore)?.text
  return ease ? { ...lines, setup: ease, modification: ease } : lines
}

export function commandReply(action: string, code: Language, snap?: SessionSnapshot) {
  const copy = coachLanguage(code)
  if (action === 'hold longer') return snap?.remainingSec === 0 ? copy.ended : copy.longer
  if (action === 'easier' && snap)
    return snapshotLines(snap, code).modification
  return ''
}

function inferredLanguage(t: string, current: Language): Language {
  if (/\p{Script=Devanagari}/u.test(t)) return current === 'mr-IN' || /किती|पुढे|कसे|घ्यावा|आहे/.test(t) ? 'mr-IN' : 'hi-IN'
  if (/\p{Script=Telugu}|entha|enta|tarva|tharva|shvasa|ela che|sarig/u.test(t)) return 'te-IN'
  if (/kitn|agla|saans|kaise|sahi/.test(t)) return 'hi-IN'
  if (/\p{Script=Tamil}/u.test(t)) return 'ta-IN'
  if (/\p{Script=Kannada}/u.test(t)) return 'kn-IN'
  if (/\p{Script=Malayalam}/u.test(t)) return 'ml-IN'
  if (/\p{Script=Bengali}/u.test(t)) return 'bn-IN'
  if (/\p{Script=Gujarati}/u.test(t)) return 'gu-IN'
  if (/\p{Script=Gurmukhi}/u.test(t)) return 'pa-IN'
  if (/\p{Script=Oriya}/u.test(t)) return 'od-IN'
  return 'en-IN'
}

const questions = {
  time: /எவ்வளவு நேரம்|எத்தனை வினாடி|ಎಷ್ಟು ಸಮಯ|ಎಷ್ಟು ಸೆಕೆಂ|എത്ര സമയം|എത്ര സെക്ക|কত সময়|কতক্ষণ|কত সেকেন্ড|किती वेळ|किती सेकंद|કેટલો સમય|કેટલી સેકન્ડ|ਕਿੰਨਾ ਸਮਾਂ|ਕਿੰਨੇ ਸਕਿੰਟ|କେତେ ସମୟ|କେତେ ସେକେଣ୍ଡ/,
  breath: /எப்படி மூச்சு|மூச்சு எப்படி|ಉಸಿರು ಹೇಗೆ|ಹೇಗೆ ಉಸಿರಾಡ|ശ്വാസം എങ്ങനെ|എങ്ങനെ ശ്വാസ|কীভাবে শ্বাস|কিভাবে শ্বাস|শ্বাস কীভাবে|श्वास कसा|શ્વાસ કેવી રીતે|ਸਾਹ ਕਿਵੇਂ|ଶ୍ୱାସ କେମିତି|କେମିତି ଶ୍ୱାସ/,
  setup: /(?:எப்படி செய்வது|ಹೇಗೆ ಮಾಡಬೇಕು|എങ്ങനെ ചെയ്യാം|কীভাবে করব|কিভাবে করব|कसे करायचे|कसं करायचं|કેવી રીતે કરવું|ਕਿਵੇਂ ਕਰਾਂ|କେମିତି କରିବି)$/,
  alignment: /(?:சரியாக செய்கிறேனா|சரியாகச் செய்கிறேனா|ಸರಿಯಾಗಿ ಮಾಡುತ್ತಿದ್ದೇನಾ|ശരിയാണോ|ঠিক করছি|बरोबर आहे का|બરાબર છે|ਸਹੀ ਕਰ ਰਿਹਾ ਹਾਂ|ਸਹੀ ਕਰ ਰਹੀ ਹਾਂ|ଠିକ୍ କରୁଛି କି)$/,
  next: /^(?:அடுத்து என்ன|ಮುಂದೇನು|ಮುಂದೆ ಏನು|അടുത്തത് എന്താണ്|അടുത്തത് എന്ത്|এরপর কী|তারপর কী|पुढे काय|पुढचं आसन कोणतं|હવે પછી શું|આગળ શું|ਅੱਗੇ ਕੀ ਹੈ|ଏହା ପରେ କଣ|ପରେ କଣ)$/,
}

export function localIntent(
  transcript: string,
  snap: SessionSnapshot,
  language?: Language,
): LocalAnswer | null {
  const t = normalizeSpeech(transcript)
  if (!t || negatedCommand(t)) return null
  const command = localCommand(t)
  if (command) return command
  // Detection and manual language choice take priority over script hints.
  const code = language && language !== 'unknown' ? language : inferredLanguage(t, snap.language)
  const copy = coachLanguage(code)
  const count = t.split(' ').length
  const seconds = snap.remainingSec
  const arriving = snap.phase === 'settling' || snap.phase === 'intro'
  const answer = (text: string): LocalAnswer => ({ kind: 'answer', text })
  if (count <= 9 && (questions.time.test(t) || /(how much longer|how long(er)? (is )?(left|more)|how many seconds|time left|seconds left|how much time|time remaining|कितन[ाीे] (समय|टाइम|देर|सेकंड|time)|kitn[aiue] (time|samay|der|seconds)|ఎంత( సమయం| టైమ్| టైం| సేపు| time|సేపు)|ఎన్ని సెకన్లు|en(th|t)a ?(time|samayam|sepu))/.test(t))) {
    const time = copy.time(seconds, !!snap.side)
    return answer(arriving ? copy.starting + ' ' + time : time)
  }
  if (count <= 9 && (questions.breath.test(t) || /(how should i breathe|how do i breathe|when do i breathe|inhale or exhale|breathing|साँस कैसे|सांस कैसे|श्वास कैसे|saans kaise|శ్వాస ఎలా|ఊపిరి ఎలా|shvasa ela)/.test(t)))
    return answer(snapshotLines(snap, code).breath)
  const asksHow = questions.setup.test(t) || /how (?:do i|can i|should i|to) (?:do|perform|get into|enter) (?:this|it|the pose)(?: pose| asana)?(?: correctly)?$/.test(t)
    || /(?:कैसे (?:करें|करूँ|करूं|करना है|करते हैं)|kaise kar(?:e|en|u|un|na hai)|ఎలా (?:చేయాలి|చెయ్యాలి|చేస్తారు|చేయాలో చెప్పండి)|ela che(?:ya|yya)li)$/.test(t)
  if (count <= 9 && asksHow) {
    const steps = snapshotLines(snap, code)
    return answer(snap.easier ? steps.modification : steps.setup)
  }
  const asksAlignment = questions.alignment.test(t) || /(?:am i doing (?:it|this|the pose) (?:right|correctly)|how am i doing|is (?:this|my pose|my alignment) (?:right|correct))$/.test(t)
    || /(?:सही कर (?:रहा|रही) (?:हूँ|हूं)|आसन सही है|sahi kar rah[ai] hu[nm]?|(?:సరిగ్గా|సరిగా) చేస్తున్నానా|ఆసనం సరైనదేనా|sarigg?a chestunnana)$/.test(t)
  if (count <= 9 && asksAlignment) {
    if (snap.framing === 'preview')
      return answer(copy.preview)
    if (arriving) return answer(copy.starting)
    if (seconds === 0) return answer(snapshotLines(snap, code).release)
    if (snap.alignmentScore === null) {
      const key = cueKeyFor(snap.topIssue, null)
      const seated = poses.some(p => p.name === snap.pose && p.slug.startsWith('seated-'))
      return answer(seated && key === 'step_into_view' ? copy.view : cueText(key, code)!)
    }
    if (snap.topIssue) {
      const slug = poses.find(pose => pose.name === snap.pose)?.slug
      const key = directionalCue(cueKeyFor(snap.topIssue, snap.alignmentScore), slug, snap.side === 'left' ? 'LEFT' : 'RIGHT')
      const correction = key && cueText(key, code)
      if (correction) return answer(correction)
    }
    if (snap.partial) return answer(copy.partial)
    if (snap.alignmentScore === 100) return answer(cueText('aligned', code)!)
  }
  const asksNext = questions.next.test(t) || /(what s next|whats next|what is next|next pose|which pose is next|what comes next)/.test(t)
    || /^(अगला आसन क्या है|आगे क्या है|इसके बाद क्या है|अगला क्या है|agla asan kya hai|aage kya hai|తర్వాత ఏంటి|తరువాత ఏంటి|తర్వాతి ఆసనం ఏది|tarvata enti|tharvatha enti)$/.test(t)
  if (count <= 7 && asksNext && !/\b(why|changed?|replaced?|swap)\b/.test(t)) {
    const last = snap.nextPose === 'the end of the session'
    const pose = poses.find(p => p.name === snap.nextPose)
    const name = pose ? poseName(pose.slug, code) : snap.nextPose
    return answer(last ? copy.last : copy.next(name, snap.nextSide))
  }
  return null
}
export type { Side }
