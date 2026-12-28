import { useLayoutEffect, useRef } from 'react'
import { PosePoster } from './ComfortPose'
import { comfortMode, modifiesArms } from './engine/comfort'
import { clipUrl, instructorModification, InstructorPlayer, mirror, type InstructorState, type ModificationProps } from './engine/instructorPlayer'
import { variationReasons } from './engine/guidedLines'

// The collapsed phone instructor is too small to contain readable text.
// Give its instruction a separate row that persists during other feedback.
export function PracticeModification(props: ModificationProps) {
  const language = !props.language || props.language === 'unknown' ? 'en-IN' : props.language
  const [shoulders, easier, back] = variationReasons[language]
  const instruction = instructorModification(props)
  if (!instruction && !(props.comfort?.back && props.pose.slug === 'seated-side-stretch')) return null
  return (
    <div className="comfort-modification" role="status" lang={language}>
      {instruction && <strong>{props.easier ? easier : shoulders}{' '}</strong>}
      {instruction ?? back}
    </div>
  )
}

// One outstanding callback, even when a seek completes in the middle of a
// React update. A timeupdate listener also covers browsers without rAF.
export function connectInstructor(videos: [HTMLVideoElement, HTMLVideoElement], initial: InstructorState) {
  const player = new InstructorPlayer(videos, initial)
  let state = initial
  let cancel: (() => void) | undefined
  function draw(mediaTime?: number) {
    cancel?.()
    cancel = undefined
    const pending = player.step(state, performance.now(), mediaTime)
    if (!pending) return
    const video = videos[player.active]
    if (pending === 'video' && typeof video.requestVideoFrameCallback === 'function') {
      const id = video.requestVideoFrameCallback((_, frame) => draw(frame.mediaTime))
      cancel = () => video.cancelVideoFrameCallback(id)
    } else if (typeof requestAnimationFrame === 'function') {
      const id = requestAnimationFrame(refresh)
      cancel = () => cancelAnimationFrame(id)
    } else if (pending === 'fade') {
      const id = setTimeout(refresh, 16)
      cancel = () => clearTimeout(id)
    }
  }
  function refresh() { draw() }
  const events = ['loadeddata', 'canplay', 'seeked', 'ended']
  if (typeof videos[0].requestVideoFrameCallback !== 'function') events.push('timeupdate')
  for (const video of videos)
    for (const event of events) video.addEventListener(event, refresh)
  return {
    update(next: InstructorState) {
      state = next
      draw()
    },
    close() {
      cancel?.()
      for (const video of videos)
        for (const event of events) video.removeEventListener(event, refresh)
      player.stop()
    },
  }
}

export function InstructorVideo(props: InstructorState) {
  const modification = instructorModification(props)
  const { comfort, language, nextPose, pose, side } = props
  if (modification) return (
    <div className="modified-guide">
      <PosePoster pose={pose} side={side} comfort={comfort ?? comfortMode([])} easier={props.easier} />
      <div className="comfort-modification" role="status">
        <strong>Comfort modification</strong>
        <span lang={language === 'unknown' ? 'en-IN' : language}>{modification}</span>
      </div>
    </div>
  )
  // Discard both buffers on a plan change. Never crossfade into a
  // recording that will be replaced by an illustration on the next entry.
  const standby = nextPose && comfort && modifiesArms(nextPose.slug, comfort) ? undefined : nextPose
  return <RecordedGuide key={String(!!comfort?.shoulders)} {...props} nextPose={standby} />
}

function RecordedGuide(props: InstructorState) {
  // The initial sources and layer styles stay fixed in React. From mount to
  // unmount the player owns the same two elements, including across sides.
  const initial = useRef(props).current
  const first = useRef<HTMLVideoElement>(null)
  const second = useRef<HTMLVideoElement>(null)
  const player = useRef<ReturnType<typeof connectInstructor>>(undefined)
  useLayoutEffect(() => {
    const connection = connectInstructor([first.current!, second.current!], initial)
    player.current = connection
    return connection.close
  }, [initial])
  const { pose, nextPose, phase, side, paused, focusHold, entry, reuseClip, lineUntil, comfort, language } = props
  useLayoutEffect(() => {
    player.current?.update({ pose, nextPose, phase, side, paused, focusHold, entry, reuseClip, lineUntil, comfort, language })
  }, [pose, nextPose, phase, side, paused, focusHold, entry, reuseClip, lineUntil, comfort, language])
  return (
    <>
      <video
        ref={first}
        muted playsInline preload="auto"
        src={clipUrl(initial.pose.slug)}
        style={{ opacity: 1, zIndex: 0, transform: mirror(initial.pose, initial.side) }}
      />
      <video
        ref={second}
        muted playsInline preload="auto"
        src={initial.nextPose ? clipUrl(initial.nextPose.slug) : undefined}
        style={{ opacity: 0, zIndex: 1, transform: mirror(initial.nextPose) }}
      />
    </>
  )
}
