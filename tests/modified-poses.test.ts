import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { languages, poses, type Language } from '../src/catalog'
import { PosePoster } from '../src/ComfortPose'
import { InstructorVideo } from '../src/InstructorVideo'
import { beat, commandReply, guidedLines, snapshot } from '../src/engine/coaching'
import { control } from '../src/engine/conductor'
import { instructorModification } from '../src/engine/instructorPlayer'
import type { Side } from '../src/engine/mirrorMath'
import { evaluatePose, maskOutsideFrame, smooth, type Point } from '../src/engine/poseEvaluator'
import { seatedLeanTracker } from '../src/engine/seatedLean'
import { flip, initial, tick } from '../src/engine/sessionMachine'
import { cueKeyFor, cueText } from '../src/voice/cues'
import { fixture, gentleLean, position, raisedLean, reflectBody } from './poseFixtures'
import { practicing } from './sessionFixture'

const shoulder = ['shoulder-gentle']
const stretch = 'seated-side-stretch'
const codes = Object.keys(languages).filter(code => code !== 'unknown') as Language[]

function camera(cropped: boolean, tags: string[], easier = false) {
  const lean = seatedLeanTracker()
  return (body: Point[], now: number, side: Side = 'RIGHT', aspectRatio = 1, entry = 0) =>
    evaluatePose(stretch, cropped ? body.slice(0, 23) : body, side, undefined,
      tags, cropped ? 'upper' : 'full', { easier, aspectRatio, observation: { lean, now, entry } })
}

function project(body: Point[], scale: number) {
  return body.map(p => ({ ...p, x: 0.5 + (p.x - 0.5) * scale, y: 0.5 + (p.y - 0.5) * scale }))
}

// Calibrate for half a second and score the next 3.4 seconds at 10 Hz.
function replay(start: Point[], hold: Point[], ratio: number, side: Side, cropped: boolean, tags = shoulder) {
  const check = camera(cropped, tags, !tags.length)
  let state = practicing([11], false, tags)
  state.side = side
  let points: Point[] = []
  const scores = []
  const cues = []
  for (let now = 0; now <= 4000; now += 100) {
    points = smooth(points, maskOutsideFrame(now <= 500 ? start : hold))
    const result = check(points, now, side, ratio)
    if (now <= 500) continue
    scores.push(result.score)
    cues.push(result.primaryCueKey)
    state = tick(state, now, result.score, result.partial, result.primaryCueKey)
  }
  const metric = state.poseMetrics[stretch]!
  expect(metric.practiceMs).toBe(3400)
  expect(metric.alignedMs).toBe(state.upperHeld[side])
  return { aligned: metric.alignedMs, scores, cues }
}

function checkRecovery(start: Point[], neutral: Point[], lean: Point[], ratio: number, side: Side, cropped: boolean) {
  // Centering is recoverable, and practice can begin from that new baseline.
  const check = camera(cropped, shoulder)
  let points: Point[] = []
  let state = practicing([11], false, shoulder)
  state.side = side
  for (let t = 0; t <= 5000; t += 100) {
    points = smooth(points, maskOutsideFrame(t <= 500 ? start : t <= 2200 ? neutral : lean))
    const feedback = check(points, t, side, ratio)
    if (t <= 500) continue
    state = tick(state, t, feedback.score, feedback.partial, feedback.primaryCueKey)
    if (t <= 2200) expect(state.upperHeld[side]).toBe(0)
  }
  expect(state.upperHeld[side]).toBeGreaterThan(0)
}

it.each(['LEFT', 'RIGHT'] as const)('distinguishes returning upright from a real %s lean with offsets and camera scale changes', side => {
  const ratio = 16 / 9
  const opposite = side === 'RIGHT' ? 'LEFT' : 'RIGHT'
  for (const cropped of [true, false]) {
    for (const shoulderOffset of [0, 0.005, 0.017, -0.017]) {
      const start = gentleLean(opposite, 5, ratio)
      const upright = fixture('mountain')
      const lean = gentleLean(side, 5, ratio)
      for (const frame of [start, upright, lean]) {
        frame[0].x += side === 'RIGHT' ? -0.004 : 0.004
        frame[side === 'RIGHT' ? 12 : 11].y += shoulderOffset
      }
      for (const scale of [1, 0.995, 0.98, 0.97]) {
        const result = replay(start, project(upright, scale), ratio, side, cropped)
        expect(result.scores).not.toContain(100)
        expect(result.aligned).toBe(0)
      }

      checkRecovery(start, upright, lean, ratio, side, cropped)
    }
  }
})

