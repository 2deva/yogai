import { useLayoutEffect, useRef } from 'react'
import type { poses } from './catalog'
import type { LifecyclePhase } from './engine/conductor'
import { shouldFlipDemo, type Side } from './engine/mirrorMath'

export function syncInstructorVideo(
  video: Pick<HTMLVideoElement, 'currentTime' | 'paused' | 'pause' | 'play'>,
  phase: LifecyclePhase,
  previous: LifecyclePhase | undefined,
  paused: boolean,
) {
  // Enter each demonstration once, even if dialogue interrupts the intro.
  if (phase === 'intro' && previous !== 'intro') video.currentTime = 0
  if (paused || (phase !== 'intro' && phase !== 'active')) video.pause()
  else if (video.paused) void video.play().catch(() => {})
}

export function InstructorVideo({ pose, side, phase, paused }: {
  pose: (typeof poses)[number]
  side: Side
  phase: LifecyclePhase
  paused: boolean
}) {
  const video = useRef<HTMLVideoElement>(null)
  const previous = useRef<LifecyclePhase | undefined>(undefined)
  useLayoutEffect(() => {
    syncInstructorVideo(video.current!, phase, previous.current, paused)
    previous.current = phase
  }, [phase, paused])
  return (
    <video
      ref={video}
      loop
      muted
      playsInline
      poster={'/poses/' + pose.slug + '.jpg'}
      src={'/poses/' + pose.slug + '.mp4'}
      style={{ transform: shouldFlipDemo(pose, side) ? 'scaleX(-1)' : 'none' }}
    />
  )
}
