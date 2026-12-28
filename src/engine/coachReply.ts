import { breath, poses, type Language } from '../catalog'
import { cues } from '../voice/cueLibrary'
import { coachLanguage } from './coachLanguage'
import type { SessionClockContext } from './coaching'
import { comfortMode, eligiblePose } from './comfort'
import { cueKeyFor, isFormCue, isLimitCue } from './formCues'
import { guidedLines, inlineSideSwitch, poseName } from './guidedLines'
import { remarkInstruction } from './remark'
import { coachReplies } from './scripts/coachReplies'
import { feedbackLines } from './scripts/feedback'

type Code = Exclude<Language, 'unknown'>

// When movement is constrained, let the model select a whole answer, never
// author a movement. Only catalog values and validated clock data may enter
// this list. In particular, howToSteps and conversation history are untrusted.
export function reviewedAnswers(code: Code, session: Partial<SessionClockContext>) {
  const mode = comfortMode(session.guardrails ?? [])
  const issue = session.topIssue ?? session.cue
  const key = isFormCue(issue) ? cueKeyFor(issue, 50) : undefined
  const limit = isLimitCue(key)
  if (!mode.guardrails.length && !session.easier && !limit) return

  const copy = coachLanguage(code)
  const feedback = feedbackLines(code)
  const replies = coachReplies[code]
  const library = cues[code]
  const choices: Record<string, string> = {
    greeting: replies.greeting[0], patience: replies.patience,
    breathe: breath[code][1] || 'Breathe slowly.',
    rest: library.release_gently.text,
    ...feedback.encouragement,
  }
  for (const part of ['shoulders', 'knees', 'back', 'balance'] as const)
    if (mode[part]) choices[part] = replies[part]
  if (!session.easier) choices.easier = feedback.easier
  const remaining = session.remainingSec ?? session.remainingSeconds
  if (remaining !== undefined) choices.time = copy.time(remaining, !!session.side)
  if (session.framing === 'preview') choices.visibility = copy.preview
  else if (session.partial) choices.visibility = copy.partial
  const next = poses.find(p => p.name === session.nextPose)
  if (next && eligiblePose(next.slug, mode))
    choices.next = copy.next(poseName(next.slug, code), session.nextSide ?? null)
  else if (session.nextPose === 'the end of the session') choices.next = copy.last

  const current = poses.find(p => p.name === session.pose)
  const ended = remaining === 0 || ['completing', 'transition', 'done'].includes(session.phase ?? '')
  if (!current || !eligiblePose(current.slug, mode) || session.paused || ended ||
      (current.activeScreenSide && !session.side)) return { choices, fallback: choices.rest }

  const { slug } = current
  const side = session.side === 'left' ? 'LEFT' : 'RIGHT'
  const lines = guidedLines(slug, code, mode, side, session.easier)
  choices.pose = poseName(slug, code)
  choices.release = lines.release
  // A measured limit takes priority over the normal pose setup. Never
  // repeat a setup that asks for a bend while the camera asks to ease out.
  if (isFormCue(issue)) {
    const correction = remarkInstruction({ moment: 'persistent_issue', cue: issue }, code, {
      pose: current.name, side: session.side, guardrails: mode.guardrails, easier: session.easier,
    })
    if (correction) choices.correction = correction
  }
  if (limit) return { choices, fallback: choices.correction ?? choices.rest }

  choices.setup = lines.setup.slice(inlineSideSwitch(code, session.side ?? null).length)
  choices.breath = lines.breath
  // Shoulder height itself is too high for hands-on-thighs or hips variations.
  if (mode.shoulders && ['five-pointed-star', 'warrior-ii'].includes(slug) && !session.easier)
    choices.shoulderLimit = library.limit_shoulders.text
  if (slug === 'mountain') choices.relaxArms = library.relax_arms.text
  return { choices, fallback: choices.shoulderLimit ?? choices.relaxArms ?? choices.release }
}

// Return a trusted string even for equivalent Unicode representations. A
// caption must not reintroduce discarded advice through a second text field.
export function checkedAnswer(
  code: Code, reviewed: NonNullable<ReturnType<typeof reviewedAnswers>>, speech: unknown, caption: unknown,
) {
  const text = typeof speech === 'string' && speech.length <= 500 ? speech.trim().normalize() : ''
  const selected = Object.values(reviewed.choices).find(line => line.normalize() === text)
  const speech_text = selected ?? reviewed.fallback
  const [greeting, captionGreeting] = coachReplies[code].greeting
  const romanized = selected === greeting ? captionGreeting
    : selected === breath[code][1] ? breath[code][0] : undefined
  return { speech_text, caption_text: romanized && caption === romanized ? romanized : speech_text }
}
