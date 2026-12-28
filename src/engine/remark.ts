import { poses, type Language } from '../catalog'
import { cues } from '../voice/cueLibrary'
import { comfortMode, eligiblePose } from './comfort'
import { applicableCue, cueKeyFor, directionalCue, isFormCue } from './formCues'
import { gentleLean, poseName } from './guidedLines'
import { feedbackLines } from './scripts/feedback'

export type Remark = {
  moment: 'persistent_issue' | 'improvement' | 'transition_preview'
  cue?: string
  nextPose?: string
}

export type RemarkContext = {
  pose: string
  side?: string | null
  guardrails?: readonly string[]
  easier?: boolean
  nextPose?: string
}

export function includesPoseName(text: string, pose: string, code: Language): boolean {
  // Include the whole ordinal and treat Indic combining marks as word characters.
  const name = pose.normalize().trim()
  if (!name || code === 'unknown') return false
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const word = '[\\p{L}\\p{M}\\p{N}\\u200c\\u200d]'
  return new RegExp(`(?<!${word})${escaped}(?!${word})`, 'iu').test(text.normalize())
}

export function recoveryText(language: Language, cue?: string | null) {
  if (!isFormCue(cue)) return
  const key = cueKeyFor(cue, 50)
  const copy = feedbackLines(language)
  if (/knee|leg|foot|stance/.test(key)) return copy.legs
  if (/arm|elbow|wrist|palms|hands|reach_higher|shoulder_height|limit_shoulders/.test(key)) return copy.arms
  return copy.posture
}

// Both the server and playback client derive the instruction from the pose
// catalog, never from a free-text setup, model caption or translated cue.
export function remarkInstruction(remark: Remark, code: Language, session: RemarkContext) {
  const pose = poses.find(p => p.name === session.pose)
  if (!pose || code === 'unknown') return
  const mode = comfortMode(session.guardrails ?? [])
  if (!eligiblePose(pose.slug, mode)) return
  if (remark.moment === 'transition_preview') {
    const next = poses.find(p => p.name === session.nextPose)
    if (!next || next.name !== remark.nextPose || !eligiblePose(next.slug, mode)) return
    const name = poseName(next.slug, code)
    return feedbackLines(code).upcoming(name)
  }
  if (remark.moment === 'improvement') return recoveryText(code, remark.cue)
  if (!isFormCue(remark.cue)) return
  const key = cueKeyFor(remark.cue, 50)
  const side = session.side === 'left' ? 'LEFT' : session.side === 'right' ? 'RIGHT' : undefined
  if (!applicableCue(key, pose.slug, side, mode, session.easier)) return
  if (key === 'lean_left' || key === 'lean_right') {
    const lean = key === 'lean_left' ? 'LEFT' : 'RIGHT'
    const low = gentleLean(pose.slug, code, mode.guardrails, lean, session.easier)
    if (low) return low
  }
  if (!side && key === 'reach_higher' && pose.activeScreenSide) return
  const localized = directionalCue(key, pose.slug, side ?? 'RIGHT')
  return localized ? cues[code][localized]?.text : undefined
}

export type RemarkOptions = { requiredPose: string } | { remark: Remark; session: RemarkContext }

// Exact membership, not a movement-word blacklist. With no context only a
// reviewed lead-in is allowed. At playback verify the *whole* composed line.
export function remarkSpeech(value: unknown, code: Language, options?: RemarkOptions): string | undefined {
  if (code === 'unknown' || typeof value !== 'string' || value.length > 300) return
  const copy = feedbackLines(code)
  let instruction: string | undefined
  if (options && 'requiredPose' in options) {
    const name = options.requiredPose
    if (!poses.some(p => poseName(p.slug, code) === name) || !includesPoseName(value, name, code)) return
    instruction = copy.upcoming(name)
  } else if (options) {
    instruction = remarkInstruction(options.remark, code, options.session)
    if (!instruction) return
  }
  const text = value.trim().normalize()
  return Object.values(copy.encouragement)
    .map(lead => instruction ? `${lead} ${instruction}` : lead)
    .find(line => line.normalize() === text)
}

export function remarkLine(lead: unknown, code: Language, remark: Remark, session: RemarkContext) {
  const approved = remarkSpeech(lead, code)
  const instruction = remarkInstruction(remark, code, session)
  if (approved && instruction) return `${approved} ${instruction}`
}
