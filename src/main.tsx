import { preferences } from './engine/guardrails'
import { recommendedFlow, swapLabel } from './engine/comfort'
import { noteScan } from './engine/healthNote'
import { spaceAction, spaceFocus } from './voice/shortcut'
import { Badges } from './Badges'
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { motion } from 'motion/react'
import { useStore } from 'zustand'
import {
  Globe2,
  ChevronDown,
  Play,
  Pause,
  Feather,
  FlipHorizontal2,
  SkipForward,
  Square,
  Mic,
  AudioLines,
  ArrowRight,
  Camera as CameraIcon,
  CameraOff,
  Share2,
  Maximize2,
  Minimize2,
} from 'lucide-react'
import { isCustomRoutine, isStandingPlaceholder, languages, poses, type Language, type PracticeRequest } from './catalog'
import { documentLanguages, type DocumentLanguage } from './engine/noteTypes'
import { recapDirection, recapText, translateRecap, type RecapText } from './recapTranslation'
import { coachLanguage } from './engine/coachLanguage'
import { Lotus } from './Art'
import { adaptationQuestion, Home, trial } from './Home'
import { Camera, requestCamera } from './Camera'
import { useVoice } from './voice/useVoice'
import { guideCaption, voicePresentation, type Guide } from './voice/sessionGuide'
import { InstructorVideo, PracticeModification } from './InstructorVideo'
import { PosePoster } from './ComfortPose'
import { AUDIO_END_GRACE_MS } from './engine/conductor'
import { requestPracticeMedia } from './practiceMedia'
import { practiceHistory, saveSession, sessionFlow, type RecapSummary } from './practiceHistory'
import {
  session,
  initial,
  canPractice,
  hasNextSide,
  updatePlan,
  targetMs,
  remainingMs,
  type SessionState,
} from './engine/sessionMachine'
import { alignmentLabel, type Framing, type evaluatePose } from './engine/poseEvaluator'
import {
  beat as coachingBeat,
  freshDrift,
  nextStep,
  snapshot,
  trackDrift,
} from './engine/coaching'
import { cueKeyFor, cueText } from './voice/cues'
import { recapStats, shareCard } from './shareCard'
import './style.css'
const recapLink = new URLSearchParams(location.search).get('screen') === 'recap'
const navigation = practiceHistory(window)
session.setState(initial(trial, navigation.current.screen === 'session', preferences.getState().guardrails))
const exampleRecap = recapLink
  ? summary({ ...initial(trial, true), completed: trial.length, elapsed: 80000 })
  : undefined

function PreviewQueue({ state }: { state: SessionState }) {
  const pose = poses[state.ids[state.index]]
  const switching = hasNextSide(state)
  const next = poses[state.ids[state.index + 1]]
  const { nextPose, nextSide } = nextStep(state)
  return (
    <ol className="preview-queue" aria-label="Preview poses">
      <li>
        <PosePoster pose={pose} side={state.side} comfort={state.comfort} easier={state.easier} />
        <div>
          <small>Now{pose.activeScreenSide && ' · ' + state.side.toLowerCase()}</small>
          {pose.name}
        </div>
      </li>
      <li>
        {switching ? <FlipHorizontal2 /> : next
          ? <PosePoster pose={next} side="RIGHT" comfort={state.comfort} />
          : <Lotus />}
        <div>
          <small>Up next{nextSide && ' · ' + nextSide}</small>
          {switching || next ? nextPose : 'Session recap'}
        </div>
      </li>
    </ol>
  )
}

