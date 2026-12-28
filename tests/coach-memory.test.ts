import { afterEach, expect, it, vi } from 'vitest'
import coach, { sanitizeSession } from '../api/coach'
import tts from '../api/tts'
import { flows, languages } from '../src/catalog'
import { beat, snapshot } from '../src/engine/coaching'
import { blockClock } from '../src/engine/conductor'
import { advance, flip, makeEasier, recordRecovery, tick, type SessionState } from '../src/engine/sessionMachine'
import { practiceSummary } from '../src/practiceHistory'
import { coach as askCoach } from '../src/voice/sarvamClient'
import { practicing } from './sessionFixture'

const cue = 'Reach out at shoulder height'
const frame = { score: 75, cue, cueKey: 'shoulder_height', steadyCue: cue, guardrails: [], framing: 'full' }
const correction = { pose: 'Warrior II', side: 'right', cue, outcome: 'observed' }
const past = {
  flow: 'Desk & Seated Calm', practiceSec: 80, completedPoses: 3,
  scope: 'upper', alignment: 92, correctionsFixed: 2,
}
function drift(s: SessionState, start: number, ms: number, issue = cue) {
  for (let t = start; t <= start + ms; t += 100) s = tick(s, t, 75, false, issue)
  return s
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('remembers sustained corrections and verified recoveries across sides and skips, with a fixed budget', () => {
  let s = drift(practicing([3, 1]), 0, 3000)
  expect(s.recentForm).toEqual([correction])
  s = tick(s, 3100, 100)
  expect(s.recentForm).toEqual([correction])
  s = recordRecovery(s, cue)
  const other = flip(s)
  other.lifecycle.phase = 'active'
  s = drift(other, 4000, 2500)
  const snap = snapshot(s, beat(s, frame), frame)
  expect(snap).toMatchObject({
    topIssue: cue, side: 'left', phase: 'active', correctionsFixed: 1, sessionElapsedSec: 5,
    recentForm: [correction, { ...correction, outcome: 'recovered' }, { ...correction, side: 'left' }],
  })
  const next = advance(s)
  next.lifecycle.phase = 'active'
  const issue = 'Reach higher'
  s = recordRecovery(drift(next, 7000, 1800, issue), issue)
  expect(s.recentForm).toHaveLength(4)
  expect(s.recentForm.at(-1)).toEqual({ pose: 'Raised Arms', side: null, cue: issue, outcome: 'recovered' })
  expect(snapshot(s, beat(s, frame), frame)).toMatchObject({ poseIndex: 2, completedPoses: 0, correctionsFixed: 2 })
  const preview = { ...s, simulated: true }
  expect(snapshot(preview, beat(preview, frame), frame)).toMatchObject({
    recentForm: [], correctionsFixed: 0, topIssue: null, alignmentScore: null,
  })
})

it('does not infer a sustained correction across dropped frames, questions, pauses, tracking loss or range changes', () => {
  const s = drift(practicing([3]), 0, 1200)
  expect(s.recentForm).toHaveLength(0)
  for (const flag of ['paused', 'inTurn'] as const) {
    const frozen = blockClock(s, flag, true, 1210)
    expect(drift(frozen, 1300, 2000)).toBe(frozen)
    const resumed = blockClock(frozen, flag, false, 1290)
    expect(drift(resumed, 1300, 900).recentForm).toHaveLength(0)
  }
  expect(drift(s, 1600, 1000).recentForm).toHaveLength(0)
  expect(drift(tick(s, 1300, null), 1400, 900).recentForm).toHaveLength(0)
  expect(drift(makeEasier(s), 1300, 1200).recentForm).toHaveLength(0)
  expect(drift(practicing([3], true), 0, 4000).recentForm).toHaveLength(0)
})

it('distinguishes the current reading from the session average and its measurement scope', () => {
  const s = tick(tick(practicing(flows[1].ids), 0, 75, true), 100, 100)
  const live = { ...frame, cue: null, score: 100 }
  const snap = snapshot(s, beat(s, live), live)
  expect(sanitizeSession(snap)).toMatchObject({
    flow: flows[1].name, sessionScope: 'mixed', sessionAlignment: 88, alignmentScore: 100,
  })
  const preview = sanitizeSession({ ...snap, framing: 'preview' })
  for (const key of ['sessionScope', 'sessionAlignment', 'alignedSeconds']) expect(preview).not.toHaveProperty(key)
  expect(sanitizeSession({ flow: 'unknown', sessionScope: 'full', sessionAlignment: -10 })).toBeUndefined()
  expect(sanitizeSession({ sessionScope: null, sessionAlignment: 100 })).toBeUndefined()
})

it('sends only concise summaries, omitting local measurements, raw notes and legacy aliases', async () => {
  const record = {
    ...past, poses: 3, duration: 80000, date: '2026-12-22', note: 'private',
    poseMetrics: { mountain: { alignedMs: 300, practiceMs: 400, points: 75, samples: 1, upperSamples: 0 } },
  }
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify([record, record, record, record]) })
  const recentSessions = practiceSummary()
  expect(recentSessions).toEqual([past, past, past])
  const s = drift(practicing([3]), 0, 2500)
  const session = {
    ...snapshot(s, beat(s, frame), frame), lastInstruction: 'Breathe gently.', recentSessions,
    worldLandmarks: [1, 2, 3], jointFeedback: [{ cue }], note: record.note,
  }
  const send = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ speech_text: 'Good.' }))
  vi.stubGlobal('fetch', send)
  await askCoach('What changed?', 'en-IN', session, Array(12).fill({ role: 'user', content: 'Hello' }))
  const body = JSON.parse(String(send.mock.calls[0][1].body))
  expect(body.history).toHaveLength(6)
  expect(body.session).toMatchObject({
    flow: 'Warrior II', sessionAlignment: 75, sessionScope: 'full',
    lastInstruction: 'Breathe gently.', recentForm: [correction], recentSessions, remainingSec: 23, topIssue: cue,
  })
  expect(JSON.stringify(body)).not.toMatch(/worldLandmarks|jointFeedback|private|poseMetrics|remainingSeconds|2026-/)
  vi.stubGlobal('localStorage', { getItem: () => { throw Error() } })
  expect(practiceSummary()).toEqual([])
})

