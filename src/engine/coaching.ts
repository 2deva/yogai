import { poses } from '../catalog'
import { opposite, type Side } from './mirrorMath'
import { remainingMs, targetMs, type SessionState } from './sessionMachine'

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
  speak: 'setup' | 'correction' | 'breath' | 'release' | null
  // Pre-generated studio cue key for corrections.
  cueKey: string | null
  remainingSeconds: number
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
  },
): Beat {
  const pose = poses[s.ids[s.index]]
  const remainingSeconds = secs(remainingMs(s))
  if (!pose)
    return { phase: 'release', pill: 'Done', text: '', speak: null, cueKey: null, remainingSeconds: 0 }
  if (s.paused)
    return {
      phase: phaseOf(s, live.steadyCue, false),
      pill: 'Paused',
      text: 'Practice paused. Say resume when you are ready.',
      speak: null,
      cueKey: null,
      remainingSeconds,
    }
  const alignedNow = live.score === 100
  const phase = live.demo
    ? remainingMs(s) <= RELEASE_MS
      ? 'release'
      : (s.practice?.[s.side] ?? 0) < ENTER_MS
        ? 'enter'
        : 'hold'
    : phaseOf(s, live.steadyCue, alignedNow)
  const pill =
    phaseLabel[phase] +
    (phase === 'hold' || phase === 'align' ? ' · ' + remainingSeconds + 's left' : '')
  const base = { phase, pill, remainingSeconds, cueKey: null as string | null }
  if (s.easier && phase !== 'release')
    return { ...base, text: pose.modification, speak: null }
  if (phase === 'enter') return { ...base, text: pose.setup, speak: 'setup' }
  if (phase === 'release') return { ...base, text: pose.release, speak: 'release' }
  if (phase === 'hold') {
    const supportive = !live.demo && !s.locked && !alignedNow
    return {
      ...base,
      text: supportive
        ? 'Stay comfortable here — ' + lower(pose.breath)
        : 'Steady there — ' + breathShort(pose.breath) + ', ' + remainingSeconds + 's left.',
      speak: 'breath',
    }
  }
  // align
  if (!live.demo && live.score === null)
    return {
      ...base,
      text:
        live.framing === 'none'
          ? 'Step back slightly so your shoulders are in view.'
          : 'Move into view so I can see your pose.',
      speak: null,
    }
  if (live.steadyCue)
    return { ...base, text: live.steadyCue + '.', speak: 'correction', cueKey: live.cueKey }
  return { ...base, text: 'Settle in — ' + lower(pose.setup), speak: null }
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
  },
): SessionSnapshot {
  const pose = poses[s.ids[s.index]]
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
    breath: pose?.breath ?? '',
    modification: pose?.modification ?? '',
    framing: live.framing,
    cue: live.cue,
    score: live.score,
    guardrails: live.guardrails,
    paused: s.paused,
    easier: !!s.easier,
    revision: s.index + '-' + s.side,
  }
}

// Instant, local answers for predictable questions (0 ms, no LLM round trip).
export type LocalAnswer = { kind: 'answer'; text: string } | { kind: 'command'; action: string }
export function localIntent(transcript: string, snap: SessionSnapshot): LocalAnswer | null {
  const t = transcript
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!t) return null
  const words = t.split(' ')
  const bare = t.replace(/^(please |can you |could you |ok |okay |yogai )/, '').replace(/ please$/, '')
  if (['pause', 'resume', 'skip', 'next', 'repeat', 'stop', 'flip'].includes(bare))
    return { kind: 'command', action: bare }
  if (
    /^(hold|stay)( here| this)?( a bit| a little)? longer$/.test(bare) ||
    /^(give me|add) (ten|10|more)( more)? seconds$/.test(bare) ||
    bare === 'more time' ||
    bare === 'hold longer'
  )
    return { kind: 'command', action: 'hold longer' }
  if (
    /^(make (this|it) easier|easier|easier version|make it gentle|gentler)$/.test(bare)
  )
    return { kind: 'command', action: 'easier' }
  if (words.length <= 9 && /(how much longer|how long(er)? (left|more)|how many seconds|time left|seconds left|how much time)/.test(t)) {
    const side = snap.side ? ' on this side' : ''
    return {
      kind: 'answer',
      text:
        snap.remainingSeconds <= 1
          ? 'Almost done' + side + '. Get ready to release.'
          : 'About ' + snap.remainingSeconds + ' seconds left' + side + '. Keep breathing slowly.',
    }
  }
  if (words.length <= 7 && /(what s next|whats next|what is next|next pose|which pose is next|what comes next)/.test(t)) {
    const n = snap.nextSide ? snap.nextSide + ' side of ' + snap.nextPose : snap.nextPose
    return {
      kind: 'answer',
      text:
        snap.nextPose === 'the end of the session'
          ? 'This is the last pose. Then we rest.'
          : 'Next is ' + n + '. ' + capitalize(snap.remainingSeconds + ' seconds left here.'),
    }
  }
  if (words.length <= 9 && /(how should i breathe|how do i breathe|when do i breathe|inhale or exhale|breathing)/.test(t))
    return { kind: 'answer', text: snap.breath }
  return null
}
const capitalize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
export type { Side }
