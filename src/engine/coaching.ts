import { poses, type Language } from '../catalog'
import { cueKeyFor, cueText } from '../voice/cues'
import { guidedLines, poseName } from './guidedLines'
import { localCommand, negatedCommand, normalizeSpeech } from './commands'
import { opposite, type Side } from './mirrorMath'
import { remainingMs, targetMs, type SessionState } from './sessionMachine'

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
  // What the voice should say for this beat, if anything.
  speak: 'setup' | 'correction' | 'breath' | 'release' | 'modification' | null
  // Pre-generated studio cue key for corrections.
  cueKey: string | null
  remainingSeconds: number
}

// A change to one of these instructions must interrupt any stale posture
// cue, even if that cue has already started playing.
export function guidancePriority(b?: Beat) {
  if (b?.speak === 'release') return 'release'
  return b?.cueKey?.startsWith('ease_') ? b.cueKey : null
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
  if (!pose)
    return { phase: 'release', pill: 'Done', text: '', speak: null, cueKey: null, remainingSeconds: 0 }
  const code = live.language ?? 'unknown'
  const hi = code === 'hi-IN', te = code === 'te-IN'
  const lines = guidedLines(pose.slug, code, live.guardrails, s.side)
  if (s.paused)
    return {
      phase: phaseOf(s, live.steadyCue, false),
      pill: hi ? 'विराम' : te ? 'విరామం' : 'Paused',
      text: hi ? 'अभ्यास रुका है। तैयार हों तो कहिए “जारी रखो”।'
        : te ? 'సాధన ఆగింది. సిద్ధంగా ఉన్నప్పుడు “కొనసాగించండి” అనండి.'
          : 'Practice paused. Say resume when you are ready.',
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
  const label = hi ? { enter: 'तैयारी', align: 'सुधार', hold: 'ठहरिए', release: 'विश्राम' }
    : te ? { enter: 'సిద్ధం', align: 'సవరణ', hold: 'ఇలాగే ఉండండి', release: 'విశ్రాంతి' }
      : phaseLabel
  const time = hi ? `${remainingSeconds} सेकंड बाकी` : te ? `ఇంకా ${remainingSeconds} సెకన్లు` : `${remainingSeconds}s left`
  const pill = label[phase] + (phase === 'hold' || phase === 'align' ? ' · ' + time : '')
  const base = { phase, pill, remainingSeconds, cueKey: null as string | null }
  // If tracking drops, do not keep coaching a hold or release while the clock
  // is frozen. Preview deliberately has no score and uses its own clock.
  if (!live.demo && live.score === null) {
    const upper = live.framing === 'upper'
    return {
      ...base,
      pill: hi ? 'कैमरा' : te ? 'కెమెరా' : 'Find your frame',
      text: upper
        ? hi ? 'थोड़ा पीछे जाइए ताकि पैर भी दिखें।'
          : te ? 'కాళ్లు కూడా కనిపించేలా కొంచెం వెనక్కి వెళ్లండి.'
            : 'Step back so your legs are in view.'
        : hi ? 'कैमरे के सामने आइए ताकि आपका आसन दिखे।'
          : te ? 'మీ ఆసనం కనిపించేలా కెమెరా ముందుకు రండి.'
            : 'Move into view so I can see your pose.',
      speak: null,
    }
  }
  if (phase === 'release') return { ...base, text: lines.release, speak: 'release' }
  // Never ask for a deeper bend during an observed over-bend, even in the
  // entry phase. Cancel conflicting audio immediately, then debounce speech.
  const ease = !live.demo && easeKnee(live.cue, code, live.score)
  if (ease) return {
    ...base, ...ease,
    speak: live.steadyCue === live.cue ? 'correction' : null,
  }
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
    const correction = live.cueKey ? cueText(live.cueKey, code) : undefined
    return { ...base, text: correction ?? live.steadyCue + '.', speak: 'correction', cueKey: live.cueKey }
  }
  return { ...base, text: lines.setup, speak: null }
}
function easeKnee(cue: string | null, code: Language, score: number | null) {
  const key = cueKeyFor(cue, score)
  const text = key.startsWith('ease_') && cueText(key, code)
  return text ? { cueKey: key, text } : undefined
}
const lower = (t: string) => t.charAt(0).toLowerCase() + t.slice(1)
function breathShort(b: string) {
  // "Breathe slowly and evenly, ..." -> "breathe slowly"
  const m = b.toLowerCase().match(/^(breathe|keep breathing)[^,.]*/)
  return m ? m[0].replace('keep breathing', 'breathe') : 'breathe slowly'
}

