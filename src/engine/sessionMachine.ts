import { createStore } from 'zustand/vanilla'
import { flows, poses, type Slug } from '../catalog'
import { comfortMode, modifiesArms } from './comfort'
import { opposite, type Side } from './mirrorMath'
import { visible, type Point } from './poseEvaluator'
import { freshDrift, MAX_FRAME_GAP_MS, trackDrift } from './reinforcement'
// Legacy default hold (kept for compatibility). Each asana now has its own
// target hold in the catalog (holdSeconds, 15–25 s per side).
export const HOLD = 30000
// "Hold longer" adds this much practice time to the current side.
export const EXTEND_MS = 10000
// Long gaps between frames (tab hidden, camera stall) never count as practice.
const MAX_STEP = 1000
export function practicePlan(ids: readonly number[], guardrails: readonly string[]) {
  const comfort = comfortMode(guardrails)
  const swaps = comfort.swaps.filter(swap => ids.some(id => poses[id].slug === swap.from))
  const adapted = ids.map(id => {
    const swap = swaps.find(change => change.from === poses[id].slug)
    return swap ? poses.findIndex(p => p.slug === swap.to) : id
  })
  const reasons = swaps.map(swap => swap.reason)
  if (!swaps.some(swap => swap.from === 'raised-arms') &&
      adapted.some(id => modifiesArms(poses[id].slug, comfort))) {
    reasons.push('For shoulder comfort, use the lower-arm variation with hands at or below shoulder height.')
  }
  if (comfort.back && adapted.some(id => poses[id].slug === 'seated-side-stretch'))
    reasons.push('Use a smaller side stretch for back comfort.')
  if (adapted.length && adapted.every(id => poses[id].slug.startsWith('seated-'))) {
    if (comfort.balance) reasons.push('Stay seated to avoid single-leg balance holds.')
    if (comfort.knees) reasons.push('Stay seated to avoid deep knee bends.')
  }
  return { ids: adapted, comfort, swaps, adaptationReason: reasons.join(' ') }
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
const unaligned = { entered: null as number | null, locked: false, alignedAt: -Infinity }
export type MovementMetrics = {
  points: number
  samples: number
  upperSamples: number
  practiceMs: number
  alignedMs: number
}
export type PoseMetrics = Partial<Record<Slug, MovementMetrics & {
  sides?: Partial<Record<Side, MovementMetrics>>
  recoveredCue?: string
  correctionsFixed?: number
}>>
export type FormEvent = {
  pose: string
  side: 'left' | 'right' | null
  cue: string
  outcome: 'observed' | 'recovered'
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
    upperHeld: { LEFT: 0, RIGHT: 0 },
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
    upper: { total: 0, points: 0, samples: 0, ...unaligned },
    poseMetrics: {} as PoseMetrics,
    correctionsFixed: 0,
    formDrift: freshDrift(),
    recentForm: [] as FormEvent[],
    lifecycle: arrival(),
    paused: false,
    inTurn: false,
    last: null as number | null,
    ...unaligned,
  }
}
export type SessionState = ReturnType<typeof initial>
type State = SessionState
const zero = () => ({ LEFT: 0, RIGHT: 0 })
function resetTracking(s: State) {
  return { last: null, formDrift: freshDrift(), ...unaligned, upper: { ...s.upper, ...unaligned } }
}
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
    upperHeld: zero(),
    practice: zero(),
    extra: zero(),
    easier: false,
    completed: s.completed + Number(done),
    ...resetTracking(s),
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
    ...resetTracking(s),
  }
}
// Restart the current side from the beginning (voice "repeat").
export function repeat(s: State): State {
  return {
    ...s,
    held: { ...s.held, [s.side]: 0 },
    upperHeld: { ...s.upperHeld, [s.side]: 0 },
    lifecycle: newEntry(s),
    practice: { ...(s.practice ?? zero()), [s.side]: 0 },
    extra: { ...(s.extra ?? zero()), [s.side]: 0 },
    easier: false,
    ...resetTracking(s),
  }
}
// "Hold longer": +10 s of practice on the current side only.
export function extendHold(s: State, ms = EXTEND_MS): State {
  return { ...s, extra: { ...(s.extra ?? zero()), [s.side]: (s.extra?.[s.side] ?? 0) + ms } }
}
export function makeEasier(s: State): State {
  return { ...s, easier: true, formDrift: freshDrift() }
}
// A note started on Home may finish while the camera is opening or a pose
// is under way. Never rewrite a pose already completed or carry its hold over.
export function updatePlan(s: State, guardrails: readonly string[]): State {
  if (guardrails.length === s.comfort.guardrails.length &&
      guardrails.every((tag, i) => tag === s.comfort.guardrails[i])) return s
  const plan = practicePlan(s.requestedIds.slice(s.index), guardrails)
  const ids = [...s.ids.slice(0, s.index), ...plan.ids]
  const pose = poses[s.ids[s.index]]
  let current = s
  if (pose && s.lifecycle.phase !== 'done') {
    if (ids[s.index] !== s.ids[s.index]) {
      current = { ...repeat(s), side: 'RIGHT', held: zero(), upperHeld: zero(), practice: zero(), extra: zero() }
    } else if (modifiesArms(pose.slug, s.comfort) !== modifiesArms(pose.slug, plan.comfort)) {
      // Restart the demonstration and introduce the new arm placement.
      current = repeat(s)
    }
  }
  return { ...current, ...plan, ids }
}
export function switchedAutomatically(before: State, after: State) {
  return before.index === after.index && before.side !== after.side &&
    after.practice[before.side] >= targetMs(after, before.side)
}

