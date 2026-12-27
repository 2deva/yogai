import { existsSync, statSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import manifest from '../public/poses/manifest.json'
import { poses } from '../src/catalog'
import { connectInstructor, InstructorVideo } from '../src/InstructorVideo'
import { clipUrl, InstructorPlayer, type InstructorState } from '../src/engine/instructorPlayer'
import { poseTiming, poseTimings } from '../src/poseTimings'

const initial: InstructorState = {
  pose: poses[0], nextPose: poses[5], side: 'RIGHT', phase: 'settling',
  paused: false, entry: 0, reuseClip: false,
}
class Video extends EventTarget {
  readyState = 4
  time = 0
  paused = true
  seeking = false
  ended = false
  playbackRate = 1
  style: { opacity: string; zIndex: string; transform: string }
  seeks: number[] = []
  constructor(public src: string, hidden = false) {
    super()
    this.style = { opacity: hidden ? '0' : '1', zIndex: hidden ? '1' : '0', transform: '' }
  }
  get currentTime() { return this.time }
  set currentTime(value: number) {
    this.time = value
    this.ended = false
    this.seeks.push(value)
  }
  pause = vi.fn(() => { this.paused = true })
  play = vi.fn(async () => { this.paused = false })
  finish() { this.ended = this.paused = true }
}

function setup(state = initial) {
  const first = new Video(clipUrl(state.pose.slug))
  const second = new Video(clipUrl(state.nextPose!.slug), true)
  const player = new InstructorPlayer([first, second], state)
  const step = (phase: InstructorState['phase'], now: number, rest: Partial<InstructorState> = {}) =>
    player.step({ ...state, phase, ...rest }, now)
  return { first, second, step, player, videos: [first, second] as unknown as [HTMLVideoElement, HTMLVideoElement] }
}

it('parks both buffers at neutral, plays the entry once and waits at its end', () => {
  const { first, second, step } = setup()
  first.time = 6
  step('settling', 0)
  expect(first.currentTime).toBe(0)
  expect(first.play).not.toHaveBeenCalled()
  expect(second.paused).toBe(true)
  expect(second.currentTime).toBe(0)
  expect(second.style.transform).toBe('none')
  step('intro', 2000)
  expect(first.paused).toBe(false)
  first.time = 1
  step('intro', 3000, { paused: true })
  expect(first.paused).toBe(true)
  step('intro', 3700)
  expect(first.currentTime).toBe(1)
  expect(first.play).toHaveBeenCalledTimes(2)
  first.time = poseTimings.mountain.enterEnd
  step('intro', 4700)
  expect(first.paused).toBe(true)
  step('intro', 5000)
  expect(first.seeks).toEqual([0])
})

it('loops only the peak for long holds and survives dialogue, pause and pending seeks', () => {
  const { first, step } = setup()
  const { holdStart, holdEnd } = poseTimings.mountain
  step('active', 0)
  expect(first.currentTime).toBe(holdStart)
  for (let i = 1; i <= 8; i++) {
    first.time = holdEnd - 0.03
    step('active', i * 4000)
    expect(first.currentTime).toBe(holdStart)
    first.seeking = true
    step('active', i * 4000 + 10)
    expect(first.seeks).toHaveLength(i + 1)
    first.seeking = false
  }
  first.time = holdStart + 0.8
  step('active', 33000, { paused: true })
  step('active', 36000, { paused: true })
  expect(first.paused).toBe(true)
  step('active', 40000)
  expect(first.paused).toBe(false)
  expect(first.currentTime).toBe(holdStart + 0.8)
  expect(new Set(first.seeks)).toEqual(new Set([holdStart]))
})

it('holds a steady example during a correction without replaying entry or delaying release', () => {
  const { first, step } = setup()
  const timing = poseTimings.mountain
  step('intro', 0, { focusHold: true })
  expect(first.paused).toBe(false)
  step('active', 4000)
  first.time = timing.holdStart + 1.2
  step('active', 5200, { focusHold: true })
  expect(first.paused).toBe(true)
  step('active', 9200)
  expect(first.paused).toBe(false)
  expect(first.currentTime).toBe(timing.holdStart + 1.2)
  step('active', 11000, { focusHold: true })
  step('completing', 12000, { focusHold: true })
  expect(first.paused).toBe(false)
  expect(first.seeks).toEqual([timing.holdStart, timing.releaseStart])
})

it('plays the release to its end, crossfades for 120 ms and recycles the old layer', () => {
  const { first, second, step, player } = setup()
  first.time = 5
  step('completing', 0)
  expect(first.currentTime).toBe(poseTimings.mountain.releaseStart)
  expect(first.paused).toBe(false)
  first.time = 9.5
  step('completing', 1500, { paused: true })
  step('completing', 2500)
  expect(first.currentTime).toBe(9.5)
  first.finish()
  step('completing', 3000)
  expect(first.paused).toBe(true)
  expect(first.play).toHaveBeenCalledTimes(2)
  step('transition', 3200)
  step('transition', 3260)
  expect(second.style.opacity).toBe('0.5')
  expect(first.style.opacity).toBe('1')
  expect(player.active).toBe(0)
  step('transition', 3320)
  expect(player.active).toBe(1)
  expect(second.style.opacity).toBe('1')
  expect(first.style.opacity).toBe('0')
  expect(second.currentTime).toBe(0)
  expect(second.paused).toBe(true)
  step('intro', 3850, { pose: poses[5], nextPose: poses[8], entry: 1, reuseClip: true })
  expect(second.paused).toBe(false)
  expect(first.src).toBe('/poses/chair.mp4')
  step('done', 3950)
  expect(second.paused).toBe(true)
})

it('leaves the last frame visible if a load or seek finishes after transition', () => {
  const { first, second, step, player } = setup()
  first.finish()
  second.readyState = 1
  step('transition', 0)
  const next = { pose: poses[5], entry: 1, nextPose: poses[8] }
  step('intro', 650, next)
  expect(first.style.opacity).toBe('1')
  expect(second.style.opacity).toBe('0')
  second.seeking = true
  second.readyState = 2
  step('intro', 680, next)
  expect(second.style.opacity).toBe('0')
  second.seeking = false
  step('intro', 700, next)
  step('intro', 760, { ...next, paused: true })
  step('intro', 1760, next)
  expect(second.style.opacity).toBe('0.5')
  step('intro', 1820, next)
  expect(player.active).toBe(1)
  expect(second.paused).toBe(false)
})

it('waits for the end of the return when a very short release line finishes first', () => {
  const { first, second, step, player } = setup()
  step('completing', 0, { lineUntil: 600 })
  expect(first.playbackRate).toBeGreaterThan(1)
  first.time = 9
  step('transition', 600)
  expect(first.paused).toBe(false)
  expect(second.style.opacity).toBe('0')
  first.time = 9.9
  const next = { pose: poses[5], nextPose: poses[9], entry: 1 }
  step('intro', 1250, next)
  expect(first.paused).toBe(false)
  first.finish()
  step('intro', 1300, next)
  step('intro', 1420, next)
  expect(player.active).toBe(1)
  expect(second.paused).toBe(false)
})

it('does not expose the previous standby frame during a manual change of plan', () => {
  const { first, second, step, player } = setup()
  const next = { pose: poses[8], nextPose: poses[0], entry: 1 }
  step('intro', 0, next)
  expect(second.src).toBe('/poses/chair.mp4')
  second.readyState = 0
  step('intro', 120, next)
  expect(first.style.opacity).toBe('1')
  expect(second.style.opacity).toBe('0')
  second.readyState = 2
  step('intro', 250, next)
  step('intro', 370, next)
  expect(player.active).toBe(1)
})

it('restarts and reflects the same clip on a side change without discarding the next pose', () => {
  const { first, second, step, player } = setup({ ...initial, pose: poses[5], nextPose: poses[8], reuseClip: true })
  step('intro', 0)
  expect(first.style.transform).toBe('none')
  first.time = 10
  first.finish()
  step('transition', 100)
  expect(player.active).toBe(0)
  step('intro', 750, { side: 'LEFT', entry: 1 })
  expect(first.style.transform).toBe('scaleX(-1)')
  expect(first.currentTime).toBe(0)
  expect(first.paused).toBe(false)
  expect(second.src).toBe('/poses/chair.mp4')
  expect(second.play).not.toHaveBeenCalled()
  // A manual repeat is a new entry even if the side hasn't changed.
  first.time = 1
  step('intro', 1750, { side: 'LEFT', entry: 2 })
  expect(first.currentTime).toBe(0)
  expect(player.active).toBe(0)
})

it('uses presented media time for the hold cut and cancels frame callbacks on close', () => {
  const { videos, first } = setup()
  let frame!: VideoFrameRequestCallback
  videos[0].requestVideoFrameCallback = vi.fn(cb => { frame = cb; return 7 })
  videos[0].cancelVideoFrameCallback = vi.fn()
  const connection = connectInstructor(videos, initial)
  connection.update({ ...initial, phase: 'active' })
  const { holdEnd } = poseTimings.mountain
  first.time = holdEnd - 0.1
  frame(1000, { mediaTime: holdEnd - 0.02 } as VideoFrameCallbackMetadata)
  expect(first.currentTime).toBe(poseTimings.mountain.holdStart)
  connection.close()
  expect(videos[0].cancelVideoFrameCallback).toHaveBeenCalledWith(7)
  expect(first.paused).toBe(true)
})

it('falls back to timeupdate without video frame callbacks, then removes its listeners', () => {
  const { videos, first } = setup()
  const connection = connectInstructor(videos, initial)
  connection.update({ ...initial, phase: 'active' })
  const pastHold = poseTimings.mountain.holdEnd + 0.01
  first.time = pastHold
  first.dispatchEvent(new Event('timeupdate'))
  expect(first.currentTime).toBe(poseTimings.mountain.holdStart)
  connection.close()
  first.time = pastHold
  first.dispatchEvent(new Event('timeupdate'))
  expect(first.currentTime).toBe(pastHold)
})

it('uses animation frames for a fine-grained fallback and stops scheduling on a clock lock', () => {
  const { videos, first } = setup()
  let frame!: FrameRequestCallback
  const schedule = vi.fn((fn: FrameRequestCallback) => { frame = fn; return 9 })
  const cancel = vi.fn()
  vi.stubGlobal('requestAnimationFrame', schedule)
  vi.stubGlobal('cancelAnimationFrame', cancel)
  try {
    const connection = connectInstructor(videos, initial)
    connection.update({ ...initial, phase: 'active' })
    first.time = poseTimings.mountain.holdEnd
    frame(4000)
    expect(first.currentTime).toBe(poseTimings.mountain.holdStart)
    expect(schedule).toHaveBeenCalledTimes(2)
    connection.update({ ...initial, phase: 'active', paused: true })
    expect(cancel).toHaveBeenCalledWith(9)
    expect(schedule).toHaveBeenCalledTimes(2)
    connection.close()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps two full muted, inline clips without posters, native looping or autoplay', () => {
  const html = renderToStaticMarkup(createElement(InstructorVideo, {
    ...initial, pose: poses[5], side: 'LEFT', nextPose: poses[3],
  }))
  expect(html).toContain('/poses/standing-side-bend.mp4')
  expect(html).toContain('/poses/warrior-ii.mp4')
  for (const pattern of [/<video /g, /scaleX\(-1\)/g, /playsinline/gi, /muted/g, /preload="auto"/g])
    expect(html.match(pattern)).toHaveLength(2)
  expect(html).not.toMatch(/autoplay|loop|poster/i)
})

it('has a valid peak and matching full-length asset for all 13 poses', () => {
  expect(poses).toHaveLength(13)
  expect(Object.keys(poseTimings).sort()).toEqual(poses.map(p => p.slug).sort())
  for (const { slug } of poses) {
    const { anchor, enterEnd, holdStart, holdEnd, releaseStart, duration } = poseTiming(slug)
    expect(anchor).toBe(slug.startsWith('seated-') ? 'seated' : 'standing')
    expect(enterEnd).toBeGreaterThanOrEqual(0)
    expect(holdStart).toBeGreaterThanOrEqual(enterEnd)
    expect(holdEnd - holdStart).toBeGreaterThanOrEqual(0.8)
    expect(releaseStart).toBeGreaterThanOrEqual(holdEnd)
    expect(releaseStart).toBeLessThan(duration)
    const file = manifest.poses.find(p => p.slug === slug)!
    expect(file.durationSec).toBeCloseTo(duration, 4)
    expect(statSync('public' + file.video).size).toBe(file.sizeBytes)
    expect(existsSync('public' + file.poster)).toBe(true)
  }
  expect(poseTiming('unknown')).toBe(poseTimings.mountain)
  expect(poseTiming('constructor')).toBe(poseTimings.mountain)
})

it('gently matches the spoken entry and returns to normal speed for the hold', () => {
  for (const [lineUntil, rate] of [[1000, 1.15], [5000, 0.85]]) {
    const { first, step } = setup()
    step('intro', 0, { lineUntil })
    expect(first.playbackRate).toBe(rate)
    step('active', lineUntil)
    expect(first.playbackRate).toBe(1)
    expect(first.currentTime).toBe(poseTimings.mountain.holdStart)
  }
})
