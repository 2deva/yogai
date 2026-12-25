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
export function initial(ids: number[], simulated = false) {
  return {
    ids,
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
    total: 0,
    points: 0,
    samples: 0,
    paused: false,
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
export function advance(s: State, done = false): State {
  return {
    ...s,
    index: s.index + 1,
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
export function flip(s: State): State {
  if (
    !poses[s.ids[s.index]]?.activeScreenSide ||
    (s.practice?.[opposite(s.side)] ?? 0) >= targetMs(s, opposite(s.side))
  )
    return s
  return {
    ...s,
    side: opposite(s.side),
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
export function tick(s: State, now: number, score: number | null): State {
  if (s.paused || s.index >= s.ids.length) return s
  const aligned = score === 100
  const dt = s.last === null ? 0 : Math.max(0, now - s.last)
  // Pause credit during a wobble. After the grace window require a fresh stable entry.
  const continuous = s.last !== null && dt <= 1000
  const retained =
    continuous &&
    s.locked &&
    score !== null &&
    ((s.last === s.alignedAt && aligned) || now - s.alignedAt <= 800)
  const entered = aligned ? (continuous ? (s.entered ?? now) : now) : null
  const locked =
    retained || (entered !== null && (s.simulated || now - entered >= 600))
  const target = targetMs(s)
  const credit =
    aligned && retained && s.last === s.alignedAt
      ? Math.min(target - s.held[s.side], dt)
      : 0
  // Practice time flows while the pose is on screen, aligned or not, so a
  // beginner who never reaches perfect alignment still moves through the flow.
  const practice = s.practice ?? zero()
  const step = Math.min(dt, MAX_STEP)
  const next = {
    ...s,
    practice: {
      ...practice,
      [s.side]: Math.min(target, practice[s.side] + step),
    },
    extra: s.extra ?? zero(),
    easier: s.easier ?? false,
    last: now,
    entered,
    locked,
    alignedAt: aligned ? now : score === null ? -Infinity : s.alignedAt,
    points: s.points + (score ?? 0),
    samples: s.samples + Number(score !== null),
    total: s.total + Math.max(0, credit),
    held: { ...s.held, [s.side]: s.held[s.side] + Math.max(0, credit) },
  }
  if (next.practice[s.side] < target) return next
  if (
    poses[s.ids[s.index]].activeScreenSide &&
    next.practice[opposite(s.side)] < targetMs(next, opposite(s.side))
  )
    return flip(next)
  return advance(next, true)
}
export const session = createStore<State>(() => initial([0]))
export function gestureDetector() {
  let start: number | undefined,
    fired = false
  return (p: Point[], now: number) => {
    const dist = (i: number, j: number) =>
      Math.hypot(p[i].x - p[j].x, p[i].y - p[j].y)
    const near = [0, 1].some(
      (i) =>
        [15 + i, 12 - i, 24 - i].every((j) => visible(p[j])) &&
        dist(15 + i, 12 - i) < 0.28 * dist(12 - i, 24 - i),
    )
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
