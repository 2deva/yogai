import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { loadPose, track } from './vision/mediapipePose'
import {
  inspectFraming,
  evaluatePoseFrame,
  maskOutsideFrame,
  visible,
  type Framing,
  type Point,
} from './engine/poseEvaluator'
import { guideTracker, type Guide } from './engine/angleGuide'
import { failingEdges, skeletonEdges } from './engine/skeleton'
import { canPractice, gestureDetector, session, tick } from './engine/sessionMachine'
import { seatedLeanTracker } from './engine/seatedLean'
import { projectCover } from './engine/mirrorMath'
import { poses } from './catalog'
import { releaseOnExit } from './practiceHistory'

// Draw over the skeleton in CSS pixels. The shared parent mirrors both layers.
function drawGuide(ctx: CanvasRenderingContext2D, targets: Guide[], w: number, h: number) {
  const stroke = Math.max(4, Math.min(w, h) * 0.011)
  ctx.save()
  ctx.lineCap = 'round'
  for (const target of targets) {
    const { to, opacity } = target
    ctx.globalAlpha = opacity
    ctx.beginPath()
    if (target.kind === 'ring') {
      ctx.arc(to.x, to.y, target.radius, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255, 203, 125, .34)'
      ctx.fill()
    } else {
      ctx.moveTo(target.from.x, target.from.y)
      ctx.lineTo(to.x, to.y)
    }
    ctx.setLineDash([stroke * 2.2, stroke * 2])
    ctx.strokeStyle = '#fff9eb'
    ctx.lineWidth = stroke * 1.8
    ctx.stroke()
    ctx.strokeStyle = '#ca4b1b'
    ctx.lineWidth = stroke
    ctx.stroke()
    ctx.setLineDash([])
    if (target.kind !== 'reference') {
      ctx.beginPath()
      ctx.arc(to.x, to.y, stroke, 0, Math.PI * 2)
      ctx.fillStyle = '#ca4b1b'
      ctx.fill()
      ctx.strokeStyle = '#fff9eb'
      ctx.lineWidth = stroke * 0.45
      ctx.stroke()
    }
  }
  ctx.restore()
}

const portrait = () => window.innerHeight > window.innerWidth
// Orientation-aware framing. Laptop webcams are usually 4:3 sensors cropped to
// 16:9, so asking for 4:3 recovers vertical view. Phones held upright get the
// tall portrait view, which fits a standing body from much closer.
export function cameraConstraints(isPortrait = portrait()): MediaTrackConstraints {
  return isPortrait
    ? {
        facingMode: 'user',
        width: { ideal: 720 },
        height: { ideal: 1280 },
        aspectRatio: { ideal: 9 / 16 },
      }
    : {
        facingMode: 'user',
        width: { ideal: 960 },
        height: { ideal: 720 },
        aspectRatio: { ideal: 4 / 3 },
      }
}
async function openCamera(exit?: AbortSignal) {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: cameraConstraints(),
      audio: false,
    })
  } catch (e) {
    // Some browsers reject size/aspect constraints outright; fall back to defaults.
    if (exit?.aborted || (e instanceof DOMException && e.name === 'NotAllowedError')) throw e
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user' },
      audio: false,
    })
  }
}
// Begin the permission request directly in the Start gesture. A denial is a
// recoverable result, even if it arrives before the camera component mounts.
export const requestCamera = (exit?: AbortSignal) => openCamera(exit).catch(() => null)

export function stableFraming() {
  let start: number | undefined
  let last = -Infinity
  return (framing: Framing, now: number, centered = true) => {
    if (framing === 'none' || now - last > 300) start = undefined
    last = now
    if (framing === 'none') return false
    start ??= now
    return centered && now - start >= 500
  }
}

// Normalize to the visible crop, so the overlay, gesture detector and pose
// checks agree even when CSS covers a box with a different aspect ratio.
export function cameraFrame(raw: Point[], w: number, h: number, W: number, H: number) {
  if (!W || !H || !w || !h) return []
  const projected = raw.map((q) => {
    const point = projectCover(q, w, h, W, H)
    return { ...q, x: point.x / W, y: point.y / H }
  })
  return maskOutsideFrame(projected)
}

