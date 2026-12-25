import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { poses } from '../src/catalog'
import { InstructorVideo, syncInstructorVideo } from '../src/InstructorVideo'

function demonstration() {
  return {
    currentTime: 6,
    paused: true,
    pause: vi.fn(function (this: { paused: boolean }) { this.paused = true }),
    play: vi.fn(async function (this: { paused: boolean }) { this.paused = false }),
  }
}

it('waits for intro, rewinds once, and continues the same clip into active', () => {
  const video = demonstration()
  syncInstructorVideo(video, 'settling', undefined, false)
  expect(video.play).not.toHaveBeenCalled()
  syncInstructorVideo(video, 'intro', 'settling', false)
  expect(video.currentTime).toBe(0)
  expect(video.paused).toBe(false)
  video.currentTime = 2
  syncInstructorVideo(video, 'intro', 'intro', true)
  expect(video.paused).toBe(true)
  syncInstructorVideo(video, 'intro', 'intro', false)
  syncInstructorVideo(video, 'active', 'intro', false)
  expect(video.currentTime).toBe(2)
  expect(video.play).toHaveBeenCalledTimes(2)
})

it('freezes for dialogue and completion, then starts the next side from zero', () => {
  const video = demonstration()
  syncInstructorVideo(video, 'active', 'intro', true)
  expect(video.paused).toBe(true)
  syncInstructorVideo(video, 'active', 'active', false)
  expect(video.currentTime).toBe(6)
  expect(video.paused).toBe(false)
  syncInstructorVideo(video, 'completing', 'active', false)
  expect(video.paused).toBe(true)
  syncInstructorVideo(video, 'transition', 'completing', false)
  expect(video.paused).toBe(true)
  syncInstructorVideo(video, 'intro', 'transition', false)
  expect(video.currentTime).toBe(0)
  expect(video.paused).toBe(false)
  syncInstructorVideo(video, 'done', 'active', false)
  expect(video.paused).toBe(true)
})

it('keeps the full muted, inline, mirrored Side Bend clip without autoplay', () => {
  const pose = poses.find(p => p.slug === 'standing-side-bend')!
  const html = renderToStaticMarkup(createElement(InstructorVideo, {
    pose, side: 'RIGHT', phase: 'settling', paused: false,
  }))
  expect(html).toContain('/poses/standing-side-bend.mp4')
  expect(html).toContain('scaleX(-1)')
  expect(html).toMatch(/playsinline/i)
  expect(html).toContain('muted')
  expect(html).toContain('loop')
  expect(html).not.toMatch(/autoplay/i)
})
