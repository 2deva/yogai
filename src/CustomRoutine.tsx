import { useEffect, useState } from 'react'
import { ChevronDown, Clock3, Leaf, Play } from 'lucide-react'
import { Badges } from './Badges'
import { PosePoster } from './ComfortPose'
import { dictationStatus, SpeakButton, type HomeMic } from './Dictation'
import { languages, poses, type Language, type PracticeRequest } from './catalog'
import { comfortMode, practicePlan } from './engine/comfort'
import { legacyTags } from './engine/noteTypes'
import { safeRoutineGoal } from './engine/routineGoal'
import { offlineRoutine, requestedMinutes, routineLanguage, type RoutinePlan } from './engine/routinePlan'
import { homeDuration, homePoses, homeSeconds, originalText, type HomeText } from './homeCopy'
import { routineCopy } from './routineCopy'

type Start = (request: PracticeRequest) => void

function voiceLanguage(code: string): code is Exclude<Language, 'unknown'> {
  return code !== 'unknown' && Object.hasOwn(languages, code)
}

// One round of the routine, as the preview lists it.
export function previewSteps(plan: Pick<RoutinePlan, 'poseIndices' | 'rounds'>) {
  const { poseIndices, rounds } = plan
  if (rounds !== 2) return poseIndices.length
  const half = poseIndices.length / 2
  return Number.isInteger(half) && poseIndices.slice(0, half).every((id, i) => id === poseIndices[half + i])
    ? half : (poseIndices.length + 1) / 2
}

function validRoutine(plan: RoutinePlan, code: Language, saved: string[], minutes?: number) {
  if (!Array.isArray(plan?.poseIndices) || plan.poseIndices.length < 2 || plan.poseIndices.length > (minutes ? 10 : 5))
    return false
  const { poseIndices, poseSlugs, holdSeconds, guardrails, rounds } = plan
  if (plan.language_code !== code || typeof plan.title !== 'string' || typeof plan.goal !== 'string' ||
    !Array.isArray(guardrails) || !guardrails.every(id => typeof id === 'string' && Object.hasOwn(legacyTags, id)) ||
    !saved.every(id => guardrails.includes(id)) ||
    !poseIndices.every((id, i) => Number.isInteger(id) && poses[id] && poses[id].slug === poseSlugs?.[i] &&
      id !== poseIndices[i - 1])) return false
  if (rounds !== undefined && rounds !== 1 && rounds !== 2) return false
  if (minutes) {
    if (!Array.isArray(holdSeconds) || holdSeconds.length !== poseIndices.length ||
      !holdSeconds.every(hold => Number.isInteger(hold) && hold >= 5 && hold <= 60 && hold % 5 === 0)) return false
    const steps = previewSteps(plan)
    if (rounds === 2) {
      // The second round repeats the first, dropping a closing pose that
      // would otherwise repeat where the rounds meet.
      const second = poseIndices.slice(steps)
      const first = poseIndices.slice(0, steps)
      const expected = first[0] === first.at(-1) ? first.slice(1) : first
      if (second.length !== expected.length || !second.every((id, i) => id === expected[i]) ||
        !holdSeconds.slice(steps).every((hold, i) => hold === holdSeconds[steps - second.length + i])) return false
    } else if (steps !== poseIndices.length) return false
    // A routine may be shorter than asked when longer holds would be too
    // much, and longer only when even the briefest holds cannot fit.
    if (!Number.isInteger(plan.estimatedSeconds) || plan.estimatedSeconds <= 0 ||
      (plan.estimatedSeconds > minutes * 60 && !holdSeconds.every(hold => hold === 5))) return false
  } else if (holdSeconds !== undefined || rounds !== undefined) return false
  const practice = practicePlan(plan, saved)
  return practice.estimatedSeconds === plan.estimatedSeconds && practice.ids.every((id, i) => id === poseIndices[i])
}

export async function createRoutine(prompt: string, language: Language, guardrails: string[], signal: AbortSignal) {
  const code = routineLanguage(prompt, language)
  const minutes = requestedMinutes(prompt)
  try {
    const response = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, language_code: code, guardrails }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    })
    if (response.ok) {
      const plan: RoutinePlan = await response.json()
      if (validRoutine(plan, code, guardrails, minutes)) return plan
    }
  } catch {
    // A static build can still offer a gentle routine without an API route.
  }
  return offlineRoutine(code, guardrails, prompt)
}