it.each([[0.006, 0], [0, 0.004], [0.006, 0.004]])(
  'rejects a smaller cropped return with head offset %f and elbow offset %f', (headOffset, elbowOffset) => {
    const ratio = 16 / 9
    const start = gentleLean('LEFT', 5, ratio), upright = fixture('mountain')
    for (const frame of [start, upright]) {
      frame[0].x -= 0.004
      frame[12].y += 0.017
      for (const p of frame.slice(1, 11)) p.x -= headOffset
      for (const p of frame.slice(13, 15)) p.x += elbowOffset
    }
    const result = replay(start, project(upright, 0.995), ratio, 'RIGHT', true)
    expect(result.scores).not.toContain(100)
    expect(result.aligned).toBe(0)
  },
)

it.each(['LEFT', 'RIGHT'] as const)('credits a genuine cropped %s lean despite a small change in camera distance', side => {
  const ratio = 16 / 9
  for (const scale of [0.98, 0.995, 1.005, 1.02]) {
    const result = replay(fixture('mountain'), project(gentleLean(side, 5, ratio), scale), ratio, side, true)
    expect(result.scores.at(-1)).toBe(100)
    expect(result.aligned).toBeGreaterThan(0)
  }
})

it('requires visible support for a cropped lean and recovers after the face comes into view', () => {
  const check = camera(true, shoulder)
  const neutral = fixture('mountain'), lean = gentleLean('RIGHT', 5)
  const hidden = (p: Point[]) => p.map((q, i) => i > 0 && i < 11 ? { ...q, visibility: 0 } : q)
  for (const t of [0, 100, 200, 300]) check(hidden(neutral), t)
  for (const t of [400, 500, 600, 700]) check(neutral, t)
  for (const t of [800, 900, 1000, 1100]) expect(check(hidden(lean), t).score).toBeLessThan(100)
  expect(check(lean, 1200).score).toBeLessThan(100)
  expect(check(lean, 1300).score).toBeLessThan(100)
  expect(check(lean, 1400).score).toBe(100)
})

it.each(['head', 'shoulders'])('withholds cropped credit when only the %s projection shortens on the return', joint => {
  const ratio = 16 / 9
  const start = gentleLean('LEFT', 5, ratio), upright = fixture('mountain')
  for (const frame of [start, upright]) {
    frame[0].x -= 0.004
    frame[12].y += 0.017
  }
  if (joint === 'head') upright[0].y += 0.002
  else {
    upright[11].x -= 0.0005
    upright[12].x += 0.0005
  }
  const result = replay(start, upright, ratio, 'RIGHT', true)
  expect(result.scores).not.toContain(100)
  expect(result.aligned).toBe(0)
})

it.each(['LEFT', 'RIGHT'] as const)('cannot score a %s return at the edge of the cropped head tolerance', side => {
  const ratio = 16 / 9
  for (const offset of [0.059, 0.06, 0.061, 0.075]) {
    const start = gentleLean(side === 'RIGHT' ? 'LEFT' : 'RIGHT', 5, ratio)
    const upright = fixture('mountain'), lean = gentleLean(side, 5, ratio)
    const span = upright[11].x - upright[12].x
    for (const frame of [start, upright, lean]) {
      frame[0].x += (side === 'RIGHT' ? -1 : 1) * offset * span
      frame[12].y += 0.009
    }
    const result = replay(start, upright, ratio, side, true)
    expect(result.scores).not.toContain(100)
    expect(result.aligned).toBe(0)
    checkRecovery(start, upright, lean, ratio, side, true)
  }
})

it('discards cropped lean evidence if the projected head height is invalid', () => {
  const check = camera(true, shoulder)
  for (const t of [0, 100, 200, 300]) check(fixture('mountain'), t)
  const lean = gentleLean('RIGHT', 6)
  for (const t of [400, 500, 600]) check(lean, t)
  const invalid = gentleLean('RIGHT', 6)
  invalid[0].y = (invalid[11].y + invalid[12].y) / 2
  expect(check(invalid, 700).score).toBeNull()
  expect(check(lean, 800).score).toBeLessThan(100)
  expect(check(lean, 900).score).toBeLessThan(100)
  expect(check(lean, 1000).score).toBe(100)
})

