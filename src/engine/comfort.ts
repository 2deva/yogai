import { flows, poses, type Slug } from '../catalog'
import type { PoseMetrics } from './sessionMachine'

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

export function modifiesArms(slug: Slug, mode: ComfortMode) {
  return mode.shoulders && slug !== 'mountain' && slug !== 'tree' && slug !== 'seated-namaste'
}

export function swapLabel({ from, to }: Swap) {
  return [from, to].map(slug => poses.find(p => p.slug === slug)!.name).join(' → ')
}

export function recommendedFlow(
  previous: string | undefined, guardrails: readonly string[], metrics?: PoseMetrics,
) {
  const mode = comfortMode(guardrails)
  const [desk, beginner] = flows
  if (mode.balance || mode.knees || mode.back) return desk
  if (metrics) {
    // A strong average can hide an exercise the student couldn't hold.
    // Ignore fleeting observations and progress only after stable holds.
    const measured = Object.values(metrics).filter(p => p.practiceMs >= 5000 && p.samples > 0)
    if (!measured.length || measured.some(p => p.points / p.samples < 75 || p.alignedMs < p.practiceMs / 3))
      return desk
    if (previous !== desk.name && measured.some(p => p.upperSamples === p.samples)) return beginner
    if (previous !== beginner.name || mode.shoulders) return beginner
  }
  // Older recaps and previews have no pose-by-pose measurements.
  if (previous === desk.name) return beginner
  if (previous === beginner.name && !mode.shoulders)
    return flows.find(flow => flow.name === 'Strength & Mobility')!
  return desk
}
