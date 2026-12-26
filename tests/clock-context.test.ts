import { afterEach, expect, it, vi } from 'vitest'
import coach, { sanitizeSession } from '../api/coach'
import { beat, guidedLines, localIntent, snapshot } from '../src/engine/coaching'
import { extendHold, flip, initial, tick } from '../src/engine/sessionMachine'
import { cueText } from '../src/voice/cues'

const live = {
  cue: null, score: 100, guardrails: [], framing: 'full', steadyCue: null, cueKey: null,
}

it('reports the actual seated hold on this side without crediting full-body alignment', () => {
  let s = initial([11])
  s.lifecycle.phase = 'active'
  for (let t = 0; t <= 4500; t += 500) s = tick(s, t, 100)
  expect(s.held.RIGHT).toBe(0)
  expect(snapshot(s, beat(s, live), live)).toMatchObject({ alignedSeconds: 3, partial: true })
  const left = flip(s)
  expect(snapshot(left, beat(left, live), live)).toMatchObject({ alignedSeconds: 0, partial: true })
})

it('reads the current side and exact countdown from the store even with a stale beat', () => {
  const s = extendHold(flip(initial([5, 1], false, ['shoulder-gentle'])))
  const oldBeat = beat(s, live)
  s.lifecycle.phase = 'active'
  s.practice = { LEFT: 12345, RIGHT: 20000 }
  const guardrails = ['shoulder-gentle']
  const context = snapshot(s, oldBeat, { ...live, guardrails, cue: 'Lean toward your left', score: 75 })
  const { setup, breath, modification, release } = guidedLines('standing-side-bend', 'en-IN', guardrails, 'LEFT')
  expect(context).toMatchObject({
    phase: 'active', side: 'left', pose: 'Standing Side Bend', nextPose: 'Five-Pointed Star',
    targetSec: 30, elapsedSec: 12, remainingSec: 18, remainingSeconds: 18,
    alignmentScore: 75, topIssue: 'Lean toward your left',
    adaptationReason: s.adaptationReason, howToSteps: { setup, breath, modification, release },
  })
  expect(context.adaptationReason).toContain('Raised Arms')
  expect(localIntent('How to do this pose?', context)).toEqual({ kind: 'answer', text: setup })
  expect(localIntent('How much time is left?', context)).toMatchObject({ text: '18 seconds left on this side.' })
})

it.each([
  ['en-IN', 'How do I do this?', 'Am I doing it right?', 'How much time is left?', 'about to begin'],
  ['hi-IN', 'यह आसन कैसे करें?', 'क्या मैं सही कर रहा हूँ?', 'कितना समय बचा है?', 'शुरू होने वाला है'],
  ['te-IN', 'ఈ ఆసనం ఎలా చేయాలి?', 'నేను సరిగ్గా చేస్తున్నానా?', 'ఎంత సమయం ఉంది?', 'త్వరలో మొదలవుతుంది'],
] as const)('answers entry, how-to and alignment questions immediately in %s', (language, how, right, time, beginning) => {
  const s = initial([3])
  for (const phase of ['settling', 'intro'] as const) {
    s.lifecycle.phase = phase
    const snap = snapshot(s, beat(s, live), { ...live, language })
    expect(snap).toMatchObject({ phase, remainingSec: 25, elapsedSec: 0 })
    const reply = localIntent(time, snap)
    expect(reply).toMatchObject({ text: expect.stringContaining(beginning) })
    expect(reply).toMatchObject({ text: expect.stringContaining('25') })
  }
  s.lifecycle.phase = 'active'
  s.practice.RIGHT = 24001
  const snap = snapshot(s, beat(s, live), { ...live, language })
  expect(localIntent(time, snap)).toMatchObject({ text: expect.stringContaining('1') })
  expect(localIntent(how, snap)).toEqual({ kind: 'answer', text: snap.howToSteps.setup })
  // A correction observed while the question was asked must still override a deeper bend.
  const cue = 'Straighten your front knee slightly'
  const overBent = snapshot(s, beat(s, live), { ...live, language, score: 70, cue })
  for (const question of [how, right])
    expect(localIntent(question, overBent)).toEqual({ kind: 'answer', text: cueText('ease_front_knee', language) })
})

