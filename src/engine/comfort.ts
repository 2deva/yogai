import { flows, poses, type Slug } from '../catalog'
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
  const swaps: Swap[] = []
  if (shoulders) swaps.push({
    from: 'raised-arms', to: 'five-pointed-star',
    reason: 'Raised Arms was replaced with Five-Pointed Star to keep hands at or below shoulder height for shoulder comfort.',
  })
  if (balance) swaps.push({
    from: 'tree', to: 'mountain',
    reason: 'Tree was replaced with Mountain to keep both feet grounded and avoid balance holds.',
  })
  return {
    guardrails: [...input], shoulders, balance, swaps,
    knees: input.includes('knee-gentle'), back: input.includes('back-gentle'),
  }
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

export function adaptedSeatedIds(mode: ComfortMode) {
  const [breath, stretch, opener] = flows[0].ids
  return mode.shoulders || mode.back ? [stretch, opener, breath] : flows[0].ids
}

function sufficientPractice(p: MovementMetrics | undefined, ms: number) {
  return !!p?.samples && p.practiceMs >= ms - 1 && p.points / p.samples >= 75 &&
    p.alignedMs >= p.practiceMs / 2
}

export function recommendedFlow(
  previous: string | undefined, guardrails: readonly string[], metrics?: PoseMetrics, completed = 0,
) {
  const mode = comfortMode(guardrails)
  const [desk, beginner] = flows
  if (mode.balance || mode.knees || mode.back) return desk
  const routine = [desk, beginner].find(flow => flow.name === previous)
  // Legacy recaps and previews have no verified coverage. Skipping a pose
  // or repeating a favourite cannot unlock the next routine.
  if (!routine || !metrics || completed < routine.ids.length) return desk
  const target = new Map<Slug, number>()
  for (const id of routine.ids) {
    const pose = poses[id]
    const slug = mode.swaps.find(swap => swap.from === pose.slug)?.to ?? pose.slug
    target.set(slug, (target.get(slug) ?? 0) + pose.holdSeconds * 1000)
  }
  let repeat = false
  for (const [slug, ms] of target) {
    const p = metrics[slug]
    const bilateral = poses.find(pose => pose.slug === slug)?.activeScreenSide
    if (!p) return desk
    if (bilateral) {
      if (!sufficientPractice(p.sides?.RIGHT, ms) || !sufficientPractice(p.sides?.LEFT, ms)) return desk
    } else if (!sufficientPractice(p, ms)) return desk
    if ((p.correctionsFixed ?? 0) >= 2) repeat = true
  }
  if (repeat) return routine
  if (routine === desk || mode.shoulders || Object.values(metrics).some(p => p.upperSamples > 0))
    return beginner
  return flows.find(flow => flow.name === 'Strength & Mobility')!
}
