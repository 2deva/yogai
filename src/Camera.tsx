import { preferences } from './engine/guardrails'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { loadPose, track } from './vision/mediapipePose'
import {
  detectFraming,
  evaluatePose,
  visible,
  type Framing,
} from './engine/poseEvaluator'
import { gestureDetector, session, tick } from './engine/sessionMachine'
import { projectCover } from './engine/mirrorMath'
import { poses } from './catalog'
const edges = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
]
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
async function openCamera() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: cameraConstraints(),
      audio: false,
    })
  } catch (e) {
    // Some browsers reject size/aspect constraints outright; fall back to defaults.
    if (e instanceof DOMException && e.name === 'NotAllowedError') throw e
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user' },
      audio: false,
    })
  }
}
export function Camera(props: {
  calibrate: boolean
  ready: () => void
  barge: () => void
  feedback: (r: ReturnType<typeof evaluatePose>) => void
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
  // Actual stream aspect (width / height). The visible camera card (.camframe)
  // is sized to exactly this ratio, so the feed fills it edge to edge and the
  // skeleton canvas shares the identical box.
  const [aspect, setAspect] = useState<number>()
  useEffect(() => {
    let dead = false,
      stream: MediaStream | undefined,
      stop: (() => void) | undefined,
      start: number | undefined,
      wasPortrait = portrait(),
      switching = false,
      lastFraming: Framing | undefined
    const v = video.current!,
      c = canvas.current!,
      ctx = c.getContext('2d')!,
      gesture = gestureDetector()
    function unavailable() {
      if (dead) return
      dead = true
      stop?.()
      stop = undefined
      stream?.getTracks().forEach((t) => t.stop())
      v.srcObject = null
      setStatus('Camera unavailable')
      setError(true)
    }
    // Keep the skeleton overlay pixel-accurate after rotation/resizing: the
    // canvas backing store is resized to its CSS box and redrawn via projectContain.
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
        const next = await openCamera()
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
    async function init() {
      stream = await openCamera()
      if (dead) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      stream
        .getVideoTracks()
        .forEach((t) => t.addEventListener('ended', unavailable))
      v.srcObject = stream
      await v.play()
      if (dead) return
      const model = await loadPose()
      if (dead) {
        model.close()
        return
      }
      setStatus('')
      stop = track(v, model, (raw, p, world, now) => {
        const s = session.getState(),
          pose = poses[s.ids[s.index]]
        if (!pose || dead) return
        const cal = latest.current.calibrate
        const framing = detectFraming(raw)
        if (framing !== lastFraming) {
          lastFraming = framing
          latest.current.framing?.(framing)
        }
        const framed = framing !== 'none'
        const raised =
          framed &&
          visible(raw[16]) &&
          raw[16].y > 0 &&
          raw[16].x > 0 &&
          p[16].y < p[12].y &&
          p[16].x < (p[11].x + p[12].x) / 2
        const result = {
          ...evaluatePose(
            pose.slug,
            framed ? p : [],
            s.side,
            world,
            preferences.getState().guardrails,
            framing,
          ),
          framing,
        }
        if (cal) {
          start = raised ? (start ?? now) : undefined
          const elapsed = start === undefined ? 0 : now - start
          setStatus(
            raised
              ? 'Hold for ' + Math.max(0, Math.ceil(3 - elapsed / 1000)) + 's'
              : framed
                ? 'Lift your right wrist above your shoulder'
                : 'Step back slightly so your shoulders are in view',
          )
          if (elapsed >= 3000) {
            setStatus('')
            latest.current.ready()
          }
        } else if (!s.paused) {
          if (gesture(p, now)) latest.current.barge()
          latest.current.feedback(result)
          session.setState(tick(s, now, result.score))
        }
        const { W, H } = resizeCanvas()
        ctx.clearRect(0, 0, W, H)
        ctx.lineWidth = 3
        const points = raw.map((q) =>
          projectCover(q, v.videoWidth, v.videoHeight, W, H),
        )
        for (const [i, j] of edges) {
          if (!visible(raw[i]) || !visible(raw[j])) continue
          ctx.strokeStyle = cal
            ? raised && j === 16
              ? '#91ffad'
              : 'white'
            : result.jointFeedback.some(
                  (r) => r.ok === false && r.ids.includes(j),
                )
              ? '#fb8153'
              : '#98dbac'
          ctx.beginPath()
          ctx.moveTo(points[i].x, points[i].y)
          ctx.lineTo(points[j].x, points[j].y)
          ctx.stroke()
          ctx.fillStyle = ctx.strokeStyle
          ctx.beginPath()
          ctx.arc(
            points[j].x,
            points[j].y,
            cal && j === 16 ? 11 : 4,
            0,
            Math.PI * 2,
          )
          ctx.fill()
        }
      })
    }
    init().catch(unavailable)
    return () => {
      dead = true
      window.removeEventListener('resize', reorient)
      window.removeEventListener('orientationchange', reorient)
      v.removeEventListener('loadedmetadata', syncAspect)
      v.removeEventListener('resize', syncAspect)
      stop?.()
      stream?.getTracks().forEach((t) => t.stop())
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
      <div
        hidden={error}
        className="camframe"
        style={
          {
            '--cam-ar': aspect ?? (portrait() ? 9 / 16 : 4 / 3),
          } as CSSProperties
        }
      >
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
          <div className="camstatus">
            {status}
          </div>
        )}
      </div>
      {status && error && (
        <div className="camstatus">
          {status}
          {!props.calibrate && (
            <button onClick={props.bypass}>Use demo mode</button>
          )}
        </div>
      )}
    </div>
  )
}