export type SessionSnapshot = {
  pose: string
  sanskrit: string
  side: string | null
  phase: Phase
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

// What comes after the current pose/side. Bilateral poses go to the other side first.
export function nextStep(s: SessionState): { nextPose: string; nextSide: string | null } {
  const pose = poses[s.ids[s.index]]
  if (pose?.activeScreenSide) {
    const other = opposite(s.side)
    if ((s.practice?.[other] ?? 0) < targetMs(s, other))
      return { nextPose: pose.name, nextSide: other.toLowerCase() }
  }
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
): SessionSnapshot {
  const pose = poses[s.ids[s.index]]
  const lines = pose && guidedLines(pose.slug, live.language ?? 'unknown', live.guardrails, s.side)
  const next = nextStep(s)
  return {
    pose: pose?.name ?? '',
    sanskrit: pose?.sanskrit ?? '',
    side: pose?.activeScreenSide ? s.side.toLowerCase() : null,
    phase: b.phase,
    holdSeconds: Math.floor((s.practice?.[s.side] ?? 0) / 1000),
    targetSeconds: Math.round(targetMs(s) / 1000),
    remainingSeconds: b.remainingSeconds,
    alignedSeconds: Math.floor((s.held[s.side] ?? 0) / 1000),
    poseIndex: s.index + 1,
    totalPoses: s.ids.length,
    nextPose: next.nextPose,
    nextSide: next.nextSide,
    breath: lines?.breath ?? '',
    modification: easeKnee(live.cue, live.language ?? 'unknown', live.score)?.text ?? lines?.modification ?? '',
    framing: live.framing,
    cue: live.cue,
    score: live.score,
    guardrails: live.guardrails,
    adaptationReason: s.adaptationReason,
    partial: !!live.partial,
    paused: s.paused,
    easier: !!s.easier,
    revision: s.index + '-' + s.side,
  }
}

// Instant, local answers for predictable questions (0 ms, no LLM round trip).
export type LocalAnswer = { kind: 'answer'; text: string } | { kind: 'command'; action: string }
function snapshotLines(snap: SessionSnapshot, code: Language) {
  const pose = poses.find(p => p.name === snap.pose)
  return pose && guidedLines(pose.slug, code, snap.guardrails, snap.side === 'left' ? 'LEFT' : 'RIGHT')
}

export function commandReply(action: string, code: Language, snap?: SessionSnapshot) {
  if (action === 'hold longer')
    return code === 'hi-IN' ? 'ज़रूर। दस सेकंड और, साँस सहज रखिए।'
      : code === 'te-IN' ? 'సరే, ఇంకో పది సెకన్లు. హాయిగా శ్వాస తీసుకోండి.'
        : 'Sure, ten more seconds. Stay with your breath.'
  if (action === 'easier' && snap)
    return easeKnee(snap.cue, code, snap.score)?.text ?? snapshotLines(snap, code)?.modification ?? snap.modification
  return ''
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
  // Infer a reply language when no detection result has arrived yet.
  const code = language && language !== 'unknown' ? language
    : /[\u0900-\u097f]|kitn|agla|saans/.test(t) ? 'hi-IN'
      : /[\u0c00-\u0c7f]|entha|enta|tarva|tharva|shvasa/.test(t) ? 'te-IN'
        : 'en-IN'
  if (code !== 'en-IN' && code !== 'hi-IN' && code !== 'te-IN') return null
  const count = t.split(' ').length
  const hi = code === 'hi-IN', te = code === 'te-IN'
  const seconds = snap.remainingSeconds
  if (count <= 9 && /(how much longer|how long(er)? (left|more)|how many seconds|time left|seconds left|how much time|time remaining|कितन[ाीे] (समय|टाइम|देर|सेकंड|time)|kitn[aiue] (time|samay|der|seconds)|ఎంత( సమయం| టైమ్| టైం| సేపు| time|సేపు)|ఎన్ని సెకన్లు|en(th|t)a ?(time|samayam|sepu))/.test(t)) {
    if (hi) return {
      kind: 'answer',
      text: seconds <= 1 ? 'बस हो गया। धीरे से आसन छोड़िए।'
        : `${snap.side ? 'इस ओर ' : ''}${seconds} सेकंड बाकी हैं। साँस सहज रखिए।`,
    }
    if (te) return {
      kind: 'answer',
      text: seconds <= 1 ? 'దాదాపు అయింది. మెల్లగా ఆసనం వదలండి.'
        : `${snap.side ? 'ఈ వైపు ' : ''}ఇంకా ${seconds} సెకన్లు. నెమ్మదిగా శ్వాస తీసుకోండి.`,
    }
    const side = snap.side ? ' on this side' : ''
    return {
      kind: 'answer',
      text: seconds <= 1
        ? 'Almost done' + side + '. Get ready to release.'
        : 'About ' + seconds + ' seconds left' + side + '. Keep breathing slowly.',
    }
  }
  const asksNext = /(what s next|whats next|what is next|next pose|which pose is next|what comes next)/.test(t)
    || /^(अगला आसन क्या है|आगे क्या है|agla asan kya hai|aage kya hai|తర్వాత ఏంటి|తర్వాతి ఆసనం ఏది|tarvata enti|tharvatha enti)$/.test(t)
  if (count <= 7 && asksNext && !/\b(why|changed?|replaced?|swap)\b/.test(t)) {
    const last = snap.nextPose === 'the end of the session'
    const pose = poses.find(p => p.name === snap.nextPose)
    const name = pose ? poseName(pose.slug, code) : snap.nextPose
    const left = snap.nextSide === 'left'
    if (hi) return {
      kind: 'answer',
      text: last ? 'यह आखिरी आसन है। फिर थोड़ा आराम करेंगे।'
        : `अब ${name}${snap.nextSide ? left ? ' बाईं ओर' : ' दाईं ओर' : ''} करेंगे।`,
    }
    if (te) return {
      kind: 'answer',
      text: last ? 'ఇదే చివరి ఆసనం. తర్వాత కాసేపు విశ్రాంతి తీసుకుందాం.'
        : `తర్వాత ${snap.nextSide ? left ? 'ఎడమ వైపు ' : 'కుడి వైపు ' : ''}${name} చేద్దాం.`,
    }
    const n = snap.nextSide ? snap.nextSide + ' side of ' + name : name
    return {
      kind: 'answer',
      text: last ? 'This is the last pose. Then we rest.'
        : `Next is ${n}. ${seconds} seconds left here.`,
    }
  }
  if (count <= 9 && /(how should i breathe|how do i breathe|when do i breathe|inhale or exhale|breathing|साँस कैसे|सांस कैसे|saans kaise|శ్వాస ఎలా|ఊపిరి ఎలా|shvasa ela)/.test(t))
    return { kind: 'answer', text: snapshotLines(snap, code)?.breath ?? snap.breath }
  return null
}
export type { Side }