it('replies in the detected language before a UI language change and preserves side direction', () => {
  const s = flip(initial([5]))
  const snap = snapshot(s, beat(s, live), live)
  expect(localIntent('इसे कैसे करूँ?', snap)).toMatchObject({
    text: guidedLines('standing-side-bend', 'hi-IN', [], 'LEFT').setup,
  })
  expect(localIntent('idi ela cheyali', snap)).toMatchObject({
    text: guidedLines('standing-side-bend', 'te-IN', [], 'LEFT').setup,
  })
})

it('answers what follows this side before directing a student to the next pose', () => {
  const s = initial([3, 8])
  const snap = snapshot(s, beat(s, live), live)
  expect(localIntent('What’s next?', snap)).toMatchObject({ text: expect.stringContaining('left side of Warrior II') })
  expect(localIntent('इसके बाद क्या है?', snap)).toMatchObject({ text: expect.stringContaining('बाईं ओर') })
  expect(localIntent('తర్వాత ఏంటి?', snap)).toMatchObject({ text: expect.stringContaining('ఎడమ వైపు') })
  s.practice.RIGHT = 25000
  const other = flip(s)
  expect(snapshot(other, beat(other, live), live)).toMatchObject({ nextPose: 'Chair', nextSide: null })
})

it('never confirms whole-pose alignment in preview, partial or missing frames', () => {
  const s = initial([0])
  s.lifecycle.phase = 'active'
  const b = beat(s, live)
  const question = 'Am I doing this correctly?'
  const preview = snapshot({ ...s, simulated: true }, b, live)
  expect(preview).toMatchObject({ alignmentScore: null, topIssue: null, framing: 'preview' })
  expect(localIntent(question, preview)).toMatchObject({ text: expect.stringContaining('camera is off') })
  const partial = snapshot(s, b, { ...live, partial: true })
  expect(localIntent(question, partial)).toMatchObject({ text: expect.stringContaining('only check your upper body') })
  const missing = snapshot(s, b, { ...live, score: null, framing: 'none' })
  expect(localIntent(question, missing)).toMatchObject({ text: cueText('step_into_view', 'en-IN') })
})

it('sanitizes clock fields, limits instruction text and rejects extraneous nested data', () => {
  const clean = sanitizeSession({
    phase: 'invented', elapsedSec: NaN, remainingSec: -1, side: 'any', alignmentScore: 200,
    targetSec: 20, topIssue: null,
    howToSteps: { setup: 'x'.repeat(900), modification: [], untrusted: 'discard me' },
  })
  expect(clean).toEqual({ targetSec: 20, topIssue: null, howToSteps: { setup: 'x'.repeat(240) } })
  for (const phase of ['settling', 'intro', 'active', 'completing', 'transition', 'done'])
    expect(sanitizeSession({ phase })).toEqual({ phase })
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('instructs Sarvam 105B to use the same clock, how-to steps and alignment as local answers', async () => {
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const send = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ choices: [{ message: { content: JSON.stringify({
      speech_text: 'Take a breath.', caption_text: 'Take a breath.', action: 'none',
    }) } }] }))
  vi.stubGlobal('fetch', send)
  const s = initial([3])
  s.lifecycle.phase = 'intro'
  const session = snapshot(s, beat(s, live), live)
  const res = await coach(new Request('https://localhost/api/coach', {
    method: 'POST',
    body: JSON.stringify({ text: 'How do I enter this asana?', language_code: 'en-IN', session }),
  }))
  expect(res.status).toBe(200)
  const { model, messages } = JSON.parse(String(send.mock.calls[0][1].body))
  expect(model).toBe('sarvam-105b-conversations')
  expect(JSON.parse(messages.at(-1).content).session).toMatchObject({
    phase: 'intro', pose: 'Warrior II', side: 'right', elapsedSec: 0, remainingSec: 25, targetSec: 25,
    nextPose: 'Warrior II', nextSide: 'left', alignmentScore: 100, topIssue: null, howToSteps: session.howToSteps,
  })
  for (const term of ['remainingSec', 'settling', 'intro', 'about to begin', 'howToSteps.setup', 'topIssue', 'alignmentScore'])
    expect(messages[0].content).toContain(term)
})
