import { preferences } from './engine/guardrails'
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
import { languages, poses, type Language } from './catalog'
import { Lotus } from './Art'
import { Home, trial } from './Home'
import { Camera, requestCamera } from './Camera'
import { useVoice } from './voice/useVoice'
import { requestPracticeMedia } from './practiceMedia'
import { practiceHistory, type RecapSummary } from './practiceHistory'
import { shouldFlipDemo } from './engine/mirrorMath'
import {
  session,
  initial,
  advance,
  flip,
  tickPreview,
  switchedAutomatically,
  updatePlan,
  repeat,
  extendHold,
  makeEasier,
  targetMs,
  remainingMs,
} from './engine/sessionMachine'
import { alignmentLabel, legPoses, type Framing, type evaluatePose } from './engine/poseEvaluator'
import {
  beat as coachingBeat,
  freshDrift,
  guidedLines,
  snapshot,
  trackDrift,
} from './engine/coaching'
import { cueKeyFor } from './voice/cues'
import { recapStats, shareCard } from './shareCard'
import './style.css'
const recapLink = new URLSearchParams(location.search).get('screen') === 'recap'
const navigation = practiceHistory(window)
const sample = [3, 6, 7, 4, 0]
session.setState(initial(sample, navigation.current.screen === 'session', preferences.getState().guardrails))
const exampleRecap = recapLink
  ? summary({ ...initial(sample, true), completed: 5, elapsed: 240000 })
  : undefined
