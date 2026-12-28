import { findFlow, flowById, flows, isCustomRoutine, poses, type FlowId, type PracticeRequest, type Slug } from '../catalog'
import type { MovementMetrics, PoseMetrics } from './sessionMachine'

type Swap = { from: Slug; to: Slug; reason: string }
export type ComfortMode = {
  guardrails: string[]
  shoulders: boolean
  knees: boolean
  back: boolean
  balance: boolean
  swaps: Swap[]
}

// Keep the original tags for conversational context. All movement decisions
// come from this same interpretation of a note, including single-pose starts.
export function comfortMode(input: readonly string[] | ComfortMode): ComfortMode {
  if ('guardrails' in input) return input
  const shoulders = input.includes('shoulder-gentle')
  const balance = input.includes('balance-support')
  const knees = input.includes('knee-gentle')
  const back = input.includes('back-gentle')
  const swaps: Swap[] = []
  // Both replacements are grounded, upright and straight-legged. Star has
  // a verified low-arm version, so the replacements work in combination.
  function replace(from: Slug, to: 'mountain' | 'five-pointed-star', reason: string) {
    const name = (slug: Slug) => poses.find(p => p.slug === slug)!.name
    swaps.push({ from, to, reason: `${name(from)} was replaced with ${name(to)} to ${reason}.` })
  }
  if (shoulders) replace('raised-arms', 'five-pointed-star', 'keep hands at or below shoulder height for shoulder comfort')
  if (balance || knees) replace('tree', 'mountain', !balance ? 'avoid a deep knee bend'
    : knees ? 'keep both feet grounded and avoid balance holds and deep knee bends'
    : 'keep both feet grounded and avoid balance holds')
  if (knees) {
    replace('warrior-ii', 'five-pointed-star', 'avoid a deep knee bend')
    replace('goddess', 'mountain', 'avoid deep knee bends')
    replace('chair', 'five-pointed-star', 'avoid deep knee bends')
    replace('warrior-i', 'mountain', 'avoid a deep knee bend')
  }
  if (back) {
    replace('standing-side-bend', 'mountain', 'stay upright for back comfort')
    replace('triangle', 'five-pointed-star', 'stay upright for back comfort')
  }
  return { guardrails: [...input], shoulders, balance, swaps, knees, back }
}

// Resolve stale pose requests in the same way as a newly planned session.
export function adaptedPose(slug: Slug, mode: ComfortMode): Slug {
  return mode.swaps.find(swap => swap.from === slug)?.to ?? slug
}

export function eligiblePose(slug: Slug, mode: ComfortMode) {
  return adaptedPose(slug, mode) === slug
}

// Automatic plans start with the same eligible poses as any other practice.
// Prefer seated balance work and omit overhead or side stretches that need
// modifications. Explicitly chosen flows can use their checked variations.
export function suggestedPoses(mode: ComfortMode) {
  return poses.map(pose => pose.slug).filter(slug => {
    if (!eligiblePose(slug, mode)) return false
    if (mode.balance && !slug.startsWith('seated-')) return false
    if (mode.back && slug === 'seated-side-stretch') return false
    if (mode.shoulders && ['chair', 'warrior-i', 'standing-side-bend', 'seated-side-stretch'].includes(slug)) return false
    return true
  })
}

// A request lasts only for this side. Keep the same arm placement in the
// illustration, spoken instructions and camera checks.
export function easierArms(slug: Slug) {
  if (slug === 'warrior-i' || slug === 'five-pointed-star') return 'hips'
  if (slug.startsWith('seated-')) return 'low'
}

export function armVariation(slug: Slug, mode: ComfortMode, easier = false) {
  const request = easier && easierArms(slug)
  if (request) return request
  if (mode.shoulders && slug !== 'mountain' && slug !== 'tree' && slug !== 'seated-namaste')
    return slug === 'warrior-i' ? 'hips' : 'low'
}

export function modifiesArms(slug: Slug, mode: ComfortMode, easier = false) {
  return !!armVariation(slug, mode, easier)
}

export function swapLabel({ from, to }: Swap) {
  return [from, to].map(slug => poses.find(p => p.slug === slug)!.name).join(' → ')
}

const desk = flowById('desk')
const [breath, stretch, opener] = desk.ids
const stretchFirst = [stretch, opener, breath]

export function adaptedSeatedIds(mode: ComfortMode) {
  return mode.shoulders || mode.back ? stretchFirst : desk.ids
}

// Home and recap start by ID. Also recognise exact sequences from older
// callers, including the one specific ordering used by the adapted start.
function routineFor(request: FlowId | readonly number[]) {
  if (typeof request === 'string') return flowById(request)
  const matches = (ids: number[]) =>
    ids.length === request.length && ids.every((id, index) => id === request[index])
  return flows.find(flow => matches(flow.ids)) ?? (matches(stretchFirst) ? desk : undefined)
}

// A comfort request made while building a routine stays with that practice.
// A later scan may add protections, including while the camera is starting.
export function practiceGuardrails(request: PracticeRequest, saved: readonly string[]) {
  return isCustomRoutine(request) ? [...new Set([...saved, ...request.guardrails])] : saved
}

