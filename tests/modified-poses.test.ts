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
import { evaluatePose, type Point } from '../src/engine/poseEvaluator'
import { seatedLeanTracker } from '../src/engine/seatedLean'
import { flip, initial, tick } from '../src/engine/sessionMachine'
import { cueKeyFor, cueText } from '../src/voice/cues'
import { fixture, gentleLean } from './poseFixtures'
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

describe.each([[1, 0.005], [16 / 9, 0.009]])('seated camera at aspect ratio %f', (ratio, noise) => {
  it.each([shoulder, ['back-gentle', ...shoulder], []].map(tags => ({ tags })))(
    'rejects a single shoulder drop and a persistent resting asymmetry with $tags', ({ tags }) => {
      for (const asymmetric of [false, true]) {
        const check = camera(true, tags, !tags.length)
        const still = fixture('mountain')
        still[15].visibility = still[16].visibility = 0
        if (asymmetric) still[12].y += 0.017
        let state = practicing([11], false, tags)
        for (let now = 0; now <= 4000; now += 100) {
          if (now === 500 && !asymmetric) still[12].y += noise
          const result = check(still, now, 'RIGHT', ratio)
          expect(result.primaryCueKey).toBe('Lean toward your right')
          expect(result.score).toBeLessThan(100)
          if (now >= 500) state = tick(state, now, result.score, result.partial)
        }
        expect(state.upperHeld.RIGHT).toBe(0)
        expect(state.upper.locked).toBe(false)
      }
    },
  )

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

it.each(codes)('switches the live %s seated instruction, illustration and poster together on request', language => {
  for (const id of [10, 11, 12]) {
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
      expect(html).not.toContain('<video')
      const poster = renderToStaticMarkup(createElement(PosePoster, guide))
      expect(poster).toContain('data-pose="' + pose.slug + '"')
      expect(instructorModification({ ...guide, easier: false })).toBeUndefined()
    }
  }
})
