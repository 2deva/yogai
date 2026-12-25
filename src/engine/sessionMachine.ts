import { createStore } from 'zustand/vanilla'
import { poses } from '../catalog'
import { opposite, type Side } from './mirrorMath'
import { visible, type Point } from './poseEvaluator'
// Legacy default hold (kept for compatibility). Each asana now has its own
// target hold in the catalog (holdSeconds, 15–25 s per side).
export const HOLD = 30000
// "Hold longer" adds this much practice time to the current side.
export const EXTEND_MS = 10000
// Long gaps between frames (tab hidden, camera stall) never count as practice.
const MAX_STEP = 1000
export function practicePlan(ids: readonly number[], guardrails: readonly string[]) {
  const replace = guardrails.includes('shoulder-gentle') &&
    ids.some((id) => poses[id].slug === 'raised-arms')
  const star = poses.findIndex((pose) => pose.slug === 'five-pointed-star')
  return {
    ids: ids.map((id) => replace && poses[id].slug === 'raised-arms' ? star : id),
    adaptationReason: replace
      ? 'Raised Arms was replaced with Five-Pointed Star to keep hands at or below shoulder height for shoulder comfort, based on your note.'
      : '',
  }
}
export type Lifecycle = {
  phase: 'settling' | 'intro' | 'active' | 'completing' | 'transition' | 'done'
  entry: number
  since: number | null
  playingUntil: number | null
  frozenAt: number | null
}

// The first clock sample comes from the mounted stage, never from calibration.
function arrival(): Lifecycle {
  return { phase: 'settling', entry: 0, since: null, playingUntil: null, frozenAt: null }
}
export function initial(ids: readonly number[], simulated = false, guardrails: readonly string[] = []) {
  return {
    ...practicePlan(ids, guardrails),
    requestedIds: ids,
    simulated,
    index: 0,
    side: 'RIGHT' as Side,
    // Aligned time credited per side (quality metric).
    held: { LEFT: 0, RIGHT: 0 },
    // Active practice time per side (drives phases, countdown and advancing).
    practice: { LEFT: 0, RIGHT: 0 },
    // Extra time granted by "hold longer", per side.
    extra: { LEFT: 0, RIGHT: 0 },
    // "Easier" asked for the gentle modification on this pose/side.
    easier: false,
    completed: 0,
    elapsed: 0,
    total: 0,
    points: 0,
    samples: 0,
    lifecycle: arrival(),
    paused: false,
    inTurn: false,
    last: null as number | null,
    alignedAt: -Infinity,
    entered: null as number | null,
    locked: false,
  }
}
export type SessionState = ReturnType<typeof initial>
type State = SessionState
const zero = () => ({ LEFT: 0, RIGHT: 0 })
// Target practice time for the current pose on a given side.
export function targetMs(s: State, side: Side = s.side): number {
  const pose = poses[s.ids[s.index]]
  return (pose?.holdSeconds ?? HOLD / 1000) * 1000 + (s.extra?.[side] ?? 0)
}
export function remainingMs(s: State): number {
  return Math.max(0, targetMs(s) - (s.practice?.[s.side] ?? 0))
}
export function canPractice(s: State) {
  return s.lifecycle.phase === 'active' && !s.paused && !s.inTurn && s.index < s.ids.length
}
function newEntry(s: State): Lifecycle {
  const { lifecycle: l } = s
  // A manual change during arrival must not cut the initial silence short.
  return l.phase === 'settling'
    ? { ...l, entry: l.entry + 1 }
    : { ...arrival(), phase: 'intro', entry: l.entry + 1 }
}
export function advance(s: State, done = false): State {
  return {
    ...s,
    index: s.index + 1,
    lifecycle: s.index + 1 === s.ids.length ? { ...arrival(), phase: 'done' } : newEntry(s),
    side: 'RIGHT',
    held: zero(),
    practice: zero(),
    extra: zero(),
    easier: false,
    completed: s.completed + Number(done),
    last: null,
    alignedAt: -Infinity,
    entered: null as number | null,
    locked: false,
  }
}
export function hasNextSide(s: State) {
  return !!poses[s.ids[s.index]]?.activeScreenSide &&
    s.practice[opposite(s.side)] < targetMs(s, opposite(s.side))
}
export function flip(s: State): State {
  if (!hasNextSide(s)) return s
  return {
    ...s,
    side: opposite(s.side),
    lifecycle: newEntry(s),
    easier: false,
    last: null,
    alignedAt: -Infinity,
    entered: null as number | null,
    locked: false,
  }
}
// Restart the current side from the beginning (voice "repeat").
export function repeat(s: State): State {
  return {
    ...s,
    held: { ...s.held, [s.side]: 0 },
    lifecycle: newEntry(s),
    practice: { ...(s.practice ?? zero()), [s.side]: 0 },
    extra: { ...(s.extra ?? zero()), [s.side]: 0 },
    easier: false,
    last: null,
    alignedAt: -Infinity,
    entered: null,
    locked: false,
  }
}
// "Hold longer": +10 s of practice on the current side only.
export function extendHold(s: State, ms = EXTEND_MS): State {
  return { ...s, extra: { ...(s.extra ?? zero()), [s.side]: (s.extra?.[s.side] ?? 0) + ms } }
}
export function makeEasier(s: State): State {
  return { ...s, easier: true }
}
// A note started on Home may finish while the camera is opening or a pose
// is under way. Never rewrite a pose already completed or carry its hold over.
export function updatePlan(s: State, guardrails: readonly string[]): State {
  const plan = practicePlan(s.requestedIds.slice(s.index), guardrails)
  const ids = [...s.ids.slice(0, s.index), ...plan.ids]
  if (ids.every((id, i) => s.ids[i] === id)) return s
  return {
    ...(ids[s.index] === s.ids[s.index] ? s : repeat(s)),
    ids,
    adaptationReason: plan.adaptationReason,
  }
}
export function switchedAutomatically(before: State, after: State) {
  return before.index === after.index && before.side !== after.side &&
    after.practice[before.side] >= targetMs(after, before.side)
}