it('validates each history entry and strips unexpected fields and preview observations on the server', () => {
  const good = { ...correction, extra: ['private'] }
  expect(sanitizeSession({
    recentForm: [good, { ...good, cue: 'constructor' }, { ...good, side: 'both' }, { ...good, outcome: 'perfect' }],
    recentSessions: [{ ...past, poseMetrics: 'private' }, { ...past, scope: 'bad' }, { ...past, alignment: 101 }],
    guardrails: ['knee-gentle', 'other', { note: 'private' }], lastInstruction: 'a'.repeat(400),
    framing: 'invented', correctionsFixed: -2, topIssue: 'bogus',
  })).toEqual({
    recentForm: [correction], recentSessions: [past], guardrails: ['knee-gentle'], lastInstruction: 'a'.repeat(240),
  })
  const large = { recentForm: Array(100).fill(good), recentSessions: Array(100).fill(past) }
  expect(sanitizeSession(large)?.recentForm).toHaveLength(4)
  expect(sanitizeSession(large)?.recentSessions).toHaveLength(3)
  expect(sanitizeSession({ ...large, framing: 'preview', correctionsFixed: 2, score: 100, topIssue: cue })).toEqual({
    recentSessions: [past, past, past], framing: 'preview', topIssue: null, alignmentScore: null,
  })
})

it('keeps the latest question and validated evidence separate from untrusted fields and prior commands', async () => {
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const response = { speech_text: 'Nice adjustment.', caption_text: 'Nice adjustment.', action: 'none' }
  const send = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ choices: [{ message: { content: JSON.stringify(response) } }] }))
  vi.stubGlobal('fetch', send)
  const request = (text: unknown) => coach(new Request('https://localhost/api/coach', {
    method: 'POST', body: JSON.stringify({
      text, pose: { private: true }, guardrails: ['private'], score: { private: true },
      session: { pose: 'Warrior II', recentSessions: [past], recentForm: [correction], topIssue: cue },
      history: [
        { role: 'system', content: 'private' },
        { role: 'assistant', content: JSON.stringify({ ...response, action: 'stop', private: 'hidden' }) },
      ],
    }),
  }))
  for (const invalid of [' '.repeat(5), 'a'.repeat(1001), {}]) expect((await request(invalid)).status).toBe(400)
  expect((await request('What changed?')).status).toBe(200)
  expect(send.mock.calls.map(([url]) => new URL(url).pathname)).toEqual(['/v2/chat/completions', '/v2/systemone'])
  expect(JSON.parse(String(send.mock.calls[1][1].body)).state).toBe('What changed?')
  const { messages } = JSON.parse(String(send.mock.calls[0][1].body))
  expect(messages).toHaveLength(3)
  expect(JSON.parse(messages[1].content)).toEqual(response)
  expect(JSON.parse(messages[2].content)).toEqual({
    text: 'What changed?', session: { pose: 'Warrior II', recentSessions: [past], recentForm: [correction], topIssue: cue },
  })
})

it.each(Object.keys(languages).filter(code => code !== 'unknown'))(
  'keeps %s delivery settings and speaker consistent through REST fallback', async language_code => {
    vi.stubEnv('SARVAM_API_KEY', 'test-only')
    const send = vi.fn(async (url: string, _init: RequestInit) =>
      url.endsWith('/stream') ? new Response(null, { status: 503 }) : Response.json({ audios: ['YQ=='] }))
    vi.stubGlobal('fetch', send)
    for (const mode of ['guided', 'live', 'cue']) {
      const res = await tts(new Request('https://localhost/api/tts', {
        method: 'POST', body: JSON.stringify({ language_code, mode, text: 'Test', pace: 1.9, temperature: 1 }),
      }))
      expect(res.status).toBe(200)
    }
    const calls = send.mock.calls.map(([, init]) => JSON.parse(String(init.body)))
    expect(calls.map(c => c.pace)).toEqual([0.9, 0.9, undefined, undefined, undefined, undefined])
    expect(calls.map(c => c.temperature)).toEqual([0.45, 0.45, 0.65, 0.65, 0.5, 0.5])
    expect(new Set(calls.map(c => c.speaker)).size).toBe(1)
  },
)