export function practicePlan(request: PracticeRequest, guardrails: readonly string[], past: readonly number[] = []) {
  const sequence = isCustomRoutine(request) ? request.poseIndices : request
  const routine = routineFor(sequence)
  const requestedIds = typeof sequence === 'string' ? routine!.ids : sequence
  const remaining = requestedIds.slice(past.length)
  const comfort = comfortMode(practiceGuardrails(request, guardrails))
  const swaps = comfort.swaps.filter(swap => remaining.some(id => poses[id].slug === swap.from))
  const adapted = remaining.map(id => {
    const slug = adaptedPose(poses[id].slug, comfort)
    return slug === poses[id].slug ? id : poses.findIndex(p => p.slug === slug)
  })
  const reasons = swaps.map(swap => swap.reason)
  if (!swaps.some(swap => swap.from === 'raised-arms') &&
      adapted.some(id => modifiesArms(poses[id].slug, comfort))) {
    reasons.push('For shoulder comfort, use the lower-arm variation at or below shoulder height.')
  }
  if (comfort.back && adapted.length) {
    if (adapted.includes(stretch)) reasons.push('Use a smaller side stretch for back comfort.')
    else if (routine?.id === 'desk-reset' || routine?.id === 'balance-basics')
      reasons.push('Stay upright without bending for back comfort.')
  }
  if (adapted.length && adapted.every(id => poses[id].slug.startsWith('seated-'))) {
    if (comfort.balance) reasons.push('Stay seated to avoid single-leg balance holds.')
    if (comfort.knees) reasons.push('Stay seated to avoid deep knee bends.')
  } else if (comfort.balance && adapted.length && !swaps.some(swap => swap.from === 'tree')) {
    reasons.push('Keep both feet grounded to avoid single-leg balance holds.')
  }
  const ids = [...past, ...adapted]
  // Explicit custom holds budget active practice per side. A coincidental
  // match with a guided flow must not add its timings or release pauses.
  const holds = isCustomRoutine(request) ? request.holdSeconds : undefined
  const timing = holds ? undefined : routine
  const holdSeconds = ids.map((id, index) => holds?.[index] ?? timing?.holdSeconds?.[index] ?? poses[id].holdSeconds)
  const releasePauseSeconds = timing?.releasePauseSeconds ?? 0
  // Estimate setup and release for each actual side, including substitutions.
  // These seconds are never credited as measured practice.
  const estimatedSeconds = ids.reduce((total, id, index) => total +
    (poses[id].activeScreenSide ? 2 : 1) *
    (holdSeconds[index] + releasePauseSeconds + (timing?.guidanceSeconds ?? 0)), 0)
  return {
    flowId: isCustomRoutine(request) ? undefined : routine?.id, request, requestedIds, ids, holdSeconds, releasePauseSeconds, estimatedSeconds,
    comfort, swaps, adaptationReason: reasons.join(' '),
  }
}

function sufficientPractice(p: MovementMetrics | undefined, ms: number) {
  return !!p?.samples && p.practiceMs >= ms - 1 && p.points / p.samples >= 75 &&
    p.alignedMs >= p.practiceMs / 2
}

export function recommendedFlow(
  previous: string | undefined, guardrails: readonly string[], metrics?: PoseMetrics, completed = 0,
) {
  const routine = findFlow(previous)
  if (!routine) return desk
  const { comfort, ids, holdSeconds } = practicePlan(routine.id, guardrails)
  const keepSeated = comfort.balance || comfort.knees || comfort.back
  const seated = routine.id === 'desk-reset' || routine.id === 'evening-unwind'
  const balance = routine.id === 'balance-basics'
  if (keepSeated && !seated) return balance ? flowById('desk-reset') : desk

  // Previews, skipped steps and missing observations never unlock progression.
  const retry = seated || balance ? routine : desk
  if (!metrics || completed < ids.length) return retry
  const target = new Map<Slug, number>()
  ids.forEach((id, index) => {
    const { slug } = poses[id]
    target.set(slug, (target.get(slug) ?? 0) + holdSeconds[index] * 1000)
  })
  let repeat = false
  for (const [slug, ms] of target) {
    const p = metrics[slug]
    const bilateral = poses.find(pose => pose.slug === slug)?.activeScreenSide
    if (!p) return retry
    if (bilateral) {
      if (!sufficientPractice(p.sides?.RIGHT, ms) || !sufficientPractice(p.sides?.LEFT, ms)) return retry
    } else if (!sufficientPractice(p, ms)) return retry
    if ((p.correctionsFixed ?? 0) >= 2) repeat = true
  }
  if (repeat) return routine
  if (routine.id === 'desk-reset') return flowById('evening-unwind')
  if (routine.id === 'evening-unwind') return flowById('desk-reset')
  const partial = Object.values(metrics).some(p => p.upperSamples > 0)
  if (balance) return partial || comfort.shoulders ? routine : flowById('balance-strength')
  if (routine.id === 'surya' && !comfort.shoulders && !partial) return flowById('strength-mobility')
  return routine === desk || routine.id === 'surya' ? flowById('surya') : desk
}