function Practice({
  language,
  exit,
  finish,
  home,
  calibration,
  context,
  camera: initialCamera,
  microphone,
}: Partial<ReturnType<typeof requestPracticeMedia>> & {
  language: Language
  exit: AbortSignal
  finish: () => void
  home: () => void
  calibration: boolean
}) {
  const [camera, setCamera] = useState(initialCamera)
  const [needsAudioGesture, setNeedsAudioGesture] = useState(!context)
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
  const [detected, setDetected] = useState<Language>('unknown')
  const code = language === 'unknown' ? detected : language
  const { guardrails } = useStore(preferences)
  const { status } = useStore(noteScan)
  useLayoutEffect(() => {
    session.setState(current => updatePlan(current, guardrails))
  }, [guardrails])
  const previous = useRef(s)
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
  const [replays, setReplays] = useState(0)
  const sideKey = [s.index, pose?.slug, s.side, replays].join('-')
  useLayoutEffect(() => setFeedback(undefined), [sideKey, guardrails])
  if (driftSide.current !== sideKey) {
    driftSide.current = sideKey
    drift.current = freshDrift()
  }
  drift.current = trackDrift(
    drift.current,
    feedback?.score == null ? null : feedback.primaryCueKey,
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
  const currentBeatRef = useRef(currentBeat)
  currentBeatRef.current = currentBeat
  const ending = useRef(false)
  function end() {
    if (ending.current) return
    ending.current = true
    void Promise.race([
      voice.eventCue('session_complete'),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]).finally(finish)
  }
  const voice = useVoice(
    language,
    pose?.name,
    (action) => {
      if (action === 'stop') end()
      if (action === 'flip') session.setState(flip)
      if (action === 'skip' || action === 'next') session.setState(advance)
      if (action === 'pause' || action === 'resume')
        session.setState({ paused: action === 'pause', last: null })
      if (action === 'repeat') {
        setReplays(count => count + 1)
        session.setState(repeat)
      }
      if (action === 'hold longer') session.setState(extendHold)
      if (action === 'easier') session.setState(makeEasier)
    },
    s.paused,
    {
      exit,
      cue: feedback?.primaryCueKey ?? null,
      score: feedback?.score ?? null,
      guardrails,
      enabled: !cal,
      demo,
      partial: feedback?.partial,
      side: sideKey,
      locked: s.locked,
      detected,
      onDetectedLanguage: setDetected,
      guided: pose
        ? {
            beat: currentBeat,
            snapshot: () =>
              snapshot(session.getState(), currentBeatRef.current, {
                cue: feedbackRef.current?.primaryCueKey ?? null,
                score: feedbackRef.current?.score ?? null,
                guardrails: preferences.getState().guardrails,
                framing: demo ? 'preview' : framingRef.current,
                partial: feedbackRef.current?.partial,
                language: code,
              }),
            ...guidedLines(pose.slug, code, guardrails, s.side),
          }
        : undefined,
    },
    context,
    microphone,
  )
  // Don't leave a pose while a question is being captured or answered.
  useLayoutEffect(() => {
    session.setState({ last: null })
  }, [voice.inTurn])
  useEffect(() => {
    if (!pose) {
      end()
      return
    }
    const before = previous.current
    previous.current = s
    if (switchedAutomatically(before, s)) void voice.eventCue('switch_sides')
    if (!demo || s.paused || voice.inTurn) return
    const id = setInterval(
      () => session.setState(current => tickPreview(current, performance.now())),
      100,
    )
    return () => clearInterval(id)
  }, [demo, s.paused, pose, s.index, s.side, voice.inTurn])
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
  const cue = currentBeat.text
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
  const label = voiceLabel[voice.state] ?? voice.state
  const heard = voice.transcript
  const answer = voice.reply?.caption_text
  // Dialogue view while thinking, while a reply is showing, or while the
  // user is mid-question. Plain listening keeps the calm guided cue visible.
  const inDialogue =
    voice.state === 'Thinking' ||
    !!voice.reply ||
    (voice.dialogue && !!voice.transcript && voice.state !== 'Listening')
  return (
    <section className={'studio ' + (cal ? 'cal' : '')}>
      {cal ? (
        <>
          <h1>
            Step into <em>view.</em>
          </h1>
          <p>
            Keep your head and shoulders in view. Practice starts when you’re in frame.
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
        </>
      )}
      {status && <small className="scan-status" role="status">{status}</small>}
      {s.adaptationReason && (
        <div className="swap-note" role="status">
          {cal && <Badges />} Raised Arms → Five-Pointed Star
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
                    <img
                      alt=""
                      src={'/poses/' + poses[id].slug + '.jpg'}
                      style={{ transform: shouldFlipDemo(poses[id], i ? 'RIGHT' : s.side) ? 'scaleX(-1)' : 'none' }}
                    />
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
            inTurn={voice.inTurn}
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
            <video
              key={sideKey}
              autoPlay={!s.paused}
              loop
              muted
              playsInline
              poster={'/poses/' + pose.slug + '.jpg'}
              src={'/poses/' + pose.slug + '.mp4'}
              style={{
                transform: shouldFlipDemo(pose, s.side) ? 'scaleX(-1)' : 'none',
              }}
              ref={(el) => {
                if (el) {
                  if (s.paused) el.pause()
                  else if (el.paused) void el.play().catch(() => {})
                }
              }}
            />
          </div>
        )}
        {!cal && !demo && (
          <button
            className="swap"
            onClick={() => setSwapped(!swapped)}
            aria-label={
              swapped ? 'Show my camera big' : 'Show the 3D guide big'
            }
          >
            <ArrowLeftRight />
          </button>
        )}
        {!cal && (
          <div className="metrics">
            <div
              className="hold-ring"
              style={{
                background:
                  'conic-gradient(var(--sage) ' +
                  (100 * remaining) / targetMs(s) +
                  '%,#e8ddd1 0)',
              }}
            >
              <div>
                {Math.ceil(remaining / 1000)}s
                <small>{s.paused || (!demo && feedback?.score == null) ? 'Paused' : 'Hold'}</small>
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
              voice.state.toLowerCase() +
              (inDialogue ? ' voice-bar--dialogue' : ' voice-bar--guided')
            }
            data-mode={inDialogue ? 'dialogue' : 'guided'}
          >
            <button
              className="orb"
              data-state={voice.state}
              data-mic
              onClick={voice.talk}
              aria-pressed={voice.micOn}
              aria-keyshortcuts="Space"
              aria-label="Toggle microphone or interrupt coach"
            >
              <span className="orb-core">
                {voice.state === 'Coaching' ? <AudioLines /> : <Mic />}
              </span>
              <span className="orb-label">{label}</span>
              <span className="space-hint">
                {voice.state === 'Listening' ? 'Space to mute' :
                  voice.state === 'Coaching' ? 'Space to interrupt' : 'Tap or press Space'}
              </span>
            </button>
            <div className="voice-text" aria-live="polite">
              {inDialogue ? (
                <small className={'mode-pill dialogue-pill state-' + voice.state.toLowerCase()}>
                  {voice.state === 'Thinking'
                    ? 'Thinking…'
                    : voice.state === 'Listening'
                      ? 'Listening…'
                      : 'Coach'}
                </small>
              ) : (
                <small className={'mode-pill phase-pill phase-' + currentBeat.phase}>
                  {currentBeat.pill}
                </small>
              )}
              {inDialogue && heard && (
                <small className="heard">
                  <b>You:</b> {heard}
                </small>
              )}
              <span
                lang={!inDialogue && code !== 'unknown' ? code : undefined}
                className={'coach-line' + (inDialogue && answer ? ' is-reply' : ' is-cue')}
              >
                {inDialogue
                  ? answer
                    ? answer
                    : voice.state === 'Thinking'
                      ? 'Thinking…'
                      : heard || 'I’m listening. Ask me anything.'
                  : cue}
              </span>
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
              onClick={() =>
                session.setState({ paused: !s.paused, last: null })
              }
            >
              {s.paused ? <Play /> : <Pause />}
              {s.paused ? 'Resume' : 'Pause'}
            </button>
            <button
              disabled={
                !pose.activeScreenSide ||
                (s.practice?.[s.side === 'RIGHT' ? 'LEFT' : 'RIGHT'] ?? 0) >=
                  targetMs(s, s.side === 'RIGHT' ? 'LEFT' : 'RIGHT')
              }
              onClick={() => session.setState(flip)}
            >
              <FlipHorizontal2 />
              Flip side
            </button>
            <button onClick={() => session.setState(advance(s))}>
              <SkipForward />
              Next pose
            </button>
            <button onClick={end}>
              <Square />
              End session
            </button>
          </div>
        </>
      )}
    </section>
  )
}
function summary(s: ReturnType<typeof initial>): RecapSummary {
  return {
    simulated: s.simulated,
    stats: recapStats(s),
    date: new Date().toLocaleDateString('en-IN', {
      day: 'numeric', month: 'long', year: 'numeric',
    }),
  }
}
function Recap({ home, result }: { home: () => void; result?: RecapSummary }) {
  const [error, setError] = useState(false)
  if (!result) return (
    <section className="recap">
      <h1>No practice to recap yet.</h1>
      <button className="pill" onClick={home}>Back to practice <ArrowRight /></button>
    </section>
  )
  const { simulated, stats, date } = result
  const subtitle =
    (simulated ? 'Guided preview · Camera off · ' : '') + date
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
  const [media, setMedia] = useState<ReturnType<typeof requestPracticeMedia>>()
  const [page, setPage] = useState(navigation.current)
  const { screen, exit } = page
  const [language, setLanguage] = useState<Language>('unknown')
  const { home } = navigation
  useLayoutEffect(() => navigation.listen(next => {
    setMedia(undefined)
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
    const next = navigation.finish(page, summary(session.getState()))
    if (!next) return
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
          <Home start={start} language={language} />
        ) : screen === 'recap' ? (
          <Recap home={home} result={page.summary ?? exampleRecap} />
        ) : (
          <Practice
            {...media}
            exit={exit}
            language={language}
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
