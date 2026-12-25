import { describe, it, expect, vi, afterEach } from 'vitest'
import { practicing, finishHold } from './sessionFixture'
import { poses } from '../src/catalog'
import {
  initial,
  tick,
  extendHold,
  makeEasier,
  repeat,
  targetMs,
  remainingMs,
} from '../src/engine/sessionMachine'
import {
  beat,
  freshDrift,
  trackDrift,
  localIntent,
  snapshot,
  nextStep,
  DRIFT_MS,
} from '../src/engine/coaching'
import coach, { sanitizeSession } from '../api/coach'
import tts, { ttsModels } from '../api/tts'

// Drive the session clock in 100 ms steps with a fixed alignment score.
function run(s: ReturnType<typeof initial>, from: number, ms: number, score: number | null) {
  let now = from
  const end = from + ms
  while (now < end) {
    now += 100
    s = tick(s, now, score)
  }
  return { s, now }
}

describe('asana catalog coaching data', () => {
  it('gives all 13 poses a 15–25 s hold and calm setup, breath, release and modification lines', () => {
    expect(poses).toHaveLength(13)
    for (const p of poses) {
      expect(p.holdSeconds).toBeGreaterThanOrEqual(15)
      expect(p.holdSeconds).toBeLessThanOrEqual(25)
      for (const line of [p.setup, p.breath, p.release, p.modification]) {
        expect(line.length).toBeGreaterThan(10)
        expect(line.split(/\s+/).length).toBeLessThanOrEqual(14)
      }
    }
  })
})

describe('1.5 s steady-drift debounce', () => {
  it('surfaces a correction only after the same drift lasts 1.5 s', () => {
    let d = freshDrift()
    d = trackDrift(d, 'Bend your front knee a little more', 0)
    d = trackDrift(d, 'Bend your front knee a little more', 1000)
    expect(d.steady).toBeNull()
    d = trackDrift(d, 'Bend your front knee a little more', DRIFT_MS)
    expect(d.steady).toBe('Bend your front knee a little more')
  })
  it('restarts the debounce when the correction changes, and clears when aligned', () => {
    let d = trackDrift(freshDrift(), 'Bend your front knee a little more', 0)
    d = trackDrift(d, 'Reach higher', 1400)
    d = trackDrift(d, 'Reach higher', 2000)
    expect(d.steady).toBeNull()
    d = trackDrift(d, 'Reach higher', 2900)
    expect(d.steady).toBe('Reach higher')
    d = trackDrift(d, null, 3000)
    expect(d.steady).toBeNull()
  })
})

describe('4-beat coaching arc', () => {
  it('moves enter → align → hold → release and never nags once aligned', () => {
    let s = practicing([3]) // Warrior II, 25 s per side
    let now = 0
    s = tick(s, now, 60)
    expect(beat(s, { cue: 'Bend your front knee a little more', score: 60, steadyCue: null, cueKey: null }).phase).toBe('enter')
    expect(beat(s, { cue: null, score: 60, steadyCue: null, cueKey: null }).text).toBe(poses[3].setup)
    // Enter lasts ~4.5 s even with a drifting posture: no correction yet.
    ;({ s, now } = run(s, now, 3000, 60))
    const early = beat(s, { cue: 'Bend your front knee a little more', score: 60, steadyCue: 'Bend your front knee a little more', cueKey: 'adjust_knee' })
    expect(early.phase).toBe('enter')
    expect(early.speak).toBe('setup')
    // Align: one steady correction at a time.
    ;({ s, now } = run(s, now, 2500, 60))
    const unsettled = beat(s, { cue: 'Bend your front knee a little more', score: 60, steadyCue: null, cueKey: null })
    expect(unsettled.phase).toBe('align')
    expect(unsettled.speak).toBeNull()
    const align = beat(s, { cue: 'Bend your front knee a little more', score: 60, steadyCue: 'Bend your front knee a little more', cueKey: 'adjust_knee' })
    expect(align.phase).toBe('align')
    expect(align.speak).toBe('correction')
    expect(align.cueKey).toBe('adjust_knee')
    expect(align.text).toBe('Bend your front knee a little more.')
    // Hold: aligned and locked → breath pacing, corrections stop.
    ;({ s, now } = run(s, now, 2000, 100))
    expect(s.locked).toBe(true)
    const hold = beat(s, { cue: null, score: 100, steadyCue: null, cueKey: null })
    expect(hold.phase).toBe('hold')
    expect(hold.speak).toBe('breath')
    expect(hold.pill).toMatch(/^Hold · \d+s left$/)
    expect(hold.text).toMatch(/s left\.$/)
    // Release: final ~3 s.
    ;({ s, now } = run(s, now, 16000, 100))
    expect(remainingMs(s)).toBeLessThanOrEqual(3000)
    const release = beat(s, { cue: 'Bend your front knee a little more', score: 60, steadyCue: 'Bend your front knee a little more', cueKey: 'adjust_knee' })
    expect(release.phase).toBe('release')
    expect(release.text).toBe(poses[3].release)
  })
  it('advances a beginner who never reaches perfect alignment', () => {
    let s = practicing([0]) // Mountain, 20 s
    const { s: atZero, now } = run(s, 0, 20500, 50)
    expect(atZero.lifecycle.phase).toBe('completing')
    const end = finishHold(atZero, now)
    expect(end.index).toBe(1)
    expect(end.completed).toBe(1)
  })
  it('switches to a supportive hold instead of correcting forever', () => {
    let s = practicing([3]) // Warrior II, 25 s
    const { s: later } = run(s, 0, 13000, 50)
    const b = beat(later, { cue: 'Reach higher', score: 50, steadyCue: 'Reach higher', cueKey: 'reach_higher' })
    expect(b.phase).toBe('hold')
    expect(b.speak).toBe('breath')
    expect(b.text).not.toMatch(/Steady there/)
  })
})

