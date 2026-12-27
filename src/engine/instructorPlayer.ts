import type { Language, poses, Slug } from '../catalog'
import { comfortMode, modifiesArms, type ComfortMode } from './comfort'
import { guidedLines } from './guidedLines'
import { poseTiming } from '../poseTimings'
import type { LifecyclePhase } from './conductor'
import { shouldFlipDemo, type Side } from './mirrorMath'

type Pose = (typeof poses)[number]
export type InstructorState = {
  pose: Pose
  side: Side
  phase: LifecyclePhase
  paused: boolean
  entry: number
  nextPose?: Pose
  reuseClip: boolean
  lineUntil?: number
  comfort?: ComfortMode
  language?: Language
  easier?: boolean
}

// The drawing and spoken setup share the evaluator's variation decision.
export function instructorModification({ pose, side, comfort = comfortMode([]), language = 'unknown', easier }: InstructorState) {
  if (!modifiesArms(pose.slug, comfort, easier)) return
  const lines = guidedLines(pose.slug, language, comfort, side, easier)
  return easier && pose.slug.startsWith('seated-') ? lines.modification : lines.setup
}
export const clipUrl = (slug: Slug) => '/poses/' + slug + '.mp4'
export const mirror = (pose?: Pick<Pose, 'activeScreenSide'>, side: Side = 'RIGHT') =>
  pose && shouldFlipDemo(pose, side) ? 'scaleX(-1)' : 'none'

type Surface = Pick<HTMLVideoElement, 'src' | 'currentTime' | 'seeking' | 'readyState' |
  'playbackRate' | 'paused' | 'ended' | 'play' | 'pause'> & {
    style: Pick<CSSStyleDeclaration, 'transform' | 'opacity' | 'zIndex'>
  }
const FADE_MS = 120
const FRAME = 0.04

function play(video: Surface) {
  if (video.paused) void video.play()?.catch(() => {})
}

// The caller supplies both the media ports and the clock. No timers, browser
// globals or React state are needed to run a sequence of frames in tests.
export class InstructorPlayer {
  active = 0
  private slugs: (Slug | undefined)[]
  private phase?: LifecyclePhase
  private entry?: number
  private fadeStart?: number
  private frozenAt?: number
  private finishingReturn = false

  constructor(private readonly videos: [Surface, Surface], initial: InstructorState) {
    this.slugs = [initial.pose.slug, initial.nextPose?.slug]
  }

  private prime(pose: Pose, side: Side) {
    const slot = 1 - this.active
    const video = this.videos[slot]
    video.style.transform = mirror(pose, side)
    if (this.slugs[slot] !== pose.slug) {
      this.fadeStart = undefined
      video.style.opacity = '0'
      video.src = clipUrl(pose.slug)
      this.slugs[slot] = pose.slug
      // The old readyState can survive until the load algorithm runs.
      return
    }
    if (!video.seeking && video.currentTime > FRAME) {
      // A previously visible clip may be the one after next.
      video.currentTime = 0
    }
    return video
  }

  stop() {
    for (const video of this.videos) video.pause()
  }

  step(state: InstructorState, now: number, mediaTime?: number): 'video' | 'fade' | undefined {
    const { pose, phase, side, entry, reuseClip, nextPose, lineUntil } = state
    const video = this.videos[this.active]
    if (state.paused || phase === 'done') {
      this.frozenAt ??= now
      this.stop()
      return
    }
    if (this.frozenAt !== undefined) {
      if (this.fadeStart !== undefined) this.fadeStart += now - this.frozenAt
      this.frozenAt = undefined
    }

    // A short spoken release may finish a few frames before the visual one.
    // Let the return use the transition's slack, keeping the old layer opaque.
    if (phase === 'transition' && this.phase === 'completing') this.finishingReturn = true
    if (this.finishingReturn && !video.ended && (phase === 'transition' || phase === 'intro')) {
      if (video.seeking || video.readyState < 2) return
      const remaining = poseTiming(this.slugs[this.active]!).duration - video.currentTime
      if (remaining > 0.5 * video.playbackRate) video.playbackRate = Math.min(2, remaining / 0.5)
      play(video)
      return 'video'
    }
    this.finishingReturn = false
    const ahead = phase === 'transition' && !reuseClip && nextPose
    const target = ahead || pose
    const direction = ahead ? 'RIGHT' : side
    if (this.slugs[this.active] !== target.slug) {
      video.pause()
      const standby = this.prime(target, direction)
      // HAVE_CURRENT_DATA guarantees a decoded frame. A seek back to the
      // anchor must also have finished before allowing the layer to appear.
      if (!standby || standby.readyState < 2 || standby.seeking) return
      this.fadeStart ??= now
      const mix = Math.min(1, (now - this.fadeStart) / FADE_MS)
      // Only vary the incoming layer. Fading both reveals the page underneath.
      standby.style.opacity = String(mix)
      if (mix < 1) return 'fade'
      video.style.opacity = '0'
      video.style.zIndex = '1'
      standby.style.zIndex = '0'
      this.active = 1 - this.active
      this.phase = undefined
      this.fadeStart = undefined
      return this.step(state, now)
    }
    if (this.fadeStart !== undefined) {
      // A manual command cancelled a hand-off before it finished.
      this.videos[1 - this.active].style.opacity = '0'
      this.fadeStart = undefined
    }
    if (phase === 'transition') {
      video.pause()
      this.phase = phase
      return
    }
    if (nextPose) this.prime(nextPose, 'RIGHT')
    if (video.seeking || video.readyState < 2) return
    const entering = phase !== this.phase || entry !== this.entry
    const timing = poseTiming(pose.slug)
    if (entering) {
      this.phase = phase
      this.entry = entry
      video.style.transform = mirror(pose, side)
      video.playbackRate = 1
      if (phase === 'intro' || phase === 'settling') {
        if (video.currentTime !== 0) video.currentTime = 0
      } else if (phase === 'active') {
        if (video.currentTime < timing.holdStart || video.currentTime >= timing.holdEnd)
          video.currentTime = timing.holdStart
      } else if (video.currentTime < timing.releaseStart - FRAME) {
        video.currentTime = timing.releaseStart
      }
      mediaTime = video.currentTime
    }
    const time = mediaTime ?? video.currentTime
    if (phase === 'settling' || (phase === 'intro' && time >= timing.enterEnd - FRAME)) {
      video.pause()
      return
    }
    if (phase === 'intro' && lineUntil !== undefined && lineUntil - now > 250) {
      const budget = (lineUntil - now) / 1000
      const rate = Math.min(1.15, Math.max(0.85, (timing.enterEnd - time) / budget))
      if (Math.abs(rate - video.playbackRate) > 0.05) video.playbackRate = rate
    }
    if (phase === 'active' && time >= timing.holdEnd - FRAME) {
      video.currentTime = timing.holdStart
    }
    if (phase === 'completing') {
      if (video.ended) return
      // The natural end of speech is known only after decoding. Budget a
      // little of the 650 ms transition for unusually long return animations.
      if (lineUntil !== undefined && lineUntil > now) {
        const budget = (lineUntil - now) / 1000 + 0.35
        const rate = Math.min(2, Math.max(1, (timing.duration - video.currentTime) / budget))
        if (Math.abs(rate - video.playbackRate) > 0.05) video.playbackRate = rate
      }
    }
    play(video)
    return 'video'
  }
}
