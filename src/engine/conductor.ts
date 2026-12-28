import {
  advance, canPractice, creditPose, extendHold, flip, hasNextSide, makeEasier, previous, remainingMs,
  repeat, targetMs, tickPreview, type Lifecycle, type SessionState,
} from './sessionMachine'
import { isLimitCue, type Beat } from './coaching'

export type LifecyclePhase = Lifecycle['phase']
export const SETTLE_MS = 2000
export const LOAD_LIMIT_MS = 4500
export const AUDIO_END_GRACE_MS = 1500
export const SILENCE_MS = 500
export const TRANSITION_MS = 650
export type BoundaryLine = 'intro' | 'release' | 'switch_sides' | 'session_complete'

function enter(s: SessionState, phase: LifecyclePhase, now: number): SessionState {
  return {
    ...s, last: null,
    lifecycle: { ...s.lifecycle, phase, since: now, playingUntil: null },
  }
}

// A dialogue is a synchronous clock lock from mic onset through reply end.
// Pause and dialogue can overlap. Only the last unlock resumes the clock.
export function blockClock(s: SessionState, key: 'paused' | 'inTurn', value: boolean, now: number): SessionState {
  if (s[key] === value) return s
  const next = { ...s, [key]: value, last: null, locked: false, entered: null, alignedAt: -Infinity }
  const l = s.lifecycle
  if (next.paused || next.inTurn) {
    return { ...next, lifecycle: { ...l, frozenAt: l.frozenAt ?? now } }
  }
  const frozen = now - (l.frozenAt ?? now)
  return {
    ...next,
    lifecycle: {
      ...l, frozenAt: null,
      since: l.since === null ? null : l.since + frozen,
      // An interrupted line that already sounded must not be announced twice.
      playingUntil: l.playingUntil === null ? null : now,
    },
  }
}

const lastHold = (s: SessionState) => !hasNextSide(s) && s.index + 1 === s.ids.length
function delay(s: SessionState) {
  const { phase } = s.lifecycle
  // Leave extra room to rest after release, outside the measured hold.
  if (phase === 'transition') return TRANSITION_MS + s.releasePauseSeconds * 1000
  return phase === 'completing' ? SILENCE_MS : 0
}

// The final release and the session sign-off have separate end signals.
// The last three seconds of practice never schedule a spoken release.
export function boundaryLine(s: SessionState, now: number): BoundaryLine | null {
  const { phase, since, playingUntil } = s.lifecycle
  if (s.inTurn || s.paused || playingUntil !== null || since === null) return null
  const ready = since + delay(s)
  // A slow decode can resolve between the deadline and the next clock pulse.
  if (now < ready || now >= ready + LOAD_LIMIT_MS) return null
  if (phase === 'intro') return 'intro'
  if (phase === 'completing') return hasNextSide(s) ? 'switch_sides' : 'release'
  if (phase === 'transition' && lastHold(s)) return 'session_complete'
  return null
}

export function lineStarted(s: SessionState, now: number, durationSec: number): SessionState {
  // Slow synthesis must not truncate a healthy line once playback has begun.
  // Recover if a suspended/broken audio device never delivers onended.
  const duration = Number.isFinite(durationSec) ? durationSec * 1000 : LOAD_LIMIT_MS
  return { ...s, lifecycle: { ...s.lifecycle, playingUntil: now + duration + AUDIO_END_GRACE_MS } }
}

export function lineEnded(s: SessionState, now: number): SessionState {
  if (s.paused || s.inTurn) return s
  switch (s.lifecycle.phase) {
    case 'intro': return enter(s, 'active', now)
    case 'completing': return enter(s, 'transition', now)
    case 'transition': return lastHold(s) ? advance(s, true) : s
    default: return s
  }
}

// Called only while the stage is mounted and ready. Live practice is credited
// exclusively by camera observations. The preview shares the same barriers.
export function pulse(s: SessionState, now: number): SessionState {
  const { phase, since, playingUntil } = s.lifecycle
  if (s.paused || s.inTurn || phase === 'done') return s
  if (phase === 'active') return tickPreview(s, now)
  if (since === null) return enter(s, phase, now)
  if (phase === 'settling') return now < since + SETTLE_MS ? s : enter(s, 'intro', now)
  if (phase === 'transition' && !lastHold(s)) {
    if (now < since + delay(s)) return s
    return enter(hasNextSide(s) ? flip(s) : advance(s, true), 'intro', now)
  }
  const deadline = playingUntil ?? (since + delay(s) + LOAD_LIMIT_MS)
  return now >= deadline ? lineEnded(s, now) : s
}

export function control(s: SessionState, action: string, now: number): SessionState {
  if (s.lifecycle.phase === 'done') return s
  // Leaving during the release must retain credit for a fully finished pose.
  const earned = remainingMs(s) === 0 && !hasNextSide(s)
  switch (action) {
    case 'pause': case 'resume': return blockClock(s, 'paused', action === 'pause', now)
    case 'stop': return enter(earned ? creditPose(s) : s, 'done', now)
    case 'skip': case 'next': return advance(s, earned)
    case 'previous': return s.index === 0 ? s : previous(earned ? creditPose(s) : s)
    case 'flip': return flip(s)
    case 'repeat': return repeat(s)
    case 'hold longer': return remainingMs(s) > 0 ? extendHold(s) : s
    case 'easier': return makeEasier(s)
    default: return s
  }
}

export function fitsHold(s: SessionState, durationSec = 3.5) {
  const duration = Number.isFinite(durationSec) ? durationSec * 1000 : 3500
  return canPractice(s) && remainingMs(s) >= Math.max(4000, duration + SILENCE_MS)
}

// A warning may use the last seconds of a hold if the entire decoded
// instruction still fits. Keep the usual quiet margin for routine cues.
export function fitsWarning(s: SessionState, durationSec = 1) {
  return canPractice(s) && Number.isFinite(durationSec) && durationSec > 0 && remainingMs(s) >= durationSec * 1000
}

export function activeLine(s: SessionState, beat: Beat, sinceLastCue: number) {
  if (beat.speak === 'correction' && isLimitCue(beat.cueKey))
    return fitsWarning(s) ? beat.cueKey : null
  if (!fitsHold(s)) return null
  if (beat.speak === 'correction' && beat.cueKey)
    return sinceLastCue >= 6000 ? beat.cueKey : null
  if (beat.speak === 'modification') return 'modification'
  if (beat.speak !== 'breath' || sinceLastCue < 4000) return null
  const offset = s.practice[s.side] - targetMs(s) / 2
  return offset >= 0 && offset <= 2000 ? 'breath' : null
}