function Practice({
  language,
  detected,
  setDetected,
  exit,
  finish,
  home,
  calibration,
  context,
  camera: initialCamera,
  microphone,
}: Partial<ReturnType<typeof requestPracticeMedia>> & {
  language: Language
  detected: Language
  setDetected: (language: Language) => void
  exit: AbortSignal
  finish: () => void
  home: () => void
  calibration: boolean
}) {
  const [camera, setCamera] = useState(initialCamera)
  const [needsAudioGesture, setNeedsAudioGesture] = useState(!context || context.state === 'suspended')
  useEffect(() => {
    if (!context) return
    const onAudioState = () => setNeedsAudioGesture(context.state === 'suspended')
    onAudioState()
    context.addEventListener('statechange', onAudioState)
    return () => context.removeEventListener('statechange', onAudioState)
  }, [context])
  const [demo, setDemo] = useState(!calibration),
    [cal, setCal] = useState(calibration)
  const [feedback, setFeedback] = useState<ReturnType<typeof evaluatePose>>()
  const [framing, setFraming] = useState<Framing>('none')
  const framingRef = useRef<Framing>('none')
  framingRef.current = framing
  const feedbackRef = useRef<ReturnType<typeof evaluatePose>>(undefined)
  feedbackRef.current = feedback
  const [expanded, setExpanded] = useState(false)
  const s = useStore(session),
    pose = poses[s.ids[s.index]]
  const code = language === 'unknown' ? detected : language
  const copy = coachLanguage(code)
  const saved = useStore(preferences)
  const { guardrails } = s.comfort
  const { status } = useStore(noteScan)
  useLayoutEffect(() => {
    session.setState(current => updatePlan(current, saved.guardrails))
  }, [saved.guardrails])
  // 1.5 s steady-drift debounce: a correction only counts once the same
  // posture cue has persisted for 1.5 s.
  const drift = useRef(freshDrift())
  const driftSide = useRef('')
  const sideKey = [s.index, pose?.slug, s.side, s.lifecycle.entry, s.easier].join('-')
  useLayoutEffect(() => setFeedback(undefined), [sideKey, guardrails])
  if (driftSide.current !== sideKey) {
    driftSide.current = sideKey
    drift.current = freshDrift()
  }
  drift.current = trackDrift(
    drift.current,
    feedback?.primaryCueKey ?? null,
    performance.now(),
  )
  const currentBeat = coachingBeat(s, {
    cue: feedback?.primaryCueKey ?? null,
    score: feedback?.score ?? null,
    partial: feedback?.partial,
    language: code,
    guardrails,
    steadyCue: drift.current.steady,
    cueKey: drift.current.steady ? cueKeyFor(drift.current.steady, 50) || null : null,
    demo,
    framing,
  })
  const guide = {
    beat: currentBeat, guardrails, language: code === 'unknown' ? 'en-IN' : code,
    steadyCue: s.formDrift.steady,
    rules: feedback?.score == null ? undefined : feedback.jointFeedback,
    // Spoken questions and proactive remarks share one live snapshot.
    snapshot: spoken => snapshot(session.getState(), currentBeat, {
      cue: feedbackRef.current?.primaryCueKey ?? null,
      score: feedbackRef.current?.score ?? null,
      guardrails: session.getState().comfort.guardrails,
      framing: demo ? 'preview' : framingRef.current,
      partial: feedbackRef.current?.partial,
      language: spoken,
    }),
  } satisfies Guide
  const voice = useVoice(
    language,
    {
      ...guide,
      exit,
      enabled: !cal,
      onDetectedLanguage: setDetected,
    },
    context,
    microphone,
  )
  const caption = guideCaption(s, guide, voice.listening)
  useEffect(() => {
    if (s.lifecycle.phase === 'done') finish()
  }, [s.lifecycle.phase])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (cal) return
      const action = spaceAction(e, spaceFocus(e.target))
      if (action === 'native') return
      e.preventDefault()
      if (action === 'toggle') voice.talk()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!pose) return null
  const bypass = () => {
    voice.unlock()
    setNeedsAudioGesture(false)
    setFeedback(undefined)
    setFraming('none')
    setExpanded(false)
    session.setState({ simulated: true, last: null, locked: false })
    setDemo(true)
    setCal(false)
  }
  const remaining = remainingMs(s)
  const running = canPractice(s) && (demo || s.last !== null)
  const timerLabel = running ? copy.hold
    : s.paused || s.inTurn || s.lifecycle.phase === 'active' ? copy.paused : caption.pill
  const metrics = !cal && (
    <div className="metrics" data-running={running}>
      <div role="timer">
        <strong>{Math.ceil(remaining / 1000)}s</strong>
        <small lang={guide.language}>{timerLabel}</small>
      </div>
      {!demo && (
        <div className="alignment">
          <strong>{feedback?.score == null ? '–' : feedback.score + '%'}</strong>
          <small>{alignmentLabel(!!feedback?.partial)}</small>
        </div>
      )}
      <progress aria-hidden="true" value={remaining} max={targetMs(s)} />
    </div>
  )
  const framingLabel = demo
    ? ''
    : framing === 'full'
      ? 'Full body'
      : framing === 'upper'
        ? 'Close-up mode'
        : copy.camera
  const voiceLabel: Record<string, string> = {
    Idle: voice.micOn ? 'Mic on' : 'Tap to talk',
    Listening: 'Listening…',
    Thinking: 'Thinking…',
    Coaching: 'Speaking…',
  }
  const micState = voice.listening ? 'Listening' : voice.state === 'Listening' ? 'Idle' : voice.state
  const label = voiceLabel[micState] ?? micState
  const heard = voice.transcript
  const answer = voice.reply?.speech_text || voice.reply?.caption_text
  const { inDialogue, line } = voicePresentation(s.inTurn, voice, caption, guide.language)
  const suggestChange = s.adaptationReason && voice.listening && !inDialogue && !s.inTurn &&
    !currentBeat.cueKey && s.lifecycle.phase === 'active' && !s.paused && s.index === 0 && s.elapsed < 8000
  return (
    <section className={'studio ' + (cal ? 'cal' : '')} data-phase={s.lifecycle.phase}>
      {cal && (
        <div className="cal-heading">
          <h1>Step into <em>view.</em></h1>
          <p>
            {pose.slug.startsWith('seated-') && <span lang={guide.language}>{cueText('sit_tall', guide.language)} </span>}
            Show your head and both shoulders, plus your elbows, hands or hips.
          </p>
        </div>
      )}
      {status && <small className="scan-status" role="status">{status}</small>}
      {(s.swaps.length > 0 || guardrails.length > 0) && (
        <div className="swap-note" role="status">
          <Badges guardrails={guardrails} /> {s.swaps.map(swapLabel).join(' · ')}
        </div>
      )}
      <div className={'stage' + (demo ? ' preview' : '')}>
        {!cal && !demo && !expanded && (
          <PracticeModification pose={pose} side={s.side} comfort={s.comfort} easier={s.easier} language={guide.language} />
        )}
        {!cal && (
          <div className="pose-heading">
            <div className="eyebrow">
              {isCustomRoutine(s.request) && <span className="routine-name" lang={s.request.language_code}>{s.request.title}</span>}
              {demo ? 'Guided preview' : 'Live practice'} · Pose {s.index + 1} of{' '}
              {s.ids.length}
              {language === 'unknown' && detected !== 'unknown' && (
                <small> · Auto · {languages[detected]}</small>
              )}
            </div>
            <h1>{pose.name}</h1>
            <p>
              <span>{pose.sanskrit}</span>
              {pose.activeScreenSide && <b>{s.side.toLowerCase()} side</b>}
            </p>
            {isStandingPlaceholder(pose.slug) && <small lang={guide.language}>{copy.seated}</small>}
          </div>
        )}
        {demo ? (
          <div className="placeholder">
            <div className="placeholder-card">
              <strong>Follow the guide</strong>
              <PreviewQueue state={s} />
              <span>Turn on your camera for alignment feedback.</span>
              <button
                className="pill"
                onClick={() => {
                  voice.interrupt()
                  setCamera(requestCamera(exit))
                  void voice.enableMic()
                  setNeedsAudioGesture(false)
                  setFeedback(undefined)
                  setDemo(false)
                  setCal(true)
                }}
              >
                <CameraIcon />
                Use camera
              </button>
            </div>
          </div>
        ) : (
          <div className="camera-slot">
            <Camera
              exit={exit}
              camera={camera}
              calibrate={cal}
              sitTall={cueText('sit_tall', guide.language)!}
              spokenCue={voice.spokenCue}
              ready={() => {
                if (s.simulated)
                  session.setState({
                    ...initial(s.request, false, guardrails),
                    index: s.index,
                    side: s.side,
                    paused: s.paused,
                  })
                setCal(false)
              }}
              bypass={bypass}
              barge={() => voice.interrupt(true)}
              feedback={setFeedback}
              framing={setFraming}
              pill={
                framingLabel ? (
                  <div className={'framing-pill ' + framing} aria-live="polite">
                    <i />
                    {framingLabel}
                  </div>
                ) : null
              }
            />
          </div>
        )}
        {!cal && (
          <div className={'guide-slot' + (expanded ? ' expanded' : '')}>
            <div className="guide">
              <InstructorVideo
                pose={pose}
                comfort={s.comfort}
                easier={s.easier}
                language={guide.language}
                nextPose={s.ids.slice(s.index + 1).map(id => poses[id]).find(next => next.slug !== pose.slug)}
                reuseClip={hasNextSide(s) || s.ids[s.index + 1] === s.ids[s.index]}
                entry={s.lifecycle.entry}
                side={s.side}
                phase={s.lifecycle.phase}
                focusHold={!demo && !!s.formDrift.steady && currentBeat.phase !== 'enter'}
                paused={s.paused || s.inTurn || (!demo && s.lifecycle.phase === 'active' && s.last === null)}
                lineUntil={s.lifecycle.playingUntil !== null
                  ? s.lifecycle.playingUntil - AUDIO_END_GRACE_MS : undefined}
              />
              {!demo && (
                <button className="resize-guide" onClick={() => setExpanded(!expanded)}
                  aria-label={expanded ? 'Shrink instructor' : 'Enlarge instructor'}
                  aria-expanded={expanded}>
                  {expanded ? <Minimize2 /> : <Maximize2 />}
                </button>
              )}
            </div>
          </div>
        )}
        {metrics}
      </div>
      {cal ? (
        <div className="controls">
          <button className="pill" onClick={home}>
            Back
          </button>
          <button className="pill primary" onClick={bypass}>
            <CameraOff />
            Guided preview
          </button>
        </div>
      ) : (
        <>
          <div
            className={
              'caption voicebar state-' +
              micState.toLowerCase() +
              (inDialogue ? ' voice-bar--dialogue' : ' voice-bar--guided')
            }
            data-mode={inDialogue ? 'dialogue' : 'guided'}
          >
            <button
              className="orb"
              data-state={micState}
              data-mic
              onClick={voice.talk}
              aria-pressed={voice.micOn}
              aria-keyshortcuts="Space"
              aria-label="Toggle microphone or interrupt coach"
              aria-describedby="mic-status"
            >
              <span className="orb-core">
                {voice.state === 'Coaching' ? <AudioLines /> : <Mic />}
              </span>
              <span className="orb-label" aria-hidden="true">{label}</span>
              <span className="space-hint">
                {voice.listening ? 'Space to mute' :
                  voice.state === 'Coaching' ? 'Space to interrupt' : 'Tap or press Space'}
              </span>
            </button>
            <span id="mic-status" className="sr-only" role="status" aria-live="polite">{label}</span>
            <div className="voice-text" aria-live="polite">
              {inDialogue ? (
                <small className={'mode-pill dialogue-pill state-' + micState.toLowerCase()}>
                  {voice.state === 'Thinking' ? copy.thinking
                    : voice.listening ? copy.listening : copy.coach}
                </small>
              ) : (
                <small lang={guide.language} className={'mode-pill phase-pill phase-' + currentBeat.phase}>
                  {caption.pill}
                </small>
              )}
              {inDialogue && heard && (
                <small className="heard">
                  <b>You:</b> {heard}
                </small>
              )}
              <span
                lang={inDialogue ? voice.reply?.language_code ?? guide.language : guide.language}
                className={'coach-line' + (inDialogue && answer ? ' is-reply' : ' is-cue')}
              >
                {line}
              </span>
              {suggestChange && (
                <small lang={guide.language} className="voice-example">
                  <Mic size={13} aria-hidden="true" />
                  <q>{adaptationQuestion(guide.language, pose.slug.startsWith('seated-') && !s.comfort.shoulders && !s.comfort.back)}</q>
                </small>
              )}
            </div>
          </div>
          {needsAudioGesture && !voice.micOn && (
            <button className="enable-guide" onClick={() => {
              voice.unlock()
              setNeedsAudioGesture(false)
            }}>
              Enable spoken guidance
            </button>
          )}
          {voice.message && <small className="voice-status" role="status">{voice.message}</small>}
          <div className="controls">
            <button
              onClick={() => voice.manual(s.paused ? 'resume' : 'pause')}
            >
              {s.paused ? <Play /> : <Pause />}
              {s.paused ? 'Resume' : 'Pause'}
            </button>
            <button
              aria-label="Make it easier"
              aria-pressed={s.easier}
              disabled={s.easier || s.paused || s.lifecycle.phase !== 'active'}
              onClick={() => voice.manual('easier')}
            >
              <Feather />
              Easier
            </button>
            <button
              disabled={!hasNextSide(s)}
              onClick={() => voice.manual('flip')}
            >
              <FlipHorizontal2 />
              Flip side
            </button>
            <button onClick={() => voice.manual('next')}>
              <SkipForward />
              Next pose
            </button>
            <button onClick={() => voice.manual('stop')}>
              <Square />
              End session
            </button>
          </div>
        </>
      )}
    </section>
  )
}
function summary(s: ReturnType<typeof initial>, language?: Language): RecapSummary {
  return {
    simulated: s.simulated,
    flowId: s.flowId,
    flow: sessionFlow(s),
    stats: recapStats(s),
    poseMetrics: s.simulated ? undefined : s.poseMetrics,
    completed: s.simulated ? undefined : s.completed,
    language,
    date: new Date().toISOString(),
  }
}
function Recap({ home, result, start }: {
  home: () => void
  result?: RecapSummary
  start: (request: PracticeRequest, demo: boolean) => void
}) {
  const { guardrails } = useStore(preferences)
  const [error, setError] = useState(false)
  const original = result?.language && result.language !== 'unknown' && Object.hasOwn(documentLanguages, result.language)
    ? result.language : 'en-IN'
  const [selected, setSelected] = useState<DocumentLanguage>(original)
  const [translation, setTranslation] = useState<RecapText | null>()
  const next = result && recommendedFlow(result.flowId ?? result.flow, guardrails,
    result.simulated ? undefined : result.poseMetrics, result.completed).id

  useEffect(() => {
    if (!result || !next || selected === 'en-IN') return
    const controller = new AbortController()
    translateRecap(result, next, selected, controller.signal).then(
      copy => { if (!controller.signal.aborted) setTranslation(copy) },
      () => { if (!controller.signal.aborted) setTranslation(null) },
    )
    return () => controller.abort()
  }, [result, next, selected])

  if (!result || !next) return (
    <section className="recap">
      <h1>No practice to recap yet.</h1>
      <button className="pill" onClick={home}>Back to practice <ArrowRight /></button>
    </section>
  )
  const { simulated } = result
  const loading = selected !== 'en-IN' && translation === undefined
  const language = (translation || Object.hasOwn(languages, selected)) ? selected : original
  const labelLanguage = translation ? selected : 'en-IN'
  const direction = recapDirection(language)
  const copy = translation ?? recapText(result, next, language)
  const { stats, highlight } = copy
  const subtitle = [copy.customName, copy.subtitle].filter(Boolean).join(' · ')

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="recap"
      lang={language}
      dir={direction}
    >
      <div className="brand" dir="ltr">
        <Lotus />
        YOGAI
      </div>
      <p lang={language}>{copy.customName && <><bdi>{copy.customName}</bdi> · </>}{copy.subtitle}</p>
      <h1 lang={labelLanguage}>
        {labelLanguage !== 'en-IN' ? copy.headline : <>{simulated ? 'Preview' : 'Practice'} <em>complete.</em></>}
      </h1>
      <div className="stats" lang={labelLanguage}>
        {stats.map(([v, k], index) => (
          <div key={index}>
            <bdi dir="ltr">{v}</bdi>
            <small>{k}</small>
          </div>
        ))}
      </div>
      {highlight && <p className="practice-highlight">{highlight}</p>}
      <button className="next-flow" onClick={() => start(next, simulated)}>
        <span>
          <small>{copy.nextLabel}</small>
          {copy.nextName}
        </span>
        <ArrowRight />
      </button>
      <div className="recap-actions" lang={labelLanguage}>
        <button
          className="pill primary"
          disabled={loading}
          onClick={() => {
            setError(false)
            void shareCard(subtitle, stats, copy, direction).catch(() => setError(true))
          }}
        >
          <Share2 /> {copy.shareLabel}
        </button>
        <button className="pill" onClick={home}>
          {copy.homeLabel} <ArrowRight />
        </button>
      </div>
      {error && <p role="alert" lang="en" dir="ltr">Couldn’t save your card. Please try again.</p>}
      <label className="recap-language" lang={selected} dir={recapDirection(selected)}>
        <Globe2 />
        {documentLanguages[selected]}
        <ChevronDown />
        <select
          aria-label="Read recap in"
          value={selected}
          onChange={event => {
            setTranslation(undefined)
            setSelected(event.target.value as DocumentLanguage)
          }}
        >
          {Object.entries(documentLanguages).map(([code, name]) => (
            <option key={code} value={code} lang={code} dir="auto">{name}</option>
          ))}
        </select>
      </label>
      {loading && <p className="translation-status" role="status" lang="en" dir="ltr">Translating recap…</p>}
      {translation === null && <p className="translation-status" role="status" lang="en" dir="ltr">
        Translation unavailable. You can still save this recap.
      </p>}
    </motion.section>
  )
}
function App() {
  const [media, setMedia] = useState(() => navigation.current.screen === 'session'
    ? requestPracticeMedia(true, navigation.current.exit) : undefined)
  const [page, setPage] = useState(navigation.current)
  const { screen, exit } = page
  const [language, setLanguage] = useState<Language>('unknown')
  const [detected, setDetected] = useState<Language>('unknown')
  const { home } = navigation
  useLayoutEffect(() => navigation.listen(next => {
    setMedia(next.screen === 'session' ? requestPracticeMedia(true, next.exit) : undefined)
    if (next.screen === 'session')
      session.setState(initial(session.getState().request, true, preferences.getState().guardrails))
    setPage(next)
  }), [])
  function start(request: PracticeRequest, demo = false) {
    const next = navigation.start(demo)
    if (!next) return
    if (isCustomRoutine(request)) {
      setDetected(request.language_code)
      if (language !== 'unknown') setLanguage(request.language_code)
    }
    setMedia(requestPracticeMedia(demo, next.exit))
    session.setState(initial(request, demo, preferences.getState().guardrails))
    setPage(next)
  }
  function finish() {
    const finished = session.getState()
    const next = navigation.finish(page, summary(finished, language === 'unknown' ? detected : language))
    if (!next) return
    saveSession(finished)
    setMedia(undefined)
    setPage(next)
  }
  return (
    <>
      <header>
        <nav className={screen === 'home' ? 'home-shell' : undefined}>
          <button className="brand" onClick={home}>
            <Lotus />
            {screen === 'home' ? (
              <span>YOGAI<small aria-hidden="true">Powered by Sarvam AI</small></span>
            ) : 'YOGAI'}
          </button>
          <div className="actions">
            {(screen === 'session' || screen === 'calibration') && (
              <label className="pill lang">
                <Globe2 />
                <span lang={language === 'unknown' ? 'en' : language}>
                  {languages[language]}
                </span>
                <ChevronDown />
                <select
                  aria-label="Voice language"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as Language)}
                >
                  {Object.entries(languages).map(([code, name]) => (
                    <option value={code} key={code}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {screen === 'home' && (
              <button
                className="pill try-demo"
                onClick={() => start(trial, true)}
              >
                <AudioLines />
                Try demo
              </button>
            )}
          </div>
        </nav>
      </header>
      <main className={screen === 'home' ? 'home-shell' : undefined}>
        {screen === 'home' ? (
          <Home start={start} exit={exit} language={language === 'unknown' ? detected : language} />
        ) : screen === 'recap' ? (
          <Recap home={home} start={start} result={page.summary ?? exampleRecap} />
        ) : (
          <Practice
            {...media}
            exit={exit}
            language={language}
            detected={detected}
            setDetected={setDetected}
            home={home}
            finish={finish}
            calibration={screen === 'calibration'}
          />
        )}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
