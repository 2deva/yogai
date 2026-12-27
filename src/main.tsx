import { preferences } from './engine/guardrails'
import { easierArms, recommendedFlow, swapLabel } from './engine/comfort'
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
  CameraOff,
  Share2,
  ArrowLeftRight,
} from 'lucide-react'
import { isStandingPlaceholder, languages, poses, type Language } from './catalog'
import { coachLanguage } from './engine/coachLanguage'
import { Lotus } from './Art'
import { adaptationQuestion, Home, trial } from './Home'
import { Camera, requestCamera } from './Camera'
import { useVoice } from './voice/useVoice'
import { guideCaption, voicePresentation, type Guide } from './voice/sessionGuide'
import { InstructorVideo } from './InstructorVideo'
import { PosePoster } from './ComfortPose'
import { AUDIO_END_GRACE_MS } from './engine/conductor'
import { requestPracticeMedia } from './practiceMedia'
import { practiceHistory, practiceHighlight, saveSession, sessionFlow, type RecapSummary } from './practiceHistory'
import {
  session,
  initial,
  canPractice,
  hasNextSide,
  updatePlan,
  targetMs,
  remainingMs,
} from './engine/sessionMachine'
import { alignmentLabel, legPoses, type Framing, type evaluatePose } from './engine/poseEvaluator'
import {
  beat as coachingBeat,
  freshDrift,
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
  // Mobile: which view is big — the live camera (default) or the 3D demo.
  const [swapped, setSwapped] = useState(false)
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
  const stageRef = useRef<HTMLDivElement>(null)
  // Desktop: give the camera card and the square 3D guide one shared height so
  // each card hugs its media edge-to-edge, with no empty band above or below.
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const fit = () => {
      const mobile = window.matchMedia(
        '(max-width: 760px), (orientation: portrait) and (max-width: 1000px)',
      ).matches
      if (mobile || cal) {
        stage.style.removeProperty('--card-h')
        return
      }
      const camera = stage.querySelector<HTMLElement>('.camera')
      const arRaw = camera
        ? getComputedStyle(camera).getPropertyValue('--cam-ar').trim()
        : ''
      const camAr = Number(arRaw) || (camera?.classList.contains('placeholder') ? 1 : 4 / 3)
      const metrics = stage.querySelector<HTMLElement>('.metrics')
      const guide = stage.querySelector<HTMLElement>('.guide')
      const gap = parseFloat(getComputedStyle(stage).columnGap || getComputedStyle(stage).gap) || 14
      const metricsW = metrics ? metrics.getBoundingClientRect().width : 0
      const pieces = (camera ? 1 : 0) + (guide ? 1 : 0) + (metrics ? 1 : 0)
      const gaps = Math.max(0, pieces - 1) * gap
      const availW = stage.clientWidth - metricsW - gaps
      const availH = stage.clientHeight
      // Shared height: both cards as tall as possible without exceeding width.
      const widthUnits = (camera ? camAr : 0) + (guide ? 1 : 0)
      const h = Math.max(
        120,
        Math.min(availH, widthUnits > 0 ? availW / widthUnits : availH),
      )
      stage.style.setProperty('--card-h', Math.floor(h) + 'px')
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(stage)
    const camera = stage.querySelector('.camera')
    const mo = new MutationObserver(fit)
    if (camera) mo.observe(camera, { attributes: true, attributeFilter: ['style', 'class'] })
    window.addEventListener('resize', fit)
    return () => {
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', fit)
    }
  }, [cal, demo, swapped])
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
  const guide: Guide = {
    beat: currentBeat, guardrails, language: code === 'unknown' ? 'en-IN' : code,
    rules: feedback?.score == null ? undefined : feedback.jointFeedback,
  }
  const voice = useVoice(
    language,
    {
      ...guide,
      exit,
      enabled: !cal,
      onDetectedLanguage: setDetected,
      snapshot: spoken => snapshot(session.getState(), currentBeat, {
        cue: feedbackRef.current?.primaryCueKey ?? null,
        score: feedbackRef.current?.score ?? null,
        guardrails: session.getState().comfort.guardrails,
        framing: demo ? 'preview' : framingRef.current,
        partial: feedbackRef.current?.partial,
        language: spoken,
      }),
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
    setSwapped(false)
    session.setState({ simulated: true, last: null, locked: false })
    setDemo(true)
    setCal(false)
  }
  const remaining = remainingMs(s)
  const running = canPractice(s) && (demo || s.last !== null)
  const timerLabel = running ? copy.hold
    : s.paused || s.inTurn || s.lifecycle.phase === 'active' ? copy.paused : caption.pill
  const closeUp = !demo && !cal && framing === 'upper'
  const legPose = legPoses.includes(pose.slug)
  const framingLabel = demo
    ? ''
    : framing === 'full'
      ? 'Full body'
      : framing === 'upper'
        ? legPose
          ? 'Close-up mode · Tilt camera down for leg tracking'
          : 'Close-up mode'
        : 'Looking for you'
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
      {cal ? (
        <>
          <h1>
            Step into <em>view.</em>
          </h1>
          <p>
            {pose.slug.startsWith('seated-') && <span lang={guide.language}>{cueText('sit_tall', guide.language)} </span>}
            Show your head and both shoulders, plus your elbows, hands or hips.
          </p>
        </>
      ) : (
        <>
          <div className="eyebrow">
            {demo ? 'Guided preview' : 'Live practice'} · Pose {s.index + 1} of{' '}
            {s.ids.length}
            {language === 'unknown' && detected !== 'unknown' && (
              <small> · Auto · {languages[detected]}</small>
            )}
            <Badges />
          </div>
          <h1>{pose.name}</h1>
          <p>
            {pose.sanskrit}
            {pose.activeScreenSide
              ? ' · ' + s.side.toLowerCase() + ' side'
              : ''}
          </p>
          {isStandingPlaceholder(pose.slug) && <small lang={guide.language}>{copy.seated}</small>}
        </>
      )}
      {status && <small className="scan-status" role="status">{status}</small>}
      {s.swaps.length > 0 && (
        <div className="swap-note" role="status">
          {cal && <Badges />} {s.swaps.map(swapLabel).join(' · ')}
        </div>
      )}
      <div
        ref={stageRef}
        className={
          'stage' + (swapped ? ' swapped' : '') + (closeUp ? ' closeup' : '')
        }
      >
        {demo ? (
          <div className="camera placeholder">
            <div className="placeholder-card">
              <strong>Follow the guide</strong>
              <ol className="preview-queue" aria-label="Preview poses">
                {s.ids.slice(s.index, s.index + 2).map((id, i) => (
                  <li key={s.index + i}>
                    <PosePoster pose={poses[id]} side={i ? 'RIGHT' : s.side} comfort={s.comfort} easier={i === 0 && s.easier} />
                    <div>
                      <small>{i ? 'Up next' : 'Now'}</small>
                      {poses[id].name}
                    </div>
                  </li>
                ))}
              </ol>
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
                Use camera
              </button>
            </div>
          </div>
        ) : (
          <Camera
            exit={exit}
            camera={camera}
            calibrate={cal}
            ready={() => {
              if (s.simulated)
                session.setState({
                  ...initial(s.requestedIds, false, guardrails),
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
        )}
        {!cal && (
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
              paused={s.paused || s.inTurn || (s.lifecycle.phase === 'active' && !demo && s.last === null)}
              lineUntil={s.lifecycle.playingUntil !== null
                ? s.lifecycle.playingUntil - AUDIO_END_GRACE_MS : undefined}
            />
          </div>
        )}
        {!cal && !demo && (
          <button
            className="swap"
            onClick={() => setSwapped(!swapped)}
            aria-label={
              swapped ? 'Show my camera big' : 'Show the instructor big'
            }
          >
            <ArrowLeftRight />
          </button>
        )}
        {!cal && (
          <div className="metrics">
            <div
              className="hold-ring"
              data-running={running}
              style={{
                background:
                  'conic-gradient(var(--sage) ' +
                  (100 * remaining) / targetMs(s) +
                  '%,#e8ddd1 0)',
              }}
            >
              <div>
                {Math.ceil(remaining / 1000)}s
                <small lang={guide.language}>{timerLabel}</small>
              </div>
            </div>
            {!demo && (
              <div>
                <strong>{feedback?.score == null ? '–' : feedback.score + '%'}</strong>
                <small>{alignmentLabel(!!feedback?.partial)}</small>
              </div>
            )}
          </div>
        )}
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
            {easierArms(pose.slug) && (
              <button
                aria-label="Make it easier"
                aria-pressed={s.easier}
                disabled={s.easier || s.paused || s.lifecycle.phase !== 'active'}
                onClick={() => voice.manual('easier')}
              >
                <Feather />
                Easier
              </button>
            )}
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
    flow: sessionFlow(s),
    stats: recapStats(s),
    poseMetrics: s.simulated ? undefined : s.poseMetrics,
    completed: s.simulated ? undefined : s.completed,
    language,
    date: new Date().toLocaleDateString('en-IN', {
      day: 'numeric', month: 'long', year: 'numeric',
    }),
  }
}
function Recap({ home, result, start }: {
  home: () => void
  result?: RecapSummary
  start: (ids: number[], demo: boolean) => void
}) {
  const { guardrails } = useStore(preferences)
  const [error, setError] = useState(false)
  if (!result) return (
    <section className="recap">
      <h1>No practice to recap yet.</h1>
      <button className="pill" onClick={home}>Back to practice <ArrowRight /></button>
    </section>
  )
  const { simulated, stats, date, flow } = result
  const measurements = simulated ? undefined : result.poseMetrics
  const next = recommendedFlow(flow, guardrails, measurements, result.completed)
  const highlight = practiceHighlight(measurements, result.language)
  const subtitle = [flow, simulated && 'Guided preview · Camera off', date].filter(Boolean).join(' · ')
  const title = simulated ? 'Preview' : 'Practice'
  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="recap"
    >
      <div className="brand">
        <Lotus />
        YOGAI
      </div>
      <p>{subtitle}</p>
      <h1>
        {title} <em>complete.</em>
      </h1>
      <div className="stats">
        {stats.map(([v, k]) => (
          <div key={k}>
            {v}
            <small>{k}</small>
          </div>
        ))}
      </div>
      {highlight && <p className="practice-highlight" lang={result.language === 'unknown' ? 'en-IN' : result.language}>{highlight}</p>}
      <button className="next-flow" onClick={() => start(next.ids, simulated)}>
        <span>
          <small>Next recommended flow</small>
          {next.name}
        </span>
        <ArrowRight />
      </button>
      <div className="recap-actions">
        <button
          className="pill primary"
          onClick={() => {
            setError(false)
            void shareCard(subtitle, stats, title).catch(() => setError(true))
          }}
        >
          <Share2 /> Share / Save card
        </button>
        <button className="pill" onClick={home}>
          Back to practice <ArrowRight />
        </button>
      </div>
      {error && <p role="alert">Couldn’t save your card. Please try again.</p>}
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
      session.setState(initial(session.getState().requestedIds, true, preferences.getState().guardrails))
    setPage(next)
  }), [])
  function start(ids: number[], demo = false) {
    const next = navigation.start(demo)
    if (!next) return
    setMedia(requestPracticeMedia(demo, next.exit))
    session.setState(initial(ids, demo, preferences.getState().guardrails))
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
        <nav>
          <button className="brand" onClick={home}>
            <Lotus />
            YOGAI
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
      <main>
        {screen === 'home' ? (
          <Home start={start} language={language === 'unknown' ? detected : language} />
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