export function sessionFlow(s: SessionState) {
  const requested = s.requestedIds
  // The adapted seated start changes the order, keeping the same exercises.
  const desk = flows[0]
  if (requested.length === desk.ids.length && desk.ids.every(id => requested.includes(id)))
    return desk.name
  const flow = flows.find(({ ids }) =>
    ids.length === requested.length && ids.every((id, index) => id === requested[index]))
  return flow?.name ?? (s.ids.length === 1 ? poses[s.ids[0]].name : 'Custom practice')
}

export function observedAlignment(s: State) {
  const samples = s.samples + s.upper.samples
  const scope = s.samples ? (s.upper.samples ? 'mixed' : 'full') : s.upper.samples ? 'upper' : null
  return {
    scope,
    alignment: samples ? Math.round((s.points + s.upper.points) / samples) : null,
  } as const
}

// Keep only changes in sustained form, across holds. A disappearing cue
// isn't evidence of improvement. Only Reinforcement can confirm a recovery.
function rememberForm(s: State, cue: string, outcome: FormEvent['outcome']): FormEvent[] {
  const pose = poses[s.ids[s.index]]
  if (!pose) return s.recentForm
  const side = pose.activeScreenSide ? s.side === 'RIGHT' ? 'right' : 'left' : null
  const last = s.recentForm.at(-1)
  if (outcome === 'observed' && last?.outcome === outcome && last.cue === cue &&
      last.pose === pose.name && last.side === side) return s.recentForm
  return [...s.recentForm.slice(-3), { pose: pose.name, side, cue, outcome }]
}

export function recordRecovery(s: State, cue?: string): State {
  const slug = poses[s.ids[s.index]]?.slug
  const metric = s.poseMetrics[slug]
  if (s.simulated) return s
  return {
    ...s,
    correctionsFixed: s.correctionsFixed + 1,
    recentForm: cue ? rememberForm(s, cue, 'recovered') : s.recentForm,
    poseMetrics: metric
      ? { ...s.poseMetrics, [slug]: {
          ...metric, correctionsFixed: (metric.correctionsFixed ?? 0) + 1,
          recoveredCue: cue ?? metric.recoveredCue,
        } }
      : s.poseMetrics,
  }
}

export function tick(s: State, now: number, score: number | null, partial = false, cue: string | null = null): State {
  if (s.simulated || !canPractice(s)) return s
  // Drop the baseline as well, so returning to frame cannot credit the gap.
  if (score === null) return { ...s, ...resetTracking(s) }
  // Even when the camera sees the legs, seated poses only check the upper body.
  const { slug, activeScreenSide } = poses[s.ids[s.index]]
  const upperOnly = partial || slug.startsWith('seated-')
  const previous = upperOnly ? s.upper : s
  const aligned = score === 100
  const dt = s.last === null ? 0 : Math.max(0, now - s.last)
  const previousDrift = s.last !== null && now >= s.last && dt <= MAX_FRAME_GAP_MS ? s.formDrift : freshDrift()
  const formDrift = trackDrift(previousDrift, cue, now)
  // Pause credit during a wobble. After the grace window require a fresh stable entry.
  const continuous = s.last !== null && dt <= MAX_STEP
  const retained =
    continuous &&
    previous.locked &&
    ((s.last === previous.alignedAt && aligned) || now - previous.alignedAt <= 800)
  const entered = aligned ? (continuous ? (previous.entered ?? now) : now) : null
  const locked = retained || (entered !== null && now - entered >= 600)
  const credit =
    aligned && retained && s.last === previous.alignedAt
      ? Math.min(remainingMs(s), dt)
      : 0
  const measured = {
    entered, locked, alignedAt: aligned ? now : previous.alignedAt,
    points: previous.points + score,
    samples: previous.samples + 1,
    total: previous.total + credit,
  }
  // A framing change requires fresh stable entry. Upper-body holds never
  // unlock the whole-pose milestone or add to the per-side full hold.
  const next = progress(s, now, continuous ? dt : 0)
  const pose = s.poseMetrics[slug]
  const accumulate = (p?: MovementMetrics): MovementMetrics => ({
    samples: (p?.samples ?? 0) + 1,
    points: (p?.points ?? 0) + score,
    upperSamples: (p?.upperSamples ?? 0) + Number(upperOnly),
    practiceMs: (p?.practiceMs ?? 0) + (next.elapsed - s.elapsed),
    alignedMs: (p?.alignedMs ?? 0) + credit,
  })
  // Highlights use totals across repeats. For bilateral poses, progression
  // also needs evidence from each side independently.
  const metric = { ...pose, ...accumulate(pose) }
  if (activeScreenSide)
    metric.sides = { ...pose?.sides, [s.side]: accumulate(pose?.sides?.[s.side]) }
  return {
    ...next,
    formDrift,
    recentForm: formDrift.steady && !previousDrift.steady
      ? rememberForm(s, formDrift.steady, 'observed') : s.recentForm,
    ...(upperOnly ? unaligned : measured),
    upper: upperOnly ? measured : { ...s.upper, ...unaligned },
    held: upperOnly ? s.held : { ...s.held, [s.side]: s.held[s.side] + credit },
    upperHeld: upperOnly ? { ...s.upperHeld, [s.side]: s.upperHeld[s.side] + credit } : s.upperHeld,
    poseMetrics: { ...s.poseMetrics, [slug]: metric },
  }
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