export function Camera(props: {
  exit: AbortSignal
  camera?: Promise<MediaStream | null>
  calibrate: boolean
  sitTall: string
  spokenCue?: string | null
  ready: () => void
  barge: () => void
  feedback: (r: ReturnType<typeof evaluatePoseFrame>['result'] | undefined) => void
  bypass: () => void
  framing?: (f: Framing) => void
  pill?: ReactNode
}) {
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    latest = useRef(props)
  latest.current = props
  const [status, setStatus] = useState('Connecting camera…'),
    [error, setError] = useState(false)
  // Keep the video and tracking canvas at the capture aspect, including after rotation.
  const [aspect, setAspect] = useState<number>()
  useEffect(() => {
    let dead = false,
      stream: MediaStream | undefined,
      stop: (() => void) | undefined,
      model: Awaited<ReturnType<typeof loadPose>> | undefined,
      wasPortrait = portrait(),
      switching = false,
      lastFraming: Framing | undefined
    const v = video.current!,
      c = canvas.current!,
      ctx = c.getContext('2d')!,
      gesture = gestureDetector(),
      lean = seatedLeanTracker(),
      guide = guideTracker(),
      stable = stableFraming()
    function release() {
      if (dead) return
      dead = true
      stop?.()
      stop = undefined
      model?.close()
      model = undefined
      stream?.getTracks().forEach((t) => t.stop())
      v.srcObject = null
    }
    function unavailable() {
      if (dead) return
      release()
      latest.current.framing?.('none')
      latest.current.feedback(undefined)
      if (!latest.current.calibrate)
        session.setState(current => tick(current, performance.now(), null))
      setStatus('Camera unavailable')
      setError(true)
    }
    // Keep the skeleton overlay pixel-accurate after rotation/resizing: the
    // canvas backing store is resized to its CSS box and redrawn via projectCover.
    function syncAspect() {
      if (v.videoWidth && v.videoHeight)
        setAspect(v.videoWidth / v.videoHeight)
    }
    v.addEventListener('loadedmetadata', syncAspect)
    v.addEventListener('resize', syncAspect)
    function resizeCanvas() {
      const W = c.clientWidth,
        H = c.clientHeight,
        d = devicePixelRatio
      if (c.width !== Math.round(W * d) || c.height !== Math.round(H * d)) {
        c.width = Math.round(W * d)
        c.height = Math.round(H * d)
      }
      ctx.setTransform(d, 0, 0, d, 0, 0)
      return { W, H }
    }
    async function reorient() {
      resizeCanvas()
      if (dead || switching || portrait() === wasPortrait || !stream) return
      switching = true
      wasPortrait = portrait()
      try {
        const next = await openCamera(props.exit)
        if (dead) {
          next.getTracks().forEach((t) => t.stop())
          return
        }
        stream.getTracks().forEach((t) => t.stop())
        stream = next
        next
          .getVideoTracks()
          .forEach((t) => t.addEventListener('ended', unavailable))
        v.srcObject = next
        await v.play().catch(() => {})
      } catch {
        /* keep the current stream */
      } finally {
        switching = false
      }
    }
    window.addEventListener('resize', reorient)
    window.addEventListener('orientationchange', reorient)
    async function connect() {
      const camera = await (latest.current.camera ?? requestCamera(props.exit))
      if (!camera) throw Error('Camera unavailable')
      if (dead) {
        camera.getTracks().forEach((t) => t.stop())
        return
      }
      stream = camera
      stream
        .getVideoTracks()
        .forEach((t) => t.addEventListener('ended', unavailable))
      v.srcObject = stream
      await v.play()
    }
    async function init() {
      await Promise.all([
        connect(),
        loadPose().then((loaded) => {
          if (dead) loaded.close()
          else model = loaded
        }),
      ])
      if (dead || !model) return
      setStatus('')
      const visibleFrame = (landmarks: Point[]) =>
        cameraFrame(landmarks, v.videoWidth, v.videoHeight, c.clientWidth, c.clientHeight)
      stop = track(v, model, (raw, world, now) => {
        const s = session.getState(),
          pose = poses[s.ids[s.index]]
        if (!pose || dead) return
        const { W, H } = resizeCanvas()
        const points = raw.map((q) => ({ ...q, x: q.x * W, y: q.y * H }))
        const cal = latest.current.calibrate
        const { framing, prompt } = inspectFraming(raw)
        if (framing !== lastFraming) {
          lastFraming = framing
          latest.current.framing?.(framing)
        }
        const frame = evaluatePoseFrame(
          pose.slug,
          framing === 'none' ? [] : raw,
          s.side,
          world,
          s.comfort,
          framing,
          {
            aspectRatio: W / H, easier: s.easier,
            // The card can resize between calibration and practice while
            // the camera itself keeps the same reference frame.
            observation: { lean, now, entry: s.lifecycle.entry, cameraAspect: v.videoWidth / v.videoHeight },
          },
        )
        const { result } = frame
        if (cal) {
          const recenter = pose.slug.startsWith('seated-') && lean.restingSlope === undefined &&
            s.ids.some(id => poses[id].slug === 'seated-side-stretch')
          if (stable(framing, now, !recenter)) {
            setStatus('')
            latest.current.feedback(result)
            latest.current.ready()
          } else {
            setStatus(prompt || (recenter ? latest.current.sitTall : 'Checking framing…'))
          }
        } else if (!s.paused) {
          // During practice the voice bar handles framing in the selected language.
          if (gesture(framing === 'none' ? [] : points, now, pose.slug.startsWith('seated-')))
            latest.current.barge()
          latest.current.feedback(result)
          // A barge-in may have locked the clock during this very frame.
          session.setState(current => tick(current, now, result.score, result.partial, result.primaryCueKey))
        }
        ctx.clearRect(0, 0, W, H)
        const size = Math.min(W, H)
        const dot = Math.max(5, size * 0.0095)
        const off = failingEdges(frame.checks, result.side)
        ctx.lineWidth = Math.max(4.5, size * 0.0085)
        ctx.lineCap = 'round'
        for (const edge of skeletonEdges) {
          const [i, j] = edge
          if (!visible(raw[i]) || !visible(raw[j])) continue
          ctx.strokeStyle = cal ? 'white' : off.has(edge) ? '#fb8153' : '#98dbac'
          ctx.beginPath()
          ctx.moveTo(points[i].x, points[i].y)
          ctx.lineTo(points[j].x, points[j].y)
          ctx.stroke()
          ctx.fillStyle = ctx.strokeStyle
          ctx.beginPath()
          ctx.arc(points[j].x, points[j].y, dot, 0, Math.PI * 2)
          ctx.fill()
        }
        const active = !cal && canPractice(session.getState())
        const entry = [s.lifecycle.entry, s.easier, ...s.comfort.guardrails].join('/')
        // A playing line can outlast the steady cue in the session. If the
        // student fixes it mid-sentence, wait to point out the next issue.
        const { spokenCue } = latest.current
        const matchesSpeech = !spokenCue || !result.primaryCueKey ||
          frame.checks.some(r => r.ok === false && r.cue === spokenCue)
        const targets = guide(active && matchesSpeech ? frame : undefined, points, W, H, now, entry,
          spokenCue ?? s.formDrift.steady)
        if (targets.length) drawGuide(ctx, targets, W, H)
      }, visibleFrame)
      // From here the track cleanup owns and closes the model.
      model = undefined
    }
    init().catch(unavailable)
    const unsubscribe = releaseOnExit(props.exit, release)
    return () => {
      unsubscribe()
      window.removeEventListener('resize', reorient)
      window.removeEventListener('orientationchange', reorient)
      v.removeEventListener('loadedmetadata', syncAspect)
      v.removeEventListener('resize', syncAspect)
    }
  }, [])
  return (
    <div
      className="camera"
      style={
        {
          '--cam-ar': aspect ?? (portrait() ? 9 / 16 : 4 / 3),
        } as CSSProperties
      }
    >
      <div hidden={error} className="camframe">
        <div className="cammirror">
          <video
            ref={video}
            autoPlay
            muted
            playsInline
            className="camvideo"
          />
          <canvas ref={canvas} className="camcanvas" />
        </div>
        {props.pill}
        {status && !error && (
          <div className="camstatus" role="status">
            {status}
          </div>
        )}
      </div>
      {status && error && (
        <div className="camstatus">
          {status}
          {!props.calibrate && (
            <button onClick={props.bypass}>Guided preview</button>
          )}
        </div>
      )}
    </div>
  )
}