describe('local voice commands and answers', () => {
  const snap = () => {
    const s = initial([3])
    const b = beat(s, { cue: null, score: 100, steadyCue: null, cueKey: null, demo: true })
    return snapshot(s, b, { cue: null, score: 100, guardrails: [], framing: 'full' })
  }
  it('recognises hold longer and easier instantly', () => {
    expect(localIntent('Hold longer', snap())).toEqual({ kind: 'command', action: 'hold longer' })
    expect(localIntent('please hold longer.', snap())).toEqual({ kind: 'command', action: 'hold longer' })
    expect(localIntent('Make this easier', snap())).toEqual({ kind: 'command', action: 'easier' })
    expect(localIntent('pause', snap())).toEqual({ kind: 'command', action: 'pause' })
    expect(localIntent('Next', snap())).toEqual({ kind: 'command', action: 'next' })
  })
  it('answers timing, next and breathing questions from the live snapshot', () => {
    const a = localIntent('How much longer?', snap())
    expect(a?.kind).toBe('answer')
    expect(a && a.kind === 'answer' && a.text).toContain('25 seconds left on this side')
    const n = localIntent("What's next?", snap())
    expect(n && n.kind === 'answer' && n.text).toContain('left side of Warrior II')
    const b = localIntent('How should I breathe?', snap())
    expect(b && b.kind === 'answer' && b.text).toBe(poses[3].breath)
    expect(localIntent('My shoulder feels tight, what should I do?', snap())).toBeNull()
  })
  it('hold longer adds 10 s to the current side only, easier shows the modification', () => {
    let s = initial([3])
    expect(targetMs(s)).toBe(25000)
    s = extendHold(s)
    expect(targetMs(s)).toBe(35000)
    expect(targetMs(s, 'LEFT')).toBe(25000)
    s = makeEasier(s)
    const b = beat(s, { cue: null, score: 100, steadyCue: null, cueKey: null, demo: true })
    expect(b.text).toBe(poses[3].modification)
    s = repeat(s)
    expect(s.practice.RIGHT).toBe(0)
    expect(s.easier).toBe(false)
  })
  it('knows the next side before the next pose', () => {
    expect(nextStep(initial([6, 0]))).toEqual({ nextPose: 'Tree', nextSide: 'left' })
    expect(nextStep(initial([0, 6]))).toEqual({ nextPose: 'Tree', nextSide: 'right' })
  })
})

describe('coach session context and live TTS', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })
  it('sanitizes and forwards the live session snapshot to Sarvam 105B', async () => {
    vi.stubEnv('SARVAM_API_KEY', 'test-only')
    const fetcher = vi.fn(async () =>
      Response.json({
        choices: [{ message: { content: JSON.stringify({ speech_text: 'About 12 seconds left.', caption_text: 'About 12 seconds left.', action: 'none' }) } }],
      }),
    )
    vi.stubGlobal('fetch', fetcher)
    const session = {
      pose: 'Warrior II', sanskrit: 'Virabhadrasana II', side: 'right', phase: 'hold',
      holdSeconds: 13, targetSeconds: 25, remainingSeconds: 12, poseIndex: 2, totalPoses: 5,
      nextPose: 'Warrior II', nextSide: 'left', breath: 'Breathe slowly.', modification: 'Shorten your stance.',
      framing: 'full', cue: null, score: 100, guardrails: [], paused: false, evil: 'drop me',
    }
    const res = await coach(new Request('https://x/api/coach', { method: 'POST', body: JSON.stringify({ text: 'How much longer?', language_code: 'en-IN', pose: 'Warrior II', session }) }))
    expect(res.status).toBe(200)
    const body = JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))
    const user = JSON.parse(body.messages.at(-1).content)
    expect(user.session).toMatchObject({ pose: 'Warrior II', phase: 'hold', remainingSeconds: 12, nextSide: 'left' })
    expect(user.session.evil).toBeUndefined()
    expect(body.messages[0].content).toContain('remainingSeconds')
    expect(body.messages[0].content).toContain('25 words')
    expect(sanitizeSession(null)).toBeUndefined()
  })
  it('selects Pro first for live replies and studio, with Flash as fallback', () => {
    expect(ttsModels({ fast: true })).toEqual(['bulbul:v4-pro', 'bulbul:v4-flash'])
    expect(ttsModels({ mode: 'live' })).toEqual(['bulbul:v4-pro', 'bulbul:v4-flash'])
    expect(ttsModels({})[0]).toBe('bulbul:v4-pro')
  })
  it('POST /api/tts with fast: true calls Bulbul v4 Pro', async () => {
    vi.stubEnv('SARVAM_API_KEY', 'test-only')
    const fetcher = vi.fn(async () => Response.json({ audios: ['AAAA'] }))
    vi.stubGlobal('fetch', fetcher)
    const res = await tts(new Request('https://x/api/tts', { method: 'POST', body: JSON.stringify({ text: 'Breathe', language_code: 'en-IN', fast: true }) }))
    expect(res.status).toBe(200)
    expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body)).model).toBe('bulbul:v4-pro')
  })
})
