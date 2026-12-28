import type { Slug } from '../catalog'
import { armVariation, eligiblePose, type ComfortMode } from './comfort'
import type { Side } from './mirrorMath'

const keys: Record<string, string> = {
  'Bend your front knee a little more': 'adjust_knee',
  'Straighten your front knee slightly': 'ease_front_knee',
  'Bend your left knee a little more': 'bend_left_knee',
  'Bend your right knee a little more': 'bend_right_knee',
  'Straighten your left knee slightly': 'ease_left_knee',
  'Straighten your right knee slightly': 'ease_right_knee',
  'Straighten your back leg': 'straighten_leg',
  'Straighten your leg': 'straighten_one_leg',
  'Keep your arms at or below shoulder height': 'limit_shoulders',
  'Open your arms gently to the sides': 'open_arms',
  'Rest your hands on your hips': 'hands_on_hips',
  'Relax your arms': 'relax_arms',
  'Reach out at shoulder height': 'shoulder_height',
  'Reach higher': 'reach_higher',
  'Straighten your elbows': 'straighten_elbows',
  'Lift your wrists': 'lift_wrists',
  'Step your feet wider': 'widen_stance',
  'Adjust your torso angle': 'adjust_torso',
  'Lean forward slightly from your hips': 'chair_hinge',
  'Lift your chest a little': 'chair_lift_chest',
  'Lean toward your left': 'lean_left',
  'Lean toward your right': 'lean_right',
  'Ease out of the side bend slightly': 'ease_side_bend',
  'Lift your left foot': 'lift_left_foot',
  'Lift your right foot': 'lift_right_foot',
  'Keep both feet on the ground': 'keep_feet_down',
  'Reach one hand down and the other up': 'triangle_arms',
  'Sit tall': 'sit_tall',
  'Relax and level your shoulders': 'level_shoulders',
  'Bring your palms together at your chest': 'palms_together',
  'Show both hands at chest level': 'show_hands',
  'Relax your lower shoulder': 'relax_lower_shoulder',
  'Bring your elbows level with your shoulders': 'elbows_level',
  'Bend your elbows to a right angle': 'bend_elbows',
  'Open your chest gently': 'open_chest',
}
// Visible movement limits still matter when other joints are out of view.
export function isLimitCue(key?: string | null) {
  return key === 'limit_shoulders' || key === 'keep_feet_down' || key === 'chair_lift_chest' || !!key?.startsWith('ease_')
}

export function isFormCue(value: unknown): value is string {
  return typeof value === 'string' && Object.hasOwn(keys, value)
}

export function cueKeyFor(primaryCueKey: string | null, score: number | null) {
  const key = primaryCueKey === null ? 'aligned' : isFormCue(primaryCueKey) ? keys[primaryCueKey] : ''
  if (score === null && key !== 'show_hands' && !isLimitCue(key)) return 'step_into_view'
  return key
}

// Corrections can outlive the camera frame that produced them. Recheck the
// pose, protected variation and active side before reusing a cue in speech.
export function applicableCue(
  key: string, slug: Slug, side: Side | undefined, mode: ComfortMode, easier = false,
) {
  if (!eligiblePose(slug, mode)) return false
  const variation = armVariation(slug, mode, easier)
  const lowArms = !!variation || mode.shoulders
  const lean = slug === 'standing-side-bend' || slug === 'seated-side-stretch' || slug === 'triangle'
  const warrior = slug === 'warrior-i' || slug === 'warrior-ii'
  const squat = slug === 'chair' || slug === 'goddess'
  const treeSide = slug === 'tree' && !!side && key.includes(`_${side.toLowerCase()}_`)
  switch (key) {
    case 'ease_front_knee': case 'straighten_leg': return warrior
    case 'adjust_knee': return warrior && !mode.knees && !easier
    case 'bend_right_knee': case 'bend_left_knee': return (squat || treeSide) && !mode.knees && !easier
    case 'ease_right_knee': case 'ease_left_knee':
      return squat || treeSide || (mode.knees && !slug.startsWith('seated-'))
    case 'straighten_one_leg': return ['tree', 'mountain', 'five-pointed-star', 'triangle'].includes(slug)
    case 'lift_left_foot': case 'lift_right_foot': return treeSide && !easier
    case 'keep_feet_down': return mode.balance && !slug.startsWith('seated-')
    case 'widen_stance': return slug === 'five-pointed-star' || slug === 'goddess'
    case 'chair_hinge': return slug === 'chair' && !mode.back && !easier
    case 'chair_lift_chest': return slug === 'chair'
    case 'lean_left': case 'lean_right': return lean && (!side || key === `lean_${side.toLowerCase()}`)
    case 'ease_side_bend': return lean
    case 'adjust_torso': return slug === 'mountain' || slug === 'warrior-ii' || slug === 'goddess'
    case 'limit_shoulders': return true
    case 'hands_on_hips': return variation === 'hips'
    case 'open_arms': return slug === 'five-pointed-star' && variation === 'low'
    case 'relax_arms': return slug === 'mountain' || (slug === 'seated-cactus' && lowArms)
    case 'shoulder_height': return !lowArms &&
      (slug === 'warrior-ii' || slug === 'five-pointed-star' || (slug === 'raised-arms' && easier))
    case 'reach_higher': return !lowArms && (slug === 'chair' || slug === 'warrior-i' ||
      (!easier && (slug === 'raised-arms' || (lean && slug !== 'triangle' && !!side))))
    case 'straighten_elbows': return slug === 'raised-arms' && !easier
    case 'lift_wrists': return !lowArms && ((slug === 'raised-arms' && !easier) || slug === 'seated-cactus')
    case 'triangle_arms': return slug === 'triangle' && !lowArms
    case 'sit_tall': return slug.startsWith('seated-')
    case 'level_shoulders': return slug === 'seated-namaste' || slug === 'seated-cactus'
    case 'palms_together': case 'show_hands': return slug === 'seated-namaste' && !easier
    case 'relax_lower_shoulder': return slug === 'seated-side-stretch'
    case 'elbows_level': case 'bend_elbows': return slug === 'seated-cactus' && !lowArms
    case 'open_chest': return slug === 'seated-cactus'
    default: return false
  }
}

// Only the arm opposite the lean should rise in a side stretch.
export function directionalCue(key: string | null, slug: Slug | undefined, side: Side) {
  if (key === 'reach_higher' && (slug === 'seated-side-stretch' || slug === 'standing-side-bend'))
    return side === 'RIGHT' ? 'lift_left_arm' : 'lift_right_arm'
  return key
}