export function tick(s: State, now: number, score: number | null, partial = false): State {
  if (s.simulated || !canPractice(s)) return s
  // Drop the baseline as well, so returning to frame cannot credit the gap.
  if (score === null)
    return { ...s, last: null, alignedAt: -Infinity, entered: null, locked: false }
  const aligned = !partial && score === 100
  const dt = s.last === null ? 0 : Math.max(0, now - s.last)
  // Pause credit during a wobble. After the grace window require a fresh stable entry.
  const continuous = s.last !== null && dt <= MAX_STEP
  const retained =
    continuous &&
    s.locked &&
    !partial &&
    ((s.last === s.alignedAt && aligned) || now - s.alignedAt <= 800)
  const entered = aligned ? (continuous ? (s.entered ?? now) : now) : null
  const locked = retained || (entered !== null && now - entered >= 600)
  const target = targetMs(s)
  const credit =
    aligned && retained && s.last === s.alignedAt
      ? Math.min(target - s.practice[s.side], dt)
      : 0
  return progress({
    ...s,
    entered,
    locked,
    alignedAt: aligned ? now : partial ? -Infinity : s.alignedAt,
    // Partial observations help practice, but never enter whole-pose statistics.
    points: s.points + (partial ? 0 : score),
    samples: s.samples + Number(!partial),
    total: s.total + Math.max(0, credit),
    held: { ...s.held, [s.side]: s.held[s.side] + Math.max(0, credit) },
  }, now, continuous ? dt : 0)
}

// The preview runs on its own clock and never submits an alignment sample.
export function tickPreview(s: State, now: number): State {
  if (!s.simulated || !canPractice(s)) return s
  return progress(s, now, s.last === null ? 0 : Math.max(0, now - s.last))
}

function progress(s: State, now: number, dt: number): State {
  const target = targetMs(s)
  const step = Math.min(dt, MAX_STEP, remainingMs(s))
  const next = {
    ...s,
    elapsed: s.elapsed + step,
    practice: {
      ...s.practice,
      [s.side]: s.practice[s.side] + step,
    },
    last: now,
  }
  if (next.practice[s.side] < target) return next
  // Reaching zero is a barrier. Neither a camera frame nor the preview
  // clock can choose the following side or pose.
  return {
    ...next, last: null,
    lifecycle: { ...s.lifecycle, phase: 'completing', since: now, playingUntil: null },
  }
}
export const session = createStore<State>(() => initial([0]))
export function gestureDetector() {
  let start: number | undefined,
    fired = false
  return (p: Point[], now: number, seated = false) => {
    const dist = (i: number, j: number) =>
      Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y)
    const near = [0, 1].some(i => {
      const wrist = 15 + i, shoulder = 12 - i, hip = 24 - i
      if (!visible(p[wrist]) || !visible(p[shoulder])) return false
      if (seated) {
        // A desk can hide both hips. Scale a deliberate cross-body touch
        // to the visible shoulders and exclude joined hands in Namaste.
        if (!visible(p[11 + i])) return false
        const span = dist(11, 12)
        if (visible(p[16 - i]) && dist(15, 16) <= 0.45 * span) return false
        return dist(wrist, shoulder) < 0.3 * span
      }
      return visible(p[hip]) && dist(wrist, shoulder) < 0.28 * dist(shoulder, hip)
    })
    if (!near) {
      start = undefined
      fired = false
      return false
    }
    start ??= now
    if (!fired && now - start >= 700) {
      fired = true
      return true
    }
    return false
  }
}