describe.each([9 / 16, 1, 4 / 3, 16 / 9])('seated camera at aspect ratio %f', ratio => {
  it.each([shoulder, ['back-gentle', ...shoulder], []].map(tags => ({ tags })))(
    'rejects a single shoulder drop and a persistent resting asymmetry with $tags', ({ tags }) => {
      for (const visibility of [0, 1]) {
        for (const [dx, dy] of [[0, 0.005], [0, 0.009], [0.005, 0.005], [0.005, 0.009]]) {
          const neutral = fixture('mountain'), moved = fixture('mountain')
          for (const frame of [neutral, moved]) frame[15].visibility = frame[16].visibility = visibility
          moved[12].y += dy
          moved[12].x += dx
          const result = replay(neutral, moved, ratio, 'RIGHT', true, tags)
          expect(result.scores).not.toContain(100)
          expect(result.aligned).toBe(0)
        }
        const resting = fixture('mountain')
        resting[15].visibility = resting[16].visibility = visibility
        resting[12].y += 0.017
        const result = replay(resting, resting, ratio, 'RIGHT', true, tags)
        expect(result.scores).not.toContain(100)
        expect(result.aligned).toBe(0)
      }
    },
  )

  it.each(['LEFT', 'RIGHT'] as const)('requires actual movement past upright toward the %s', side => {
    for (const cropped of [true, false]) {
      for (const angle of [4, 8]) {
        const tilted = gentleLean(side === 'RIGHT' ? 'LEFT' : 'RIGHT', angle, ratio)
        const result = replay(tilted, fixture('mountain'), ratio, side, cropped)
        expect(result.scores).not.toContain(100)
        expect(result.aligned).toBe(0)
      }
      for (const degrees of [5, 6]) {
        for (const asymmetry of [0, 0.017]) {
          const neutral = fixture('mountain'), lean = gentleLean(side, degrees, ratio)
          for (const frame of [neutral, lean]) frame[12].y += asymmetry
          const result = replay(neutral, lean, ratio, side, cropped)
          expect(result.scores.at(-1)).toBe(100)
          expect(result.aligned).toBeGreaterThan(0)
        }
      }
    }
  })

  it.each(['LEFT', 'RIGHT'] as const)('re-centers a tilted start despite a persistent nose offset toward the %s', side => {
    for (const cropped of [true, false]) {
      const start = gentleLean(side === 'RIGHT' ? 'LEFT' : 'RIGHT', 8, ratio)
      const neutral = fixture('mountain')
      const lean = gentleLean(side, 6, ratio)
      for (const p of [start, neutral, lean]) p[0].x += side === 'RIGHT' ? -0.004 : 0.004
      const result = replay(start, neutral, ratio, side, cropped)
      expect(result.scores).not.toContain(100)
      expect(result.aligned).toBe(0)
      expect(result.cues[0]).toBe('Sit tall')
      expect(result.cues.at(-1)).toBe('Lean toward your ' + side.toLowerCase())

      checkRecovery(start, neutral, lean, ratio, side, cropped)
    }
  })

  it.each(['LEFT', 'RIGHT'] as const)('accepts small cropped leans to the %s with a natural head offset in either direction', side => {
    for (const offset of [-0.004, 0.004]) {
      for (const asymmetry of [0, 0.017]) {
        for (const degrees of [5, 6]) {
          const neutral = fixture('mountain'), lean = gentleLean(side, degrees, ratio)
          for (const p of [neutral, lean]) {
            p[0].x += offset
            p[12].y += asymmetry
          }
          const result = replay(neutral, lean, ratio, side, true)
          expect(result.cues).not.toContain('Sit tall')
          expect(result.scores.at(-1)).toBe(100)
          expect(result.aligned).toBeGreaterThan(0)
        }
      }
    }
  })

  it.each(['LEFT', 'RIGHT'] as const)('does not count a small opposite tilt returning to center as a %s lean', side => {
    for (const degrees of [4, 5, 6]) {
      const initial = gentleLean(side === 'RIGHT' ? 'LEFT' : 'RIGHT', degrees, ratio)
      const upright = fixture('mountain')
      for (const body of [initial, upright]) body[0].x += side === 'RIGHT' ? -0.004 : 0.004
      const result = replay(initial, upright, ratio, side, true)
      expect(result.scores).not.toContain(100)
      expect(result.aligned).toBe(0)
      expect(result.cues.at(-1)).toBe('Lean toward your ' + side.toLowerCase())
    }
  })

  it.each(['LEFT', 'RIGHT'] as const)('rejects head drift with one perturbed shoulder on the %s', side => {
    const sign = side === 'RIGHT' ? -1 : 1
    for (const dx of [-0.005, 0, 0.005, 0.012]) {
      for (const dy of [0.005, 0.009, 0.017]) {
        const moved = fixture('mountain')
        moved[0].x += sign * 0.006
        const joint = moved[side === 'RIGHT' ? 12 : 11]
        joint.x += sign * dx
        joint.y += dy
        const result = replay(fixture('mountain'), moved, ratio, side, true)
        expect(result.scores).not.toContain(100)
        expect(result.aligned).toBe(0)
      }
    }
  })

  it.each(['LEFT', 'RIGHT'] as const)('requires a bounded back-only stretch toward the %s even with the opposite arm raised', side => {
    for (const cropped of [true, false]) {
      for (const degrees of [0, 5, 6, 40]) {
        const result = replay(fixture('mountain'), raisedLean(side, degrees, ratio), ratio, side, cropped, ['back-gentle'])
        if (degrees === 5 || degrees === 6) {
          expect(result.scores.at(-1)).toBe(100)
          expect(result.aligned).toBeGreaterThan(0)
        } else {
          expect(result.scores).not.toContain(100)
          expect(result.aligned).toBe(0)
          expect(result.cues.at(-1)).toBe(degrees === 40
            ? 'Ease out of the side bend slightly' : 'Lean toward your ' + side.toLowerCase())
        }
      }
    }
  })

  it.each(['LEFT', 'RIGHT'] as const)('suspends perfect credit until the offending joint is visibly safe on the %s', side => {
    for (const id of [13, 14, 15, 16]) {
      const check = camera(true, shoulder)
      let points: Point[] = []
      let state = practicing([11], false, shoulder)
      state.side = side
      let now = -100
      const observe = (body: Point[], frames: number) => {
        const scores = []
        for (let i = 0; i < frames; i++) {
          points = smooth(points, maskOutsideFrame(body))
          const feedback = check(points, now += 100, side, ratio)
          scores.push(feedback.score)
          if (now > 500) state = tick(state, now, feedback.score, feedback.partial, feedback.primaryCueKey)
          if (!body[id].visibility) {
            expect(feedback.jointFeedback.find(r => r.ids.includes(id))?.ok).toBeNull()
            expect(feedback.primaryCueKey).not.toBe('Keep your arms at or below shoulder height')
          }
        }
        return scores
      }
      const neutral = fixture('mountain')
      const safe = gentleLean(side, 6, ratio)
      const hidden = safe.map((p, index) => index === id ? { ...p, visibility: 0 } : p)
      neutral[id].visibility = 0
      observe(neutral, 6)
      expect(observe(hidden, 25).at(-1)).toBe(100)
      expect(state.upperHeld[side]).toBeGreaterThan(0)
      const high = safe.map((p, index) => index === id ? { ...p, y: safe[11 + (id % 2 ? 0 : 1)].y - 0.05 } : p)
      expect(observe(high, 12).at(-1)).toBeLessThan(100)
      const before = state.upperHeld[side], elapsed = state.elapsed
      expect(observe(hidden, 30)).not.toContain(100)
      expect(state.elapsed - elapsed).toBe(3000)
      expect(observe(safe, 1)).not.toContain(100)
      expect(observe(hidden, 10)).not.toContain(100)
      expect(state.upperHeld[side]).toBe(before)
      expect(state.poseMetrics[stretch]!.alignedMs).toBe(before)
      expect(observe(safe, 7).at(-1)).toBe(100)
      expect(observe(hidden, 15).at(-1)).toBe(100)
      expect(state.upperHeld[side]).toBeGreaterThan(before)
    }
  })

  it.each(['LEFT', 'RIGHT'] as const)('requires sustained movement to the %s with and without hips', side => {
    for (const cropped of [true, false]) {
      for (const easier of [true, false]) {
        const check = camera(cropped, easier ? [] : shoulder, easier)
        const neutral = fixture('mountain')
        const body = gentleLean(side, 6, ratio)
        if (cropped) body[15].visibility = body[16].visibility = 0
        const frame = (p: Point[], now: number) => check(p, now, side, ratio)
        for (const now of [0, 100, 200, 300]) expect(frame(neutral, now).score).toBeLessThan(100)
        for (const now of [400, 500]) expect(frame(body, now).score).toBeLessThan(100)
        const wrong = gentleLean(side === 'LEFT' ? 'RIGHT' : 'LEFT', 6, ratio)
        expect(frame(wrong, 600).primaryCueKey).toBe('Lean toward your ' + side.toLowerCase())
        expect(frame(body, 700).score).toBeLessThan(100)
        expect(frame(body, 800).score).toBeLessThan(100)
        expect(frame(body, 900)).toMatchObject({ score: 100, isAligned: !cropped, partial: cropped })
        const hidden = body.map((q, i) => i === 0 ? { ...q, visibility: 0 } : q)
        expect(frame(hidden, 1000).score).toBeNull()
        expect(frame(body, 1100).score).toBeLessThan(100)
        expect(frame(body, 1200).score).toBeLessThan(100)
        expect(frame(body, 1800).score).toBeLessThan(100)
        expect(frame(body, 1900).score).toBeLessThan(100)
        expect(frame(body, 2000).score).toBe(100)
        expect(frame(gentleLean(side, 37, ratio), 2100).primaryCueKey).toBe('Ease out of the side bend slightly')
      }
    }
  })
})

