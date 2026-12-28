import { useEffect, useState } from 'react'
import { ChevronDown, Clock3, Leaf, Play } from 'lucide-react'
import { Badges } from './Badges'
import { PosePoster } from './ComfortPose'
import { SpeakButton, type HomeMic } from './Dictation'
import { languages, poses, type Language, type PracticeRequest } from './catalog'
import { formatMinutes } from './duration'
import { inferredLanguage } from './engine/coaching'
import { comfortMode } from './engine/comfort'
import { legacyTags } from './engine/noteTypes'
import { offlineRoutine, type RoutinePlan } from './engine/routinePlan'
import { poseName } from './engine/guidedLines'

type Start = (request: PracticeRequest) => void

function voiceLanguage(code: string): code is Exclude<Language, 'unknown'> {
  return code !== 'unknown' && Object.hasOwn(languages, code)
}

export async function createRoutine(prompt: string, language: Language, guardrails: string[], signal: AbortSignal) {
  // On a first visit there may be no voice selection yet. Reuse the coach's
  // script hints for typed prompts, without guessing from English substrings.
  const code = language !== 'unknown' ? language : /[\u0900-\u0d7f]/u.test(prompt)
    ? inferredLanguage(prompt, language) : 'en-IN'
  try {
    const response = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, language_code: code, guardrails }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    })
    if (response.ok) {
      const plan: RoutinePlan = await response.json()
      if (Array.isArray(plan?.poseIndices) && plan.poseIndices.length >= 2 && plan.poseIndices.length <= 5 &&
        plan.poseIndices.every((id, i) => Number.isInteger(id) && poses[id] && poses[id].slug === plan.poseSlugs?.[i]) &&
        Array.isArray(plan.guardrails) && plan.guardrails.every(id => typeof id === 'string' && Object.hasOwn(legacyTags, id)) &&
        guardrails.every(id => plan.guardrails.includes(id)) && plan.language_code === code &&
        typeof plan.title === 'string' && typeof plan.goal === 'string' && Number.isFinite(plan.estimatedSeconds)) return plan
    }
  } catch {
    // A static build can still offer a gentle routine without an API route.
  }
  return offlineRoutine(code, guardrails)
}

export function RoutinePreview({ plan, start }: { plan: RoutinePlan; start: Start }) {
  const { title, goal, poseIndices, estimatedSeconds, guardrails, language_code } = plan
  const comfort = comfortMode(guardrails)
  return (
    <article className="routine-preview tone1">
      <div>
        <h3 lang={language_code} dir="auto">{title}</h3>
        <p lang={language_code} dir="auto">{goal}</p>
        <Badges guardrails={guardrails} />
        <div className="meta"><Clock3 />{formatMinutes(estimatedSeconds)} <i /> {poseIndices.length} poses</div>
      </div>
      <ol className="strip" aria-label="Routine poses" lang={language_code}>
        {poseIndices.map((id, i) => (
          <li key={i}>
            <PosePoster pose={poses[id]} comfort={comfort} />
            {poseName(poses[id].slug, language_code)}
          </li>
        ))}
      </ol>
      <button className="pill primary" onClick={() => start({ title, poseIndices, guardrails, language_code })}>
        <Play size={16} fill="currentColor" /> Start routine
      </button>
    </article>
  )
}

export function CustomRoutine({ start, mic, guardrails, language }: {
  start: Start; mic: HomeMic; guardrails: string[]; language: Language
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
      <summary><Leaf size={20} /> Build a custom routine <ChevronDown size={18} /></summary>
      <form onSubmit={event => { event.preventDefault(); void create() }}>
        <div className="routine-request">
          <input type="text" aria-label="What would you like to practise?" placeholder="A gentle break at my desk"
            dir="auto" maxLength={1000} value={prompt} disabled={!!pending || !!recording}
            onChange={event => {
              setPrompt(event.target.value)
              setStatus('')
              setPlan(undefined)
              if (!event.target.value.trim()) setSpoken(undefined)
            }} />
          <SpeakButton mic={mic} purpose="routine" disabled={!!pending} status={setStatus}
            receive={({ text, language_code }) => {
              setPrompt(text.slice(0, 1000))
              setSpoken(voiceLanguage(language_code) ? language_code : undefined)
              setPlan(undefined)
            }} />
        </div>
        <button className="pill scan-note" disabled={!prompt.trim() || !!pending || !!recording}>
          {pending ? 'Creating…' : 'Create routine'}
        </button>
      </form>
      <div role="status">
        {recording && <p>{recording === 'opening' ? 'Waiting for microphone…' : recording === 'sending'
          ? 'Writing your request…' : 'Listening for up to 15 seconds. Tap to stop.'}</p>}
        {status && <p>{status}</p>}
        {plan?.fallback && !recording && <p>Here’s a simple routine. Check that each pose feels right for you.</p>}
        {plan && !recording && <RoutinePreview plan={plan} start={start} />}
      </div>
    </details>
  )
}
