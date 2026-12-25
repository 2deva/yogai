import { afterEach, describe, it, expect, vi } from 'vitest'
import { coverRect, projectCover, screenX } from '../src/engine/mirrorMath'
import { cameraFrame, stableFraming } from '../src/Camera'
import { visible, type Point } from '../src/engine/poseEvaluator'
import { track } from '../src/vision/mediapipePose'

afterEach(() => vi.unstubAllGlobals())

// The camera <video> uses object-fit: cover and shares its box with the
// skeleton <canvas>; projectCover must land landmarks on the visible video rect.
describe('skeleton ↔ video 1:1 lock (object-fit: cover + projectCover)', () => {
  const cases = [
    { name: 'landscape 4:3 stream in a 4:3 card', w: 960, h: 720, W: 480, H: 360 },
    { name: 'portrait 9:16 stream in a 9:16 card', w: 720, h: 1280, W: 360, H: 640 },
    { name: 'square stream in a square card', w: 720, h: 720, W: 444, H: 444 },
    { name: 'landscape 4:3 stream cropped in a portrait card', w: 960, h: 720, W: 355, H: 600 },
    { name: 'portrait 9:16 stream cropped in a landscape card', w: 720, h: 1280, W: 800, H: 450 },
  ]
  for (const c of cases) {
    it(c.name, () => {
      const r = coverRect(c.w, c.h, c.W, c.H)
      // Visible video rect keeps the stream aspect ratio and is centred.
      expect(r.width / r.height).toBeCloseTo(c.w / c.h, 6)
      expect(r.x * 2 + r.width).toBeCloseTo(c.W, 6)
      expect(r.y * 2 + r.height).toBeCloseTo(c.H, 6)
      // Corners and centre of the normalized frame map to the visible rect.
      expect(projectCover({ x: 0, y: 0 }, c.w, c.h, c.W, c.H)).toEqual({
        x: r.x,
        y: r.y,
      })
      const br = projectCover({ x: 1, y: 1 }, c.w, c.h, c.W, c.H)
      expect(br.x).toBeCloseTo(r.x + r.width, 6)
      expect(br.y).toBeCloseTo(r.y + r.height, 6)
      const mid = projectCover({ x: 0.5, y: 0.5 }, c.w, c.h, c.W, c.H)
      expect(mid.x).toBeCloseTo(c.W / 2, 6)
      expect(mid.y).toBeCloseTo(c.H / 2, 6)
      // When the card matches the stream aspect, the video fills it fully.
      if (Math.abs(c.w / c.h - c.W / c.H) < 1e-9) {
        expect(r).toEqual({ x: 0, y: 0, width: c.W, height: c.H })
      }
    })
  }
  it('projects once before reflection and masks joints lost to a cover crop', () => {
    const raw = [
      {x: 0.2, y: 0.5}, {x: 0.5, y: 0.5}, {x: 0.55, y: 0.5},
    ]
    const projected = cameraFrame(raw, 960, 720, 360, 640)
    expect(visible(projected[0])).toBe(false)
    expect(visible(projected[1])).toBe(true)
    expect(projected[1].x).toBeCloseTo(0.5)
    expect(projected[2].x).toBeGreaterThan(0.5)
    expect(screenX(projected[2].x, 1)).toBeLessThan(0.5)
  })
})

it('accepts half a second of stable framing without a wrist gesture or a stale frame', () => {
  const ready = stableFraming()
  expect(ready('none', 0)).toBe(false)
  expect(ready('full', 50)).toBe(false)
  expect(ready('upper', 200)).toBe(false)
  expect(ready('none', 350)).toBe(false)
  expect(ready('full', 600)).toBe(false)
  expect(ready('full', 2000)).toBe(false)
  expect(ready('upper', 2250)).toBe(false)
  expect(ready('upper', 2500)).toBe(true)
})

it.each([
  { boundary: 'sensor', lost: { x: 0.5, y: 1.1 }, project: undefined },
  {
    boundary: 'mobile cover crop',
    lost: { x: 0.25, y: 0.5 },
    project: (frame: Point[]) => cameraFrame(frame, 960, 720, 360, 640),
  },
])('masks a joint crossing the $boundary before smoothing either skeleton', ({ lost, project }) => {
  let draw: FrameRequestCallback
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    draw = cb
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  const video = { readyState: 3, currentTime: 0 } as HTMLVideoElement
  const model = {
    close: vi.fn(),
    detectForVideo: () => ({
      landmarks: [[video.currentTime === 1 ? lost : { x: 0.5, y: 0.5 }]],
      worldLandmarks: [[{ x: video.currentTime === 1 ? 5 : -0.7, y: -1.2 }]],
    }),
  }
  const send = vi.fn()
  const stop = track(video, model as unknown as Parameters<typeof track>[1], send, project)
  for (const t of [0, 1, 2]) {
    video.currentTime = t
    draw!(t * 100)
  }
  stop()
  expect(send.mock.calls[1][0][0].visibility).toBe(0)
  expect(send.mock.calls[1][1][0].visibility).toBe(0)
  expect(send.mock.calls[2][1][0]).toMatchObject({ x: -0.7, y: -1.2 })
  expect(model.close).toHaveBeenCalledOnce()
})