it('uses a stable calibration sample across entries but resets evidence on a repeat or side switch', () => {
  const lean = seatedLeanTracker()
  const seen = (now: number, entry: number) => ({ observation: { lean, now, entry } })
  const neutral = fixture('seated-namaste').slice(0, 23)
  for (let t = 0; t <= 500; t += 100)
    evaluatePose('seated-namaste', neutral, 'RIGHT', undefined, shoulder, 'upper', seen(t, 0))
  let now = 1000
  for (const [side, entry] of [['RIGHT', 1], ['RIGHT', 2], ['LEFT', 3]] as const) {
    const p = gentleLean(side).slice(0, 23)
    const observe = () => evaluatePose(stretch, p, side, undefined, shoulder, 'upper', seen(now += 100, entry))
    expect(observe().score).toBeLessThan(100)
    expect(observe().score).toBeLessThan(100)
    expect(observe().score).toBe(100)
  }
})

it('keeps the camera reference when the card resizes after calibration and the practice clock is reset', () => {
  const lean = seatedLeanTracker()
  const s = practicing([11], false, shoulder)
  const observe = (p: Point[], now: number, aspectRatio: number) => evaluatePose(
    stretch, p.slice(0, 23), s.side, undefined, s.comfort, 'upper', {
      aspectRatio, observation: { lean, now, entry: s.lifecycle.entry, cameraAspect: 16 / 9 },
    })
  for (let t = 0; t <= 500; t += 100) observe(fixture('mountain'), t, 16 / 9)
  const p = gentleLean('RIGHT', 7, 4 / 3)
  expect(s.last).toBeNull()
  for (const t of [3000, 3100]) expect(observe(p, t, 4 / 3).score).toBeLessThan(100)
  expect(observe(p, 3200, 4 / 3).score).toBe(100)
})

