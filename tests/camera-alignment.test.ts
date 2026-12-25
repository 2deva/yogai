import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { containRect, projectContain } from '../src/engine/mirrorMath'
import { CONVERSATION_QUIET_MS } from '../src/voice/useVoice'

// The camera <video> uses object-fit: contain and shares its box with the
// skeleton <canvas>; projectContain must land landmarks on the visible video rect.
describe('skeleton ↔ video 1:1 lock (object-fit: contain + projectContain)', () => {
  const cases = [
    { name: 'landscape 4:3 stream in a 4:3 card', w: 960, h: 720, W: 480, H: 360 },
    { name: 'portrait 9:16 stream in a 9:16 card', w: 720, h: 1280, W: 360, H: 640 },
    { name: 'square stream in a square card', w: 720, h: 720, W: 444, H: 444 },
    { name: 'landscape 4:3 stream letterboxed in a portrait card', w: 960, h: 720, W: 355, H: 600 },
    { name: 'portrait 9:16 stream letterboxed in a landscape card', w: 720, h: 1280, W: 800, H: 450 },
  ]
  for (const c of cases) {
    it(c.name, () => {
      const r = containRect(c.w, c.h, c.W, c.H)
      // Visible video rect keeps the stream aspect ratio and is centred.
      expect(r.width / r.height).toBeCloseTo(c.w / c.h, 6)
      expect(r.x * 2 + r.width).toBeCloseTo(c.W, 6)
      expect(r.y * 2 + r.height).toBeCloseTo(c.H, 6)
      // Corners and centre of the normalized frame map to the visible rect.
      expect(projectContain({ x: 0, y: 0 }, c.w, c.h, c.W, c.H)).toEqual({
        x: r.x,
        y: r.y,
      })
      const br = projectContain({ x: 1, y: 1 }, c.w, c.h, c.W, c.H)
      expect(br.x).toBeCloseTo(r.x + r.width, 6)
      expect(br.y).toBeCloseTo(r.y + r.height, 6)
      const mid = projectContain({ x: 0.5, y: 0.5 }, c.w, c.h, c.W, c.H)
      expect(mid.x).toBeCloseTo(c.W / 2, 6)
      expect(mid.y).toBeCloseTo(c.H / 2, 6)
      // When the card matches the stream aspect, the video fills it fully.
      if (Math.abs(c.w / c.h - c.W / c.H) < 1e-9) {
        expect(r).toEqual({ x: 0, y: 0, width: c.W, height: c.H })
      }
    })
  }
  it('mirrors left/right exactly once (CSS on the shared wrapper, not in the projection)', () => {
    const css = readFileSync('src/style.css', 'utf8')
    const cam = readFileSync('src/Camera.tsx', 'utf8')
    expect(css).toMatch(/\.cammirror \{[^}]*transform: scaleX\(-1\)/)
    expect(cam).toContain('className="cammirror"')
    expect(cam).toContain('projectCover(')
    expect(css).toMatch(/\.camvideo \{[^}]*object-fit: cover/)
  })
})

describe('practice stage layout', () => {
  const main = readFileSync('src/main.tsx', 'utf8')
  it('renders the posture cue inside the voice bar, not as a separate strip', () => {
    expect(main).not.toContain('cue-strip')
    expect(main).not.toContain('cue-banner')
    const voice = main.indexOf('caption voicebar')
    const cue = main.indexOf('is-cue')
    expect(voice).toBeGreaterThan(0)
    expect(cue).toBeGreaterThan(voice)
  })
  it('sizes the 3D guide video as a square card', () => {
    const css = readFileSync('src/style.css', 'utf8')
    expect(css).toMatch(/\.studio \.guide video \{[^}]*width: min\(100cqw, 100cqh\)/)
  })
})

it('holds automatic posture cues for 8 s after a conversation reply', () => {
  expect(CONVERSATION_QUIET_MS).toBe(8000)
  const voice = readFileSync('src/voice/useVoice.ts', 'utf8')
  expect(voice).toContain('audio.conversation = true')
  expect(voice).toContain(
    'history.current.quietUntil = performance.now() + CONVERSATION_QUIET_MS',
  )
  expect(voice).toContain('now < h.quietUntil ||')
})