export function RoutinePreview({ plan, start, t = originalText }: { plan: RoutinePlan; start: Start; t?: HomeText }) {
  const { title, goal, poseIndices, holdSeconds, estimatedSeconds, guardrails, language_code, rounds } = plan
  const comfort = comfortMode(guardrails)
  const steps = previewSteps(plan)
  const shown = poseIndices.slice(0, steps)
  return (
    <article className="routine-preview tone1">
      <div>
        <h3 lang={language_code} dir="auto">{title}</h3>
        <p lang={language_code} dir="auto">{safeRoutineGoal(goal, guardrails, language_code)}</p>
        <Badges guardrails={guardrails} t={t} />
        <div className="meta">
          <Clock3 />{homeDuration(estimatedSeconds, t)} <i /> {homePoses(shown.length, t)}
          {rounds === 2 && <> <i /> {t(routineCopy.twoRounds)}</>}
        </div>
      </div>
      <ol className="strip" aria-label={t(routineCopy.poses)}>
        {shown.map((id, i) => (
          <li key={i}>
            <PosePoster pose={poses[id]} comfort={comfort} />
            {t(poses[id].name)}
            {holdSeconds && (
              <small>
                {homeSeconds(holdSeconds[i], t)}
                {poses[id].activeScreenSide && <> <bdi dir="ltr">× 2</bdi></>}
              </small>
            )}
          </li>
        ))}
      </ol>
      <button className="pill primary" onClick={() => start({ title, poseIndices, holdSeconds, guardrails, language_code })}>
        <Play size={16} fill="currentColor" /> {t(routineCopy.start)}
      </button>
    </article>
  )
}
export function CustomRoutine({ start, mic, guardrails, language, t = originalText }: {
  start: Start; mic: HomeMic; guardrails: string[]; language: Language; t?: HomeText
}) {
  const [prompt, setPrompt] = useState('')
  const [spoken, setSpoken] = useState<Language>()
  const [status, setStatus] = useState('')
  const [plan, setPlan] = useState<RoutinePlan>()
  const [pending, setPending] = useState<AbortController>()
  const recording = mic.capture?.purpose === 'routine' ? mic.capture.phase : undefined

  // Invalidate the preview if a note changes while a plan is being built.
  useEffect(() => {
    setPlan(undefined)
    setPending(undefined)
  }, [guardrails])
  useEffect(() => () => pending?.abort(), [pending, guardrails])

  async function create() {
    if (pending || !prompt.trim() || recording) return
    setStatus('')
    setPlan(undefined)
    const controller = new AbortController()
    setPending(controller)
    const next = await createRoutine(prompt.trim(), spoken ?? language, guardrails, controller.signal)
    if (controller.signal.aborted) return
    setPlan(next)
    setPending(undefined)
  }

  return (
    <details className="custom-routine" onToggle={event => {
      if (!event.currentTarget.open && recording) mic.cancel()
    }}>
      <summary>
        <Leaf size={20} />
        <span>{t(routineCopy.title)} <small>{t(routineCopy.description)}</small></span>
        <ChevronDown size={18} />
      </summary>
      <form onSubmit={event => { event.preventDefault(); void create() }}>
        <div className="routine-request">
          <input type="text" aria-label={t(routineCopy.request)} placeholder={t(routineCopy.placeholder)}
            dir="auto" maxLength={1000} value={prompt} disabled={!!pending || !!recording}
            onChange={event => {
              setPrompt(event.target.value)
              setStatus('')
              setPlan(undefined)
              setSpoken(undefined)
            }} />
          <SpeakButton mic={mic} purpose="routine" disabled={!!pending} status={setStatus} t={t}
            receive={({ text, language_code }) => {
              setPrompt(text.slice(0, 1000))
              setSpoken(voiceLanguage(language_code) ? language_code : undefined)
              setPlan(undefined)
            }} />
        </div>
        <button className="pill scan-note" disabled={!prompt.trim() || !!pending || !!recording}>
          {t(pending ? routineCopy.creating : routineCopy.create)}
        </button>
      </form>
      <div role="status">
        {recording && <p>{t(dictationStatus(recording, 'routine'))}</p>}
        {status && <p>{t(status)}</p>}
        {plan?.fallback && !recording && <p>{t(routineCopy.fallback)}</p>}
        {plan && !recording && <RoutinePreview plan={plan} start={start} t={t} />}
      </div>
    </details>
  )
}
