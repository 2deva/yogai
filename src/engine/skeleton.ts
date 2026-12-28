import type { Side } from './mirrorMath'
import type { PoseCheck } from './poseEvaluator'

const shoulders = [11, 12] as const
const torso = [shoulders, [11, 23], [12, 24], [23, 24]] as const
const arms = [[[11, 13], [13, 15]], [[12, 14], [14, 16]]] as const
const legs = [[[23, 25], [25, 27]], [[24, 26], [26, 28]]] as const
export const skeletonEdges = [...torso, ...arms.flat(), ...legs.flat()]
type Edge = typeof skeletonEdges[number]

// Several checks use the hips or both shoulders as measurement references.
// Use the elbow/wrist or knee/ankle to identify the affected limb instead.
export function failingEdges(checks: readonly PoseCheck[], side: Side) {
  const off = new Set<Edge>()
  const active = side === 'RIGHT' ? 1 : 0
  for (const { kind, ids, ok, failedWrists } of checks) {
    if (ok !== false) continue
    switch (kind) {
      case 'levelShoulders':
        off.add(shoulders)
        break
      case 'upright':
      case 'lean':
      case 'hinge':
        torso.forEach(edge => off.add(edge))
        break
      case 'foot':
        // Tree compares both ankles, but only the active foot should lift.
        legs[active].forEach(edge => off.add(edge))
        break
      case 'knee':
      case 'grounded':
      case 'stance':
        for (const [thigh, shin] of legs) {
          if (ids.includes(thigh[1]) || ids.includes(shin[1])) {
            off.add(thigh)
            off.add(shin)
          }
        }
        break
      case 'lowerShoulder':
        off.add(arms[active][0])
        break
      default: {
        // A Triangle spread failure involves both arms, but a wrist at
        // the wrong height only implicates its own arm.
        const affected = kind === 'triangleArms' && failedWrists?.length ? failedWrists : ids
        for (const [upper, forearm] of arms) {
          if (!affected.includes(upper[1]) && !affected.includes(forearm[1])) continue
          if (kind !== 'wristUp' && kind !== 'lowWrist' && kind !== 'cactusWrist') off.add(upper)
          if (affected.includes(forearm[1])) off.add(forearm)
        }
      }
    }
  }
  return off
}