it('does not treat a static tilt, shoulder motion alone, or a moving camera as a calibrated lean', () => {
  const p = gentleLean('RIGHT', 8)
  for (const cropped of [false, true]) {
    const check = camera(cropped, shoulder)
    // Tilted posture present during calibration, including the head and hips.
    for (let now = 0; now <= 1500; now += 100) expect(check(p, now).score).toBeLessThan(100)
    expect(evaluatePose(stretch, p, 'RIGHT', undefined, shoulder).score).toBeLessThan(100)
  }
  const check = camera(true, shoulder)
  const idle = fixture('mountain')
  for (let now = 0; now <= 300; now += 100) check(idle, now)
  idle[12].y += 0.025
  for (let now = 400; now <= 800; now += 100) expect(check(idle, now).score).toBeLessThan(100)
  for (const q of idle) q.x -= 0.04
  for (let now = 900; now <= 1300; now += 100) expect(check(idle, now).score).toBeLessThan(100)
  for (let now = 1400; now <= 2000; now += 100) expect(check(p, now, 'RIGHT', 16 / 9).score).toBeLessThan(100)
})

it('requires both arms to open out from the shoulders in an adapted Star', () => {
  const body = fixture('five-pointed-star')
  const check = () => evaluatePose('five-pointed-star', body, 'RIGHT', undefined, shoulder)
  expect(check().isAligned).toBe(true)
  for (const i of [0, 1]) {
    body[13 + i].y += 0.03
    body[15 + i].y += 0.06
  }
  expect(check().isAligned).toBe(true)
  const idle = fixture('mountain')
  for (const i of [0, 1]) {
    body[13 + i] = idle[13 + i]
    body[15 + i] = idle[15 + i]
    const result = check()
    expect(result.isAligned).toBe(false)
    expect(result.score).toBeLessThan(100)
    const key = cueKeyFor(result.primaryCueKey, result.score)
    expect(key).toBe('open_arms')
    for (const code of codes) {
      const text = cueText(key, code)
      expect(text).toBeTruthy()
      if (code !== 'en-IN') expect(text).not.toMatch(/[a-z]/i)
    }
  }
  body[15].visibility = 0
  expect(check().score).toBeNull()
  body[16].y = body[12].y - 0.06
  expect(check().primaryCueKey).toBe('Keep your arms at or below shoulder height')
})

