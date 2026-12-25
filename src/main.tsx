import { preferences } from './engine/guardrails'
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
import { breath, languages, poses, type Language } from './catalog'
import { Lotus } from './Art'
import { Home } from './Home'
import { Camera } from './Camera'
import { useVoice } from './voice/useVoice'
import { shouldFlipDemo } from './engine/mirrorMath'
import {
  session,
  initial,
  advance,
  flip,
  tick,
  repeat,
  extendHold,
  makeEasier,
  targetMs,
  remainingMs,
} from './engine/sessionMachine'
import { legPoses, type Framing, type evaluatePose } from './engine/poseEvaluator'
import {
  beat as coachingBeat,
  freshDrift,
  snapshot,
  trackDrift,
} from './engine/coaching'
import { cueKeyFor } from './voice/cues'
import { shareCard } from './shareCard'
import './style.css'
const query = new URLSearchParams(location.search)
const direct = query.get('screen'),
  demoLink = direct === 'session' || query.get('demo') === '1'
const sample = [3, 6, 7, 4, 0]
session.setState(initial(sample, demoLink))
if (direct === 'recap')
  session.setState({
    simulated: true,
    completed: 5,
    total: 240000,
    samples: 1,
    points: 94,
  })
type Screen = 'home' | 'calibration' | 'session' | 'recap'
function Practice({
  language,
  finish,
  home,
  calibration,
  context,
}: {
  context?: AudioContext
  language: Language
  finish: () => void
  home: () => void
  calibration: boolean
}) {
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
  const { guardrails } = useStore(preferences)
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
  const sideKey = s.index + '-' + s.side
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
    score: demo ? 100 : (feedback?.score ?? null),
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
      if (action === 'repeat') session.setState(repeat)
      if (action === 'hold longer') session.setState(extendHold)
      if (action === 'easier') session.setState(makeEasier)
    },
    s.paused,
    {
      cue: feedback?.primaryCueKey ?? null,
      score: feedback?.score ?? null,
      guardrails,
      enabled: !cal && !demo,
      side: s.index + '-' + s.side,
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
                framing: framingRef.current,
              }),
            setup: pose.setup,
            breath: pose.breath,
            release: pose.release,
            modification: pose.modification,
          }
        : undefined,
    },
    context,
  )
  useEffect(() => {
    if (!pose) {
      end()
      return
    }
    const before = previous.current
    previous.current = s
    if (s.completed > before.completed) void voice.eventCue('pose_complete')
    else if (
      s.index === before.index &&
      s.side !== before.side &&
      s.held[before.side] >= 0 &&
      (before.practice?.[before.side] ?? 0) >= targetMs(before, before.side)
    )
      void voice.eventCue('switch_sides')
    if (!demo || s.paused) return
    const id = setInterval(
      () =>
        session.setState((current) => tick(current, performance.now(), 100)),
      100,
    )
    return () => clearInterval(id)
  }, [demo, s.paused, pose, s.index, s.side])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.code === 'Space' &&
        !(e.target instanceof HTMLButtonElement) &&
        !cal
      ) {
        e.preventDefault()
        void voice.talk()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  if (!pose) return null
  const bypass = () => {
    voice.unlock()
    session.setState({ simulated: true })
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
    Idle: 'Tap to talk',
    Listening: 'Listening…',
    Thinking: 'Thinking…',
    Coaching: 'Speaking…',
    'Gesture-Barge-In': 'Listening…',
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
            Raise your <em>right hand.</em>
          </h1>
          <p>
            Stand close or far — head and shoulders in view is enough — then
            hold for 3 seconds.
          </p>
        </>
      ) : (
        <>
          <div className="eyebrow">
            {demo ? 'Demo mode' : 'Live practice'} · Pose {s.index + 1} of{' '}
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
      <div
        ref={stageRef}
        className={
          'stage' + (swapped ? ' swapped' : '') + (closeUp ? ' closeup' : '')
        }
      >
        {demo ? (
          <div className="camera placeholder">
            <div className="placeholder-card">
            <CameraOff size={30} strokeWidth={1.4} />
            Demo mode · camera off
            <button
              className="pill"
              onClick={() => {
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
            calibrate={cal}
            ready={() => {
              if (s.simulated)
                session.setState({
                  ...initial(s.ids),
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
              key={pose.slug}
              autoPlay={!s.paused}
              onLoadedMetadata={({ currentTarget }) => {
                // Open on the held pose, then loop the entire demonstration.
                if (Number.isFinite(currentTarget.duration))
                  currentTarget.currentTime = currentTarget.duration / 2
              }}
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
                {Math.ceil(remaining / 1000)}s<small>Hold</small>
              </div>
            </div>
            <div>
              <strong>{demo ? '100' : (feedback?.score ?? '–')}%</strong>
              <small>{demo ? 'Simulated alignment' : 'Alignment'}</small>
            </div>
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
            Use demo mode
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
              onClick={voice.talk}
              aria-label="Tap to speak or interrupt coach"
            >
              <span className="orb-core">
                {voice.state === 'Coaching' ? <AudioLines /> : <Mic />}
              </span>
              <span className="orb-label">{label}</span>
            </button>
            <div className="voice-text" aria-live="polite">
              {inDialogue ? (
                <small className={'mode-pill dialogue-pill state-' + voice.state.toLowerCase()}>
                  {voice.state === 'Thinking'
                    ? 'Thinking…'
                    : voice.state === 'Listening' || voice.state === 'Gesture-Barge-In'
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
              <span className={'coach-line' + (inDialogue && answer ? ' is-reply' : ' is-cue')}>
                {inDialogue
                  ? answer
                    ? answer
                    : voice.state === 'Thinking'
                      ? 'Thinking…'
                      : heard || 'I’m listening. Ask me anything.'
                  : voice.message
                    ? voice.message
                    : cue}
              </span>
            </div>
          </div>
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
function Recap({ home }: { home: () => void }) {
  const s = session.getState()
  const ms = s.total
  const [error, setError] = useState(false)
  const subtitle =
    (s.simulated ? 'Demo · Simulated results · ' : '') +
    new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    })
  const stats = [
    [String(s.completed), 'Poses completed'],
    [
      Math.floor(ms / 60000) + 'm ' + (Math.floor(ms / 1000) % 60) + 's',
      'Hold time',
    ],
    [s.samples ? Math.round(s.points / s.samples) + '%' : '—', 'Alignment'],
  ]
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
        Practice <em>complete.</em>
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
            void shareCard(subtitle, stats).catch(() => setError(true))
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
  const [context, setContext] = useState<AudioContext>()
  const [screen, setScreen] = useState<Screen>(
    demoLink
      ? 'session'
      : direct === 'calibration' || direct === 'recap'
        ? direct
        : 'home',
  )
  const [language, setLanguage] = useState<Language>('unknown')
  const home = () => {
    history.replaceState(null, '', location.pathname)
    setScreen('home')
  }
  function start(ids: number[], demo = false) {
    if (window.AudioContext) {
      const audio = new AudioContext()
      void audio.resume().catch(() => {})
      setContext(audio)
    }
    session.setState(initial(ids, demo))
    setScreen(demo ? 'session' : 'calibration')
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
                className="pill primary"
                onClick={() => start(sample, true)}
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
          <Recap home={home} />
        ) : (
          <Practice
            context={context}
            language={language}
            home={home}
            finish={() => setScreen('recap')}
            calibration={screen === 'calibration'}
          />
        )}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