it.each(['warrior-i', 'five-pointed-star'] as const)('requires visible bent elbows and hands at the hips for easier %s', slug => {
  for (const tags of [[], shoulder]) {
    for (const side of ['RIGHT', 'LEFT'] as const) {
      const body = side === 'RIGHT' ? fixture(slug) : reflectBody(fixture(slug))
      const check = () => evaluatePose(slug, body, side, undefined, tags, 'full', { easier: true })
      const idle = fixture('mountain')
      for (const i of [13, 14, 15, 16]) body[i] = idle[i]
      expect(check().score).toBeLessThan(100)
      const key = cueKeyFor(check().primaryCueKey, check().score)
      expect(key).toBe('hands_on_hips')
      for (const language of codes) {
        expect(cueText(key, language)).toBeTruthy()
        if (language !== 'en-IN') expect(cueText(key, language)).not.toMatch(/[a-z]/i)
      }
      body[13] = position(2, -2)
      expect(check().score).toBeLessThan(100)
      body[14] = position(-2, -2)
      expect(check().score).toBe(100)
      body[15] = position(4, -2)
      expect(check().score).toBeLessThan(100)
      body[15].visibility = 0
      expect(check().score).toBeNull()
    }
  }
})

it.each(codes)('switches the live %s instruction, illustration and poster together on request', language => {
  for (const id of [1, 2, 5, 6, 9, 10, 11, 12]) {
    const pose = poses[id]
    const first = initial([id])
    for (const state of [first, ...(pose.activeScreenSide ? [flip(first)] : [])]) {
      const { side, comfort } = state
      const input = { cue: null, steadyCue: null, cueKey: null, score: 85, language, guardrails: [], framing: 'upper' }
      const before = snapshot(state, beat(state, input), input)
      const s = control(state, 'easier', 100)
      expect(s.comfort.guardrails).toEqual([])
      const guide = { pose, comfort, language, side, easier: s.easier, phase: 'active' as const,
        entry: 0, paused: false, reuseClip: false }
      const instruction = commandReply('easier', language, before)
      expect(instructorModification(guide)).toBe(instruction)
      expect(beat(s, input).text).toBe(instruction)
      expect(guidedLines(pose.slug, language, [], side, true).setup).toContain(instruction)
      expect(snapshot(s, beat(s, input), input).howToSteps.setup).toContain(instruction)
      const html = renderToStaticMarkup(createElement(InstructorVideo, guide))
      expect(html).toContain(instruction)
      expect(html).toContain('data-pose="' + pose.slug + '"')
      if (id === 2 || id === 9) expect(html).toContain('data-arms="hips"')
      if (pose.activeScreenSide) expect(html).toContain(side === 'RIGHT' ? 'transform:none' : 'transform:scaleX(-1)')
      expect(html).not.toContain('<video')
      const poster = renderToStaticMarkup(createElement(PosePoster, guide))
      expect(poster).toContain('data-pose="' + pose.slug + '"')
      expect(instructorModification({ ...guide, easier: false })).toBeUndefined()
    }
  }
})

it('illustrates level arms, a small one-handed bend and a grounded Tree on request', () => {
  const poster = (id: number) => renderToStaticMarkup(createElement(PosePoster, {
    pose: poses[id], comfort: initial([id]).comfort, easier: true,
  }))
  // Both wrists share the shoulder's height and the hands stay horizontal.
  expect(poster(1).match(/translate\(118 -85\) rotate\(0\)/g)).toHaveLength(2)
  expect(poster(5)).toContain('data-arms="one-hip"')
  expect(poster(5)).toContain('rotate(10)')
  expect(poster(6)).toContain('translate(14 140) rotate(32)')
})
