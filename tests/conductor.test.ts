import { afterEach, expect, it, vi } from 'vitest'
import manifest from '../public/audio/cues/manifest.json'
import { poses, type Language } from '../src/catalog'
import { beat, freshDrift, guidedLines, trackDrift } from '../src/engine/coaching'
import { evaluatePose, evaluatePoseFrame } from '../src/engine/poseEvaluator'
import { guideTargets } from '../src/engine/angleGuide'
import { coachLanguage } from '../src/engine/coachLanguage'
import { flowCopy } from '../src/engine/scripts/flows'
import { feedbackLines } from '../src/engine/scripts/feedback'
import { poseName } from '../src/engine/guidedLines'
import {
  activeLine, blockClock, boundaryLine, control, fitsHold, pulse,
} from '../src/engine/conductor'
import { initial, remainingMs, tick, tickPreview } from '../src/engine/sessionMachine'
import { cueText } from '../src/voice/cues'
import { cachedSpeech, decodedSpeech } from '../src/voice/speechAudio'
import { guidanceLanguage } from '../src/voice/useVoice'
import { ringBowl } from '../src/voice/bowl'
import { Reinforcement } from '../src/engine/reinforcement'
import { guideCaption, voicePresentation } from '../src/voice/sessionGuide'
import { studio } from './guideFixture'
import { practicing } from './sessionFixture'
import { fixture, handsOnHips } from './poseFixtures'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const clear = { cue: null, score: 100, steadyCue: null, cueKey: null }
const mediaLabel = (cue: { text: string; url?: string }) => cue.url ?? cue.text

it.each([false, true])('waits two seconds after stage readiness and for actual intro end (preview=%s)', async simulated => {
  const h = studio(initial([0], simulated))
  h.options.enabled = false
  await h.step(12000) // permission prompt + calibration
  h.options.enabled = true
  await h.step()
  expect(h.heard).toEqual([])
  await h.step(1999)
  expect(h.fetcher.mock.calls.every(([, init]) => init.priority === 'low')).toBe(true)
  expect(h.heard).toEqual([])
  expect(h.state().lifecycle.phase).toBe('settling')
  await h.step(1)
  expect(h.heard).toEqual([poses[0].setup])
  expect(h.state().lifecycle.phase).toBe('intro')
  await h.step(4600) // an actual source can outlive the loading timeout
  for (const t of [0, 300, 600, 900])
    h.store.setState(s => tick(s, t, 100))
  expect(h.state()).toMatchObject({ elapsed: 0, samples: 0 })
  h.end()
  expect(h.state().lifecycle.phase).toBe('active')
  expect(remainingMs(h.state())).toBe(20000)
})

it.each([
  ['en-IN', 'Take a breath'], ['hi-IN', 'साँस'], ['te-IN', 'శ్వాస'],
] as const)('shows a silent arrival in %s', (language, text) => {
  const h = studio(initial([0]), language)
  expect(guideCaption(h.state(), h.view()).text).toContain(text)
  expect(boundaryLine(h.state(), 99999)).toBeNull()
})

it('uses a bounded fallback for a silent device and freezes deadlines through nested pause and dialogue', () => {
  let s = pulse(initial([0], true), 0)
  s = blockClock(s, 'paused', true, 1000)
  s = blockClock(s, 'inTurn', true, 1500)
  s = blockClock(s, 'paused', false, 2000)
  expect(pulse(s, 9000)).toBe(s)
  s = blockClock(s, 'inTurn', false, 10000)
  expect(pulse(s, 10999).lifecycle.phase).toBe('settling')
  s = pulse(s, 11000)
  expect(pulse(s, 15499).lifecycle.phase).toBe('intro')
  s = pulse(s, 15500)
  expect(s.lifecycle.phase).toBe('active')
  s = tickPreview({ ...s, last: 15500, practice: { RIGHT: 19900, LEFT: 0 } }, 15600)
  expect(s.lifecycle.phase).toBe('completing')
  s = pulse(s, 20600)
  expect(s.lifecycle.phase).toBe('transition')
  s = pulse(s, 25750)
  expect(s.lifecycle.phase).toBe('done')
  expect(s.completed).toBe(1)
})

it('reserves the last four seconds for short safety instructions', () => {
  const s = practicing([0])
  const correction = { ...beat(s, clear), speak: 'correction' as const, cueKey: 'ease_right_knee' }
  s.practice.RIGHT = 16000
  expect(activeLine(s, correction, Infinity)).toBe('ease_right_knee')
  expect(fitsHold(s, 3.5)).toBe(true)
  expect(fitsHold(s, 3.501)).toBe(false)
  s.practice.RIGHT++
  expect(fitsHold(s, 0.2)).toBe(false)
  expect(activeLine(s, correction, 0)).toBe('ease_right_knee')
  expect(activeLine(s, { ...correction, cueKey: 'bend_right_knee' }, Infinity)).toBeNull()
  expect(activeLine(s, { ...correction, speak: 'breath' }, Infinity)).toBeNull()
  s.practice.RIGHT = 10000
  const hold = beat(s, clear)
  expect(activeLine(s, hold, 3999)).toBeNull()
  expect(activeLine(s, hold, 4000)).toBe('breath')
})

it('speaks at most one midpoint breath and keeps the final three seconds quiet', async () => {
  const s = practicing([1], true)
  s.practice.RIGHT = 9900
  const h = studio(s)
  await h.step()
  expect(h.heard).toEqual([])
  await h.step(100)
  expect(h.heard).toEqual([poses[1].breath])
  h.end()
  for (let i = 0; i < 9; ++i) await h.step(1000)
  expect(h.heard).toHaveLength(1)
  expect(guideCaption(h.state(), h.view()).text).not.toBe(poses[1].release)
  expect(remainingMs(h.state())).toBe(1000)
})

it.each([2, 9])('speaks the easier instruction for pose %i once on click and leaves voice requests to the reply', async id => {
  const h = studio(practicing([id], true), 'te-IN')
  h.command('easier')
  const text = guidedLines(poses[id].slug, 'te-IN', [], 'RIGHT', true).modification
  await h.step()
  expect(h.heard).toEqual([text])
  expect(guideCaption(h.state(), h.view()).text).toBe(text)
  h.end()
  await h.step(1000)
  expect(h.heard).toEqual([text])
  h.guide.close()

  const voice = studio(practicing([id], true), 'te-IN')
  const ticket = voice.guide.listen()!
  voice.store.setState(s => control(s, 'easier', performance.now()))
  voice.player.finish(ticket, true)
  await voice.step(9000)
  expect(voice.heard).toEqual([])
  voice.guide.close()
})

it.each([0, 3])('stops an overrun at zero and waits for release, silence and the next intro (pose %i)', async id => {
  const s = practicing([id, 1], true)
  s.practice.RIGHT = poses[id].holdSeconds * 1000 - 100
  s.last = 0
  const h = studio(s)
  const old = h.player.automatic()!
  await h.player.play(old, h.context, { label: 'Overrun' } as unknown as AudioBuffer, 'Overrun', vi.fn())
  await h.step(100)
  expect(h.state()).toMatchObject({ index: 0, side: 'RIGHT', lifecycle: { phase: 'completing' } })
  expect(old.signal.aborted).toBe(true)
  expect(h.player.activeAudioCount).toBe(0)
  await h.step(649)
  expect(h.heard).toEqual(['Overrun'])
  await h.step(1)
  expect(h.heard[1]).toBe(id === 3 ? '/audio/cues/en-IN/switch_sides.mp3' : poses[0].release)
  await h.step(3000)
  expect(h.heard).toHaveLength(2)
  expect(remainingMs(h.state())).toBe(0)
  expect(h.state().index).toBe(0)
  h.end()
  await h.step(649)
  expect(h.state().lifecycle.phase).toBe('transition')
  await h.step(1)
  expect(h.state()).toMatchObject({
    index: id === 3 ? 0 : 1, side: id === 3 ? 'LEFT' : 'RIGHT', lifecycle: { phase: 'intro' },
  })
  await h.step()
  expect(h.heard[2]).toBe(id === 3 ? guidedLines('warrior-ii', 'en-IN', [], 'LEFT').setup : guidedLines('raised-arms', 'en-IN').transition)
  await h.step(1000)
  expect(h.state().practice[h.state().side]).toBe(0)
  h.end()
  await h.step()
  await h.step(500)
  expect(h.state().practice[h.state().side]).toBe(500)
  expect(h.heard).toHaveLength(3)
})

it('finishes the final release and session_complete exactly once even if the user leaves frame', async () => {
  const s = practicing([8])
  s.practice.RIGHT = 14900
  s.last = 0
  const h = studio(s)
  vi.advanceTimersByTime(100)
  h.store.setState(current => tick(current, performance.now(), 80))
  await h.step(499)
  expect(h.heard).toHaveLength(0)
  await h.step(1)
  expect(h.heard).toEqual([poses[8].release])
  h.options.framed = false
  h.guide.sync()
  expect(h.player.playing).toBe(true)
  h.end()
  await h.step(649)
  expect(h.heard).toHaveLength(1)
  await h.step(1)
  expect(h.heard).toEqual([poses[8].release, 'You completed 1 pose. Well done. Take a moment to rest.'])
  await h.step(2000)
  expect(h.state().lifecycle.phase).toBe('transition')
  h.end()
  await h.step(8000)
  expect(h.heard).toHaveLength(2)
  expect(h.state()).toMatchObject({ completed: 1, lifecycle: { phase: 'done' } })
})

it.each([true, false])('freezes a nearly finished hold through capture, thinking and the spoken answer (preview=%s)', async simulated => {
  const s = practicing([2], simulated)
  s.last = 0
  s.practice.RIGHT = 19800
  const h = studio(s)
  const ticket = h.guide.listen()!
  expect(h.state().inTurn).toBe(true)
  await h.step(5000)
  h.store.setState(current => tick(current, 5000, 70))
  expect(h.heard).toHaveLength(0)
  await h.player.play(ticket, h.context, { label: 'Reply' } as unknown as AudioBuffer, 'Reply', vi.fn())
  await h.step(2000)
  expect(remainingMs(h.state())).toBe(200)
  expect(h.heard).toEqual(['Reply'])
  h.end()
  expect(h.state().inTurn).toBe(false)
  for (const dt of [0, 200]) {
    await h.step(dt)
    h.store.setState(current => tick(current, performance.now(), 80))
  }
  expect(h.state().lifecycle.phase).toBe('completing')
  await h.step(500)
  expect(h.heard).toEqual(['Reply', poses[2].release])
})

it('mic and Space interruptions silence a cue immediately and release the clock on silence or a stalled reply', async () => {
  const h = studio(practicing([0], true))
  const old = h.player.automatic()!
  await h.player.play(old, h.context, { label: 'Cue' } as unknown as AudioBuffer, 'Cue', vi.fn())
  h.guide.interrupt(true)
  expect(h.player.playing).toBe(false)
  expect(h.state().inTurn).toBe(true)
  await h.step(4999)
  expect(h.state().elapsed).toBe(0)
  await h.step(1)
  expect(h.state().inTurn).toBe(false)
  const ticket = h.guide.listen()!
  h.player.expireReply(ticket, 12000)
  await h.step(12000)
  expect(ticket.signal.aborted).toBe(true)
  expect(h.state().inTurn).toBe(false)
})

it.each(['next', 'skip', 'flip', 'repeat', 'stop'])('manual %s revokes a playing intro and cannot strand the timer', async action => {
  const h = studio(initial([6, 0], true))
  await h.step()
  await h.step(2000)
  expect(h.player.playing).toBe(true)
  h.command(action)
  expect(h.player.activeAudioCount).toBe(0)
  expect(h.state().lifecycle.phase).toBe(action === 'stop' ? 'done' : 'intro')
  await h.step(700)
  if (action === 'stop') {
    expect(h.heard).toHaveLength(1)
  } else {
    expect(h.heard).toHaveLength(2)
    h.end()
    expect(h.state().lifecycle.phase).toBe('active')
  }
})

it('a skipped intro aborts the real TTS request and discards a late success after the next intro starts', async () => {
  const h = studio(initial([7, 4], true), 'hi-IN')
  let resolve!: (response: Response) => void
  // The arrival lookahead now includes this pose's own intro. Fail those
  // background requests so the intro still needs a foreground fetch, and hold
  // only that first foreground request open.
  let held = false
  h.fetcher.mockImplementation(async (_url: string, init: RequestInit) => {
    if (init.priority === 'low') return new Response(null, { status: 503 })
    if (!held) {
      held = true
      return new Promise<Response>(done => { resolve = done })
    }
    return Response.json({ audios: [Buffer.from(JSON.parse(String(init.body)).text).toString('base64')] })
  })
  await h.step() // Only the low-priority lookahead may run in settling.
  await h.step(2000)
  const signal = h.fetcher.mock.calls.find(([, options]) => options.priority !== 'low')![1].signal!
  expect(signal.aborted).toBe(false)
  h.command('next')
  expect(signal.aborted).toBe(true)
  await h.step(100)
  resolve(Response.json({ audios: [btoa('Old intro')] }))
  await h.step(100)
  expect(h.heard).toEqual([guidedLines('goddess', 'hi-IN').transition])
  expect(h.player.activeAudioCount).toBe(1)
})

it('restarts the arrival clock when a camera prompt replaces an opening preview', async () => {
  const h = studio(initial([0], true))
  await h.step()
  await h.step(1500)
  h.options.enabled = false
  h.guide.sync()
  await h.step(12000)
  h.options.enabled = true
  await h.step()
  await h.step(1999)
  expect(h.heard).toEqual([])
  await h.step(1)
  expect(h.heard).toEqual([poses[0].setup])
})

it('revokes an unresponsive intro at its deadline and ignores a late audio device resume', async () => {
  const h = studio(initial([4], true))
  let resume!: () => void
  Object.assign(h.context, {
    state: 'suspended',
    resume: () => new Promise<void>(done => { resume = done }),
  })
  await h.step()
  await h.step(2000)
  expect(h.player.automaticPending).toBe(true)
  await h.step(4500)
  expect(h.state().lifecycle.phase).toBe('active')
  expect(h.player.automaticPending).toBe(false)
  Object.assign(h.context, { state: 'running' })
  resume()
  await h.step(100)
  expect(h.heard).toHaveLength(0)
})

it('rescues a reply whose onended is lost, without letting an old timeout interrupt a new question', async () => {
  const h = studio(practicing([1]))
  const ticket = h.guide.listen()!
  h.player.expireReply(ticket, 12000)
  await h.player.play(ticket, h.context, { duration: 2, label: 'A' } as unknown as AudioBuffer, 'A', vi.fn())
  await h.step(3500)
  expect(h.state().inTurn).toBe(false)
  expect(h.player.activeAudioCount).toBe(0)
  await h.step(500)
  const next = h.guide.listen()!
  await h.step(10000)
  expect(h.player.owns(next)).toBe(true)
  h.player.finish(next)
})

it('retains a finished pose on manual exit during release but never credits a skipped side', () => {
  for (const id of [0, 3]) {
    const s = practicing([id])
    s.last = 0
    s.practice.RIGHT = poses[id].holdSeconds * 1000 - 100
    const atZero = tick(s, 100, 80)
    for (const action of ['next', 'stop'])
      expect(control(atZero, action, 200).completed).toBe(id === 0 ? 1 : 0)
  }
})

it('runs a complete Telugu preview with one release, one intro and one breath per side, then a single sign-off', async () => {
  const h = studio(initial([5, 8], true), 'te-IN')
  const expected: string[] = []
  for (const side of ['RIGHT', 'LEFT'] as const) {
    const lines = guidedLines('standing-side-bend', 'te-IN', [], side)
    expected.push(lines.setup, lines.breath, lines.release)
  }
  const chair = guidedLines('chair', 'te-IN')
  expected.push(chair.transition, chair.breath, chair.release, 'మీరు 2 ఆసనాలు చూశారు. బాగుంది. కాసేపు విశ్రాంతి తీసుకోండి.')
  for (let i = 0; i < 1000 && h.state().lifecycle.phase !== 'done'; i++) {
    await h.step(100)
    if (h.player.playing) {
      await h.step(1000)
      h.end()
    }
  }
  expect(h.heard).toEqual(expected)
  expect(h.state()).toMatchObject({
    lifecycle: { phase: 'done' }, completed: 2, elapsed: 55000, samples: 0, total: 0,
  })
})

it.each([
  'Straighten your back leg',
  'Straighten your front knee slightly',
])('keeps the original cue while the localized clip for "%s" finishes', async cue => {
  const s = practicing([3])
  s.last = 0
  s.practice.RIGHT = 6000
  const h = studio(s, 'hi-IN')
  h.options.issue = cue
  await h.step()
  expect(h.player.playing).toBe(true)
  expect(h.spokenCue).toBe(cue)
  h.options.issue = 'Reach out at shoulder height'
  h.options.steady = false
  h.guide.sync()
  expect(h.view().steadyCue).toBeNull()
  expect(h.spokenCue).toBe(cue)
  h.end()
  expect(h.spokenCue).toBeUndefined()
  h.guide.close()
})

it('aborts a pending bend as soon as knee priority reverses, before the next clock tick', async () => {
  const s = practicing([4])
  s.last = 0
  s.practice.RIGHT = 6000
  const h = studio(s)
  h.options.issue = 'Bend your right knee a little more'
  let resolve!: (response: Response) => void
  h.fetcher.mockReturnValueOnce(new Promise<Response>(done => { resolve = done }))
  await h.step()
  const old = h.fetcher.mock.calls[0][1].signal!
  h.options.issue = 'Straighten your right knee slightly'
  h.guide.sync()
  expect(old.aborted).toBe(true)
  await h.step()
  resolve(new Response('Old instruction'))
  await h.step(100)
  expect(h.heard).toEqual([mediaLabel(manifest['en-IN'].ease_right_knee)])
})

it.each([3900, 1700])('budgets the entire short safety instruction with %i ms left', async remaining => {
  const s = practicing([6])
  s.last = 0
  s.practice.RIGHT = 20000 - remaining
  const h = studio(s)
  h.options.issue = 'Straighten your left knee slightly'
  await h.step()
  expect(h.heard).toEqual(remaining >= 1800 ? [mediaLabel(manifest['en-IN'].release_gently)] : [])
  expect(h.player.playing).toBe(remaining >= 1800)
  expect(h.player.automaticPending).toBe(remaining >= 1800)
  expect(guideCaption(h.state(), h.view()).text).toBe(manifest['en-IN'].ease_left_knee.text)
  expect(remainingMs(h.state())).toBe(remaining)
  h.guide.close()
})

it('preloads only upcoming guidance, decodes once and stays silent until the intro', async () => {
  const h = studio(initial('desk-reset', true), 'kn-IN')
  const decode = vi.spyOn(h.context, 'decodeAudioData')
  await h.step()
  await h.step(100)
  await h.step(100)
  const lines = [
    flowCopy('desk-reset', 'kn-IN').announcement + ' ' + guidedLines('seated-namaste', 'kn-IN').setup,
    guidedLines('seated-namaste', 'kn-IN').release,
    guidedLines('seated-cactus', 'kn-IN').transition,
  ]
  expect(h.fetcher.mock.calls.map(([url, init]) => {
    expect(url).toBe('/api/tts')
    expect(init.priority).toBe('low')
    return JSON.parse(String(init.body)).text
  })).toEqual(lines)
  for (const line of lines) await cachedSpeech(h.context, 'kn-IN', line)
  expect(h.fetcher).toHaveBeenCalledTimes(3)
  expect(decode).toHaveBeenCalledTimes(3)
  expect(h.player.automaticPending).toBe(false)
  expect(h.heard).toEqual([])
  await h.step(1800)
  expect(h.heard).toEqual([lines[0]])
  h.guide.close()
})

it('warms one localized retry only after guidance and only with a microphone', async () => {
  const h = studio(practicing([12], true), 'od-IN')
  const retry = coachLanguage('od-IN').retry
  for (let i = 0; i < 4; i++) await h.step(100)
  expect(decodedSpeech('od-IN', retry)).toBeUndefined()
  h.options.micOn = true
  await h.step(100)
  await h.step(100)
  const texts = h.fetcher.mock.calls.map(([, init]) => JSON.parse(String(init.body)).text)
  expect(texts).toEqual([
    guidedLines('seated-cactus', 'od-IN').release, coachLanguage('od-IN').previewRecap(1), retry,
  ])
  expect(decodedSpeech('od-IN', retry)).toBeDefined()
  expect(h.heard).toEqual([])
  h.guide.close()
})

it('promotes a 2.2 second intro request and waits for one actual playback before counting down', async () => {
  const h = studio(initial([12, 10], true), 'pa-IN')
  const intro = guidedLines('seated-cactus', 'pa-IN').setup
  let resolve!: (r: Response) => void
  h.fetcher.mockReturnValueOnce(new Promise(r => { resolve = r }))
  await h.step()
  const signal = h.fetcher.mock.calls[0][1].signal!
  await h.step(900)
  expect(h.fetcher).toHaveBeenCalledOnce()
  expect(signal.aborted).toBe(false)
  await h.step(1100)
  expect(signal.aborted).toBe(false)
  expect(h.state().lifecycle.phase).toBe('intro')
  await h.step(200)
  expect(h.heard).toEqual([])
  expect(remainingMs(h.state())).toBe(20000)
  resolve(Response.json({ audios: [Buffer.from(intro).toString('base64')] }))
  await h.step()
  await h.step(500)
  expect(h.fetcher).toHaveBeenCalledOnce()
  expect(h.heard).toEqual([intro])
  expect(remainingMs(h.state())).toBe(20000)
  h.end()
  expect(h.state().lifecycle.phase).toBe('active')
  await h.step()
  await h.step(100)
  expect(remainingMs(h.state())).toBe(19900)
  expect(h.heard).toEqual([intro])
  h.guide.close()
})

it('aborts unrelated background speech without delaying a foreground line', async () => {
  const h = studio(practicing([0], true), 'mr-IN')
  let finish!: (r: Response) => void
  h.fetcher.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  await h.step()
  const pending = h.fetcher.mock.calls[0][1].signal!
  expect(pending.aborted).toBe(false)
  h.store.setState({ practice: { LEFT: 0, RIGHT: 10000 } })
  await h.step()
  expect(pending.aborted).toBe(true)
  expect(h.heard).toEqual([guidedLines('mountain', 'mr-IN').breath])
  finish(Response.json({ audios: [btoa('late')] }))
  await h.step()
  expect(h.heard).toHaveLength(1)
  h.guide.close()
})

it('cancels a promoted intro on skip and ignores late background data after close', async () => {
  const h = studio(initial([11, 10], true), 'pa-IN')
  let resolve!: (r: Response) => void
  h.fetcher.mockReturnValueOnce(new Promise(r => { resolve = r }))
  await h.step()
  const signal = h.fetcher.mock.calls[0][1].signal!
  await h.step(2000)
  expect(signal.aborted).toBe(false)
  h.command('next')
  expect(signal.aborted).toBe(true)
  await h.step()
  expect(h.heard).toEqual([guidedLines('seated-namaste', 'pa-IN').transition])
  h.end()
  const decode = vi.spyOn(h.context, 'decodeAudioData')
  let late!: (r: Response) => void
  h.fetcher.mockReturnValueOnce(new Promise(r => { late = r }))
  await h.step()
  const pending = h.fetcher.mock.calls.at(-1)![1].signal!
  h.guide.close()
  expect(pending.aborted).toBe(true)
  resolve(Response.json({ audios: [btoa('expired')] }))
  late(Response.json({ audios: [btoa('late')] }))
  await vi.advanceTimersByTimeAsync(0)
  expect(decode).not.toHaveBeenCalled()
  expect(h.heard).toHaveLength(1)
})

it('changes active captions, corrections and lookahead on the next auto-detected question', async () => {
  const s = practicing([10, 12])
  s.practice.RIGHT = 6500
  s.last = 0
  const h = studio(s, 'gu-IN')
  await h.step()
  const ticket = h.guide.listen()!
  h.options.language = guidanceLanguage('unknown', h.options.language, 'ml-IN')
  h.guide.sync()
  expect(h.player.owns(ticket)).toBe(true)
  h.player.finish(ticket, true)
  h.options.issue = 'Sit tall'
  h.store.setState({ last: 100 })
  await h.step(100)
  await h.step(100)
  expect(h.heard).toEqual([])
  expect(guideCaption(h.state(), h.view()).text).toBe(cueText('sit_tall', 'ml-IN'))
  const bodies = h.fetcher.mock.calls.map(([, init]) => JSON.parse(String(init.body)))
  expect(bodies.map(b => b.language_code)).toEqual(['gu-IN', 'ml-IN', 'ml-IN'])
  expect(bodies[1].text).toBe(guidedLines('seated-namaste', 'ml-IN').release)
  expect(bodies[2].text).toBe(guidedLines('seated-cactus', 'ml-IN').transition)
  await h.step(7800)
  expect(h.heard).toEqual([mediaLabel(manifest['ml-IN'].sit_tall)])
  h.guide.close()
})

const check = (ok: boolean | null) => [{ ids: [11, 13, 15], ok }]

// Advance the camera independently of the audio scheduler.
function observeFrame(h: ReturnType<typeof studio>, ok: boolean | null, ms: number) {
  vi.advanceTimersByTime(ms)
  h.options.rules = check(ok)
  h.store.setState({ last: performance.now() })
}

function sustainedIssue(h: ReturnType<typeof studio>, delay = 0) {
  observeFrame(h, false, delay)
  for (let i = 0; i < 7; i++) observeFrame(h, false, 200)
  observeFrame(h, true, 100)
}

it('discards a failed observation after a camera gap even with fresh recovery frames', async () => {
  const h = studio({ ...practicing([10]), last: 0 })
  observeFrame(h, false, 0)
  for (const ms of [10000, 250, 250]) observeFrame(h, true, ms)
  await h.step()
  expect(h.state().correctionsFixed).toBe(0)
  expect(h.heard).toEqual([])
  h.guide.close()
})

it('counts stable recoveries once per fix even between spoken affirmations', async () => {
  const h = studio({ ...practicing([10]), last: 0 })
  const observe = (ok: boolean | null, ms: number) => observeFrame(h, ok, ms)
  sustainedIssue(h)
  observe(true, 250)
  observe(true, 249)
  await h.step()
  expect(h.state().correctionsFixed).toBe(0)
  observe(true, 1)
  await h.step()
  expect(h.state().correctionsFixed).toBe(1)
  h.end()
  observe(true, 500)
  sustainedIssue(h, 500)
  observe(true, 250)
  observe(true, 250)
  await h.step()
  expect(h.state().correctionsFixed).toBe(2)
  expect(h.heard).toHaveLength(1)
  observe(false, 100)
  observe(null, 1800)
  observe(true, 500)
  observe(true, 250)
  observe(true, 250)
  await h.step()
  expect(h.state().correctionsFixed).toBe(2)
  h.guide.close()
})

it('cannot convert a single successful camera frame into a recovery on later clock ticks or renders', async () => {
  const h = studio({ ...practicing([10]), last: 0 })
  sustainedIssue(h)
  for (let i = 0; i < 10; i++) {
    await h.step(100)
    h.guide.sync()
  }
  observeFrame(h, true, 0)
  await h.step()
  expect(h.state().correctionsFixed).toBe(0)
  expect(h.heard).toEqual([])
  h.guide.close()
})

it.each([false, null, undefined])('discards a broken series of successful frames (%s)', gap => {
  const gate = new Reinforcement()
  for (let t = 0; t < 1600; t += 200) gate.observe(check(false), t)
  gate.observe(check(true), 1600)
  gate.observe(gap === undefined ? undefined : check(gap), 1850)
  gate.observe(check(true), 2100)
  expect(gate.takeRecovery(2100)).toBe(false)
  expect(gate.ready(2100, Infinity)).toBe(false)
})

it('only affirms a persistent visible issue after stable recovery and enforces both cooldowns', () => {
  const gate = new Reinforcement()
  gate.observe(check(false), 0)
  gate.observe(check(true), 1000)
  expect(gate.ready(2000, Infinity)).toBe(false)
  gate.observe(check(false), 2500)
  gate.observe(check(null), 4500)
  gate.observe(check(true), 5000)
  expect(gate.ready(6000, Infinity)).toBe(false)
  for (let t = 6500; t < 8000; t += 250) gate.observe(check(false), t)
  gate.observe(check(true), 8000)
  gate.observe(check(true), 8250)
  expect(gate.ready(8499, Infinity)).toBe(false)
  gate.observe(check(true), 8500)
  expect(gate.ready(8500, 3999)).toBe(false)
  expect(gate.ready(8500, 4000)).toBe(true)
  gate.spoken(8500)
  expect(gate.ready(8600, Infinity)).toBe(false)
  for (let t = 18000; t < 20000; t += 250) gate.observe(check(false), t)
  for (let t = 20000; t < 22500; t += 250) gate.observe(check(true), t)
  expect(gate.ready(22499, Infinity)).toBe(false)
  expect(gate.ready(22500, Infinity)).toBe(true)
  gate.observe(check(false), 23000)
  expect(gate.ready(24000, Infinity)).toBe(false)
})

it('plays one gentle affirmation through the normal voice channel after a real improvement', async () => {
  const h = studio(practicing([12]), 'bn-IN')
  sustainedIssue(h)
  observeFrame(h, true, 250)
  observeFrame(h, true, 249)
  await h.step()
  expect(h.heard).toEqual([])
  observeFrame(h, true, 1)
  await h.step()
  expect(h.heard).toEqual([mediaLabel(manifest['bn-IN'].affirmation)])
  expect(h.state().correctionsFixed).toBe(1)
  expect(h.player.activeAudioCount).toBe(1)
  h.end()
  await h.step(1000)
  expect(h.heard).toHaveLength(1)
  h.guide.close()
})

it.each([
  [10, 'Sit tall', 'posture', 'hi-IN'],
  [2, 'Reach out at shoulder height', 'arms', 'te-IN'],
  [4, 'Bend your right knee a little more', 'legs', 'en-IN'],
] as const)('acknowledges a sustained, observed improvement in pose %i with a warmed clip', async (id, cue, region, language) => {
  const h = studio(practicing([id]), language)
  for (let t = 0; t <= 2600; t += 200) {
    if (t) vi.advanceTimersByTime(200)
    const ok = t >= 2000
    h.options.rules = [{ ids: [11, 13, 15], cue, ok }]
    h.options.issue = ok ? null : cue
    h.options.steady = t >= 1500
    h.store.setState({ last: performance.now(), practice: { RIGHT: t, LEFT: 0 } })
    await h.step()
    if (t < 2600) expect(h.heard).toEqual([])
  }
  const text = feedbackLines(language)[region]
  expect(h.heard).toEqual([text])
  expect(h.state().correctionsFixed).toBe(1)
  expect(h.fetcher.mock.calls.some(([, init]) =>
    init.priority === 'low' && JSON.parse(String(init.body)).text === text)).toBe(true)
  h.guide.close()
})

it.each([2000, 2500])('offers an easier choice once if a correction lasting %i ms does not resolve the issue', async duration => {
  const h = studio({ ...practicing([1]), last: 0, practice: { RIGHT: 5000, LEFT: 0 } }, 'kn-IN')
  const cue = 'Reach higher'
  h.options.issue = cue
  h.options.rules = [{ ids: [11, 13, 15], cue, ok: false }]
  await h.step()
  expect(h.heard).toEqual([mediaLabel(manifest['kn-IN'].reach_higher)])
  vi.advanceTimersByTime(duration)
  h.end()
  // Simulate 200 ms camera frames independently from the end of the cue.
  for (let t = 0; t <= 5000; t += 200) {
    if (t) vi.advanceTimersByTime(200)
    h.store.setState({ last: performance.now(), practice: { RIGHT: 5000 + duration + t, LEFT: 0 } })
    await h.step()
    if (t < 5000) expect(h.heard).toHaveLength(1)
  }
  expect(h.heard[1]).toBe(feedbackLines('kn-IN').easier)
  expect(h.state().easier).toBe(false)
  // A transition from align to supportive hold must not truncate the offer.
  vi.advanceTimersByTime(600)
  h.store.setState({ last: performance.now(), practice: { RIGHT: 10600 + duration, LEFT: 0 } })
  expect(h.view().beat.phase).toBe('hold')
  expect(h.player.playing).toBe(true)
  h.end()
  await h.step(5000)
  expect(h.heard).toHaveLength(2)
  h.guide.close()
})

it.each(['different check', 'lost frame', 'repeat', 'dialogue', 'interrupted', 'limit'] as const)(
  'does not offer an easier variation on %s', async reason => {
    const h = studio({ ...practicing([11]), last: 0, practice: { RIGHT: 5000, LEFT: 0 } }, 'ta-IN')
    const cue = 'Reach higher'
    await cachedSpeech(h.context, 'ta-IN', feedbackLines('ta-IN').easier)
    h.options.issue = cue
    h.options.rules = [{ ids: [11, 13], cue, ok: false }]
    await h.step()
    expect(h.heard).toHaveLength(1)
    if (reason === 'interrupted') h.guide.interrupt()
    else h.end()
    if (reason === 'repeat') {
      h.command('repeat')
      h.store.setState(s => ({ lifecycle: { ...s.lifecycle, phase: 'active' } }))
    }
    if (reason === 'dialogue') h.guide.interrupt(true)
    if (reason === 'different check') h.options.issue = 'Lean toward your right'
    if (reason === 'limit') h.options.issue = 'Keep your arms at or below shoulder height'
    vi.advanceTimersByTime(5200)
    h.store.setState({ last: reason === 'lost frame' ? null : performance.now(), practice: { RIGHT: 13500, LEFT: 0 } })
    await h.step()
    if (reason === 'limit') expect(h.heard[1]).toBe(mediaLabel(manifest['ta-IN'].limit_shoulders))
    else expect(h.heard).toHaveLength(1)
    h.guide.close()
  },
)

it('uses the midpoint slot to preview the adapted next pose without changing the practice clock', async () => {
  const s = practicing([10, 1], false, ['shoulder-gentle'])
  s.upper.locked = true
  s.last = 0
  s.practice.RIGHT = 9000
  const h = studio(s, 'od-IN')
  h.options.rules = check(true)
  for (let i = 0; i < 4; i++) await h.step(50)
  expect(h.heard).toEqual([])
  h.store.setState({ last: performance.now(), practice: { RIGHT: 10000, LEFT: 0 } })
  await h.step()
  expect(h.heard).toEqual([feedbackLines('od-IN').upcoming(poseName('five-pointed-star', 'od-IN'))])
  expect(h.state()).toMatchObject({ index: 0, practice: { RIGHT: 10000 }, lifecycle: { phase: 'active' } })
  h.end()
  await h.step(4200)
  expect(h.heard).toHaveLength(1)
  h.guide.close()
})

it('reserves the midpoint for breathing before the second side, then marks the final pose', async () => {
  const s = practicing([3, 10])
  s.last = 0
  s.locked = true
  s.practice.RIGHT = 12500
  const h = studio(s, 'gu-IN')
  h.options.rules = check(true)
  await cachedSpeech(h.context, 'gu-IN', feedbackLines('gu-IN').upcoming(poseName('seated-namaste', 'gu-IN')))
  await h.step()
  expect(h.heard).toEqual([guidedLines('warrior-ii', 'gu-IN').breath])
  h.end()
  await h.step(1000)
  const last = coachLanguage('gu-IN').last
  await cachedSpeech(h.context, 'gu-IN', last)
  h.store.setState({ index: 1, completed: 1, last: performance.now(), practice: { RIGHT: 10000, LEFT: 0 } })
  await h.step()
  expect(h.heard[1]).toBe(last)
  h.guide.close()
})

it('never waits for optional feedback synthesis or lets it delay a limit', async () => {
  const h = studio({ ...practicing([1]), last: 0, practice: { RIGHT: 5000, LEFT: 0 } }, 'pa-IN')
  const cue = 'Reach higher'
  h.options.issue = cue
  h.options.rules = [{ ids: [11, 13], cue, ok: false }]
  await h.step()
  h.end()
  const fallback = h.fetcher.getMockImplementation()!
  const optional = feedbackLines('pa-IN').easier
  let pending: AbortSignal | null | undefined
  h.fetcher.mockImplementation((url, init) => {
    if (url !== '/api/tts' || JSON.parse(String(init.body)).text !== optional) return fallback(url, init)
    expect(init.priority).toBe('low')
    pending = init.signal
    return new Promise(() => {})
  })
  for (let i = 0; i < 6; i++) await h.step(100)
  expect(pending?.aborted).toBe(false)
  vi.advanceTimersByTime(5000)
  h.store.setState({ last: performance.now(), practice: { RIGHT: 13500, LEFT: 0 } })
  await h.step()
  expect(h.player.automaticPending).toBe(false)
  expect(h.heard).toHaveLength(1)
  h.options.issue = 'Keep your arms at or below shoulder height'
  await h.step()
  expect(pending?.aborted).toBe(true)
  expect(h.heard[1]).toBe(mediaLabel(manifest['pa-IN'].limit_shoulders))
  h.guide.close()
})

it.each(['paused', 'inTurn', 'empty', 'short', 'overrun', 'drift'])('suppresses pending praise on %s', async reason => {
  const h = studio(practicing([10]))
  sustainedIssue(h)
  observeFrame(h, true, 250)
  observeFrame(h, true, 250)
  if (reason === 'paused' || reason === 'inTurn') h.store.setState({ [reason]: true })
  if (reason === 'empty') h.store.setState({ last: null })
  if (reason === 'short' || reason === 'overrun')
    h.store.setState({ practice: { LEFT: 0, RIGHT: reason === 'short' ? 16100 : 15800 } })
  if (reason === 'drift') observeFrame(h, false, 50)
  await h.step()
  expect(h.heard).toEqual([])
  h.guide.close()
})

it('silently skips the bowl without a usable AudioContext', () => {
  expect(() => ringBowl()).not.toThrow()
  const createOscillator = vi.fn(() => { throw Error('Blocked') })
  for (const state of ['closed', 'suspended', 'interrupted'])
    ringBowl({ state, createOscillator } as unknown as AudioContext)
  expect(createOscillator).not.toHaveBeenCalled()
  expect(() => ringBowl({ state: 'running', createOscillator } as unknown as AudioContext)).not.toThrow()
})

it.each([false, true])('rings just once on entering completion and never for a stop (stop=%s)', async stop => {
  const s = practicing([0], true)
  s.last = 0
  s.practice.RIGHT = 19900
  const h = studio(s)
  const start = vi.fn(), end = vi.fn(), ramp = vi.fn()
  const frequencies: number[] = []
  Object.assign(h.context, {
    currentTime: 0,
    createOscillator: () => {
      const osc = { connect() {}, frequency: { value: 0 }, start() { start(); frequencies.push(osc.frequency.value) }, stop: end }
      return osc
    },
    createGain: () => ({
      connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime: ramp },
    }),
  })
  if (stop) h.command('stop')
  await h.step(100)
  h.guide.sync()
  await h.step(499)
  expect(h.heard).toEqual([])
  if (stop) expect(start).not.toHaveBeenCalled()
  else {
    expect(frequencies).toEqual([396, 528, 798, 1195])
    expect(end).toHaveBeenCalledWith(1.1)
    expect(ramp).toHaveBeenCalledTimes(4)
    expect(h.player.activeAudioCount).toBe(0)
    await h.step(1)
    expect(h.heard).toEqual([poses[0].release])
  }
  h.guide.close()
})

it('speaks a persistent shoulder limit late in the hold and keeps it visible until release', async () => {
  const s = practicing([11], false, ['shoulder-gentle'])
  s.last = 13000
  s.practice.RIGHT = 13000
  const h = studio(s, 'ta-IN')
  h.options.issue = 'Keep your arms at or below shoulder height'
  const cue = manifest['ta-IN'].limit_shoulders
  h.guide.sync()
  expect(guideCaption(h.state(), h.view()).text).toBe(cue.text)
  expect(activeLine(s, h.view().beat, 100)).toBe('limit_shoulders')
  await h.step()
  expect(h.heard).toEqual([mediaLabel(cue)])
  h.end()
  h.store.setState({ practice: { LEFT: 0, RIGHT: 18600 } })
  expect(guideCaption(h.state(), h.view()).text).toBe(cue.text)
  h.guide.close()
})

it.each([
  [0, 'kn-IN', null, mediaLabel(manifest['kn-IN'].step_into_view)],
  [10, 'te-IN', null, coachLanguage('te-IN').view],
  [10, 'pa-IN', 'Show both hands at chest level', cueText('show_hands', 'pa-IN')],
] as const)('voices one framing hint in %s / %s while the camera clock is frozen', async (id, language, issue, text) => {
  const h = studio(practicing([id]), language)
  h.options.framed = false
  h.options.issue = issue
  h.guide.sync()
  await h.step(1499)
  expect(h.heard).toEqual([])
  await h.step(1)
  expect(h.heard).toEqual([text])
  expect(h.state().elapsed).toBe(0)
  await h.step(400)
  expect(h.player.playing).toBe(true)
  h.options.framed = true
  h.options.issue = null
  h.store.setState(s => tick(s, performance.now(), 100))
  expect(h.player.playing).toBe(false)
  h.options.framed = false
  h.options.issue = issue
  h.store.setState(s => tick(s, performance.now(), null))
  await h.step(9000)
  expect(h.heard).toHaveLength(1)
  h.guide.close()
})

it('remembers the failing cue when the same visible check recovers', async () => {
  const h = studio(tick(practicing([8]), 0, 65))
  const cue = 'Straighten your right knee slightly'
  h.options.rules = [{ ids: [24, 26, 28], ok: false, cue }]
  h.guide.sync()
  for (let i = 0; i < 9; i++) {
    vi.advanceTimersByTime(200)
    h.store.setState({ last: performance.now() })
  }
  h.options.rules = [{ ids: [24, 26, 28], ok: true, cue: 'Bend your right knee a little more' }]
  for (const ms of [0, 250, 250]) {
    vi.advanceTimersByTime(ms)
    h.store.setState({ last: performance.now() })
  }
  await h.step()
  expect(h.state().correctionsFixed).toBe(1)
  expect(h.state().poseMetrics.chair?.recoveredCue).toBe(cue)
  h.guide.close()
})

const shoulderLimit = 'Keep your arms at or below shoulder height'
const languages = Object.keys(manifest) as (keyof typeof manifest)[]
const sides = ['RIGHT', 'LEFT'] as const
const comfortableStance: Record<keyof typeof manifest, string> = {
  'en-IN': 'comfortably apart', 'hi-IN': 'आरामदायक दूरी', 'te-IN': 'సౌకర్యంగా',
  'ta-IN': 'வசதியான இடைவெளியில்', 'kn-IN': 'ಆರಾಮದಾಯಕ ಅಂತರ', 'ml-IN': 'സുഖകരമായ അകലത്തിൽ',
  'bn-IN': 'আরামদায়ক দূরত্ব', 'gu-IN': 'અનુકૂળ અંતર', 'mr-IN': 'सोयीचं अंतर',
  'pa-IN': 'ਆਰਾਮਦਾਇਕ ਫ਼ਾਸਲਾ', 'od-IN': 'ସୁବିଧା ଅନୁସାରେ',
}

it.each(languages)('follows the easier Star instruction with matching %s width guidance and ankle rings', async language => {
  const state = practicing([2])
  state.practice.RIGHT = 5500
  state.last = 0
  const h = studio(state, language)
  h.command('easier')
  const pose = fixture('mountain')
  handsOnHips(pose)
  const frame = evaluatePoseFrame('five-pointed-star', pose, 'RIGHT', undefined, [], 'full', { easier: h.state().easier })
  const { primaryCueKey: cue, score, jointFeedback } = frame.result
  expect(score).toBe(86)
  expect(cue).toBe('Step your feet wider')
  h.options.issue = cue
  h.options.rules = jointFeedback
  h.options.steady = false
  const modification = guidedLines('five-pointed-star', language, [], 'RIGHT', true).modification
  expect(modification).toContain(comfortableStance[language])
  expect(guideCaption(h.state(), h.view()).text).toBe(modification)
  await h.step()
  expect(h.heard).toEqual([modification])
  for (let ms = 0; ms <= 8000; ms += 100) {
    if (ms) vi.advanceTimersByTime(100)
    h.store.setState(s => tick(s, performance.now(), score, false, cue))
    h.options.steady = !!h.state().formDrift.steady
    if (ms === 2000) h.end()
    await h.step()
  }
  // Past the ordinary alignment window, the requested variation is
  // still active but can no longer mask the measured stance correction.
  expect(h.state().practice.RIGHT).toBe(13500)
  expect(h.heard).toEqual([modification, mediaLabel(manifest[language].widen_stance)])
  expect(h.spokenCue).toBe(cue)
  expect(guideCaption(h.state(), h.view()).text).toBe(manifest[language].widen_stance.text)
  const points = pose.map(p => ({ x: p.x * 720, y: p.y * 720 }))
  const targets = guideTargets(frame, points, 720, 720, h.spokenCue)
  expect(targets).toMatchObject([{ kind: 'ring', ids: [27] }, { kind: 'ring', ids: [28] }])
  expect(targets[0].to.x).toBeGreaterThan(points[27].x)
  expect(targets[1].to.x).toBeLessThan(points[28].x)
  h.guide.close()
})

it('can repeat a still-needed width correction once for the new variation', async () => {
  const s = practicing([2])
  s.last = 0
  s.practice.RIGHT = 5000
  const h = studio(s)
  h.options.issue = 'Step your feet wider'
  await h.step()
  const width = mediaLabel(manifest['en-IN'].widen_stance)
  expect(h.heard).toEqual([width])
  h.end()
  h.command('easier')
  h.options.steady = false
  await h.step(700)
  expect(h.heard[1]).toBe(poses[2].modification)
  h.end()
  h.options.steady = true
  h.store.setState({ practice: { RIGHT: 13700, LEFT: 0 }, last: 8700 })
  await h.step(8000)
  expect(h.heard).toEqual([width, poses[2].modification, width])
  h.end()
  await h.step(6500)
  expect(h.heard).toHaveLength(3)
  h.guide.close()
})

it.each(languages)('prepares the short %s release in advance for an overlong knee warning', async language => {
  const s = practicing([8])
  s.last = 0
  s.practice.RIGHT = 10000
  const h = studio(s, language)
  h.options.issue = 'Straighten your right knee slightly'
  h.options.steady = false
  await h.step()
  expect(h.player.automaticPending).toBe(false)
  const requests = h.fetcher.mock.calls.length
  h.store.setState({ practice: { RIGHT: 11800, LEFT: 0 }, last: 1800 })
  h.options.steady = true
  await h.step(1800)
  expect(remainingMs(h.state())).toBe(3200)
  expect(h.heard).toEqual([mediaLabel(manifest[language].release_gently)])
  expect(h.fetcher).toHaveBeenCalledTimes(requests)
  expect(h.spokenCue).toBe(h.options.issue)
  h.end()
  await h.step(700)
  expect(h.heard).toHaveLength(1)
  h.guide.close()
})

const dialogue = {
  state: 'Listening', listening: true, transcript: 'A question', guidanceText: 'Breathe',
  reply: { speech_text: 'Finished answer', caption_text: '' },
}

it.each(languages.flatMap(language => sides.map(side => [language, side] as const)))(
  'finishes the %s warning on the %s through one safe frame and requires visible wrist recovery',
  async (language, side) => {
    const state = practicing([11], false, ['shoulder-gentle'])
    state.side = side
    state.last = state.practice[side] = 1900
    const h = studio(state, language)
    vi.advanceTimersByTime(1900)
    let drift = freshDrift()
    const wrist = side === 'RIGHT' ? 15 : 16
    const observe = (position: 'high' | 'low' | 'hidden', frames: number) => {
      const points = fixture('mountain').slice(0, 23)
      if (position === 'high') points[wrist].y = points[wrist - 4].y - 0.05
      if (position === 'hidden') points[wrist].visibility = 0
      for (let i = 0; i < frames; ++i) {
        vi.advanceTimersByTime(100)
        const now = performance.now()
        const feedback = evaluatePose('seated-side-stretch', points, side, undefined, state.comfort, 'upper')
        drift = trackDrift(drift, feedback.primaryCueKey, now)
        h.options.issue = feedback.primaryCueKey
        h.options.steady = !!drift.steady
        h.options.rules = feedback.jointFeedback
        h.store.setState(s => tick(s, now, feedback.score, true))
      }
    }
    const clip = mediaLabel(manifest[language].limit_shoulders)
    observe('high', 16) // Violation at 2 s, confirmed at 3.5 s.
    await h.step()
    expect(h.heard).toEqual([clip])
    observe('low', 1)
    observe('high', 52)
    expect(h.player.playing).toBe(true)
    h.end()
    observe('hidden', 10)
    expect(h.options.rules).toContainEqual(expect.objectContaining({
      cue: shoulderLimit, ids: expect.arrayContaining([wrist]), ok: null,
    }))
    observe('high', 16)
    await h.step()
    expect(h.heard).toEqual([clip])
    observe('low', 6)
    observe('high', 16)
    await h.step()
    expect(h.heard).toEqual([clip, clip])
    h.guide.close()
  },
)

it.each(languages.flatMap(language => sides.flatMap(side => [0, 300].map(delay => [language, side, delay] as const))))(
  'replaces a retained answer and speaks a sustained limit in %s on the %s after %i ms scheduler delay',
  async (language, side, delay) => {
    const s = practicing([11], false, ['shoulder-gentle'])
    s.side = side
    s.last = s.practice[side] = 12000
    const h = studio(s, language)
    const answer = h.guide.listen()!
    await h.player.play(answer, h.context, { label: 'Reply' } as unknown as AudioBuffer, 'Reply', vi.fn())
    await h.step(12000)
    h.end()
    const frame = (ms: number) => {
      vi.advanceTimersByTime(ms)
      h.store.setState(current => tick(current, performance.now(), h.options.issue ? 60 : 100))
    }
    frame(0)
    const caption = () => voicePresentation(false, dialogue, guideCaption(h.state(), h.view()), language)
    expect(caption().line).toBe('Finished answer')
    h.options.issue = shoulderLimit
    h.options.steady = false
    frame(1000)
    expect(caption()).toEqual({ inDialogue: false, line: manifest[language].limit_shoulders.text })
    await h.step()
    frame(1000)
    frame(499)
    await h.step()
    expect(h.heard).toEqual(['Reply'])
    h.options.steady = true
    frame(1)
    expect(remainingMs(h.state())).toBe(5500)
    if (delay) frame(delay)
    expect(remainingMs(h.state())).toBe(5500 - delay)
    const requests = h.fetcher.mock.calls.length
    const decode = vi.spyOn(h.context, 'decodeAudioData')
    await h.step()
    // Stress every language with the longest ordinary clip (5.3 seconds).
    // Both recordings must already be decoded at the scheduling edge.
    const key = delay ? 'lower_arms' : 'limit_shoulders'
    expect(h.heard).toEqual(['Reply', mediaLabel(manifest[language][key])])
    expect(h.fetcher).toHaveBeenCalledTimes(requests)
    expect(decode).not.toHaveBeenCalled()
    expect(h.spokenCue).toBe(shoulderLimit)
    h.options.issue = null
    frame(100)
    h.options.issue = shoulderLimit
    frame(100)
    expect(h.player.playing).toBe(true)
    expect(caption().line).toBe(manifest[language].limit_shoulders.text)
    h.end()
    await h.step(700)
    expect(h.heard).toHaveLength(2)
    h.guide.close()
  },
)

it.each([
  [11, shoulderLimit, 'limit_shoulders'],
  [8, 'Straighten your left knee slightly', 'ease_left_knee'],
  [8, 'Lift your chest a little', 'chair_lift_chest'],
  [5, 'Ease out of the side bend slightly', 'ease_side_bend'],
] as const)('waits through capture and reply then re-arms after visible recovery for %i / %s', async (pose, issue, key) => {
  const h = studio({ ...practicing([pose]), last: 0 })
  const user = h.guide.listen()!
  h.options.issue = issue
  await h.step(1800)
  expect(h.player.owns(user)).toBe(true)
  expect(h.heard).toEqual([])
  await h.player.play(user, h.context, { label: 'Reply' } as unknown as AudioBuffer, 'Reply', vi.fn())
  await h.step(1000)
  expect(h.heard).toEqual(['Reply'])
  h.end()
  h.store.setState({ last: performance.now() })
  await h.step(649)
  expect(h.heard).toHaveLength(1)
  await h.step(1)
  expect(h.heard).toHaveLength(2)
  expect(h.heard[1]).toBe(key in manifest['en-IN']
    ? mediaLabel(manifest['en-IN'][key as keyof typeof manifest['en-IN']])
    : cueText(key, 'en-IN'))
  h.end()
  const observe = (cue: string | null, ms: number) => {
    vi.advanceTimersByTime(ms)
    h.options.issue = cue
    h.store.setState({ last: performance.now() })
  }
  observe(null, 100)
  await h.step(700) // silence after a single good observation
  observe(issue, 100)
  await h.step(1600)
  expect(h.heard).toHaveLength(2)
  for (let i = 0; i < 4; i++) observe(null, 200)
  observe(issue, 1600)
  await h.step()
  expect(h.heard).toEqual(['Reply', h.heard[1], h.heard[1]])
  h.guide.close()
})

it('stops midpoint breathing on the first unsafe frame and allows a short warning inside four seconds', async () => {
  const s = practicing([11], false, ['shoulder-gentle'])
  s.last = s.practice.RIGHT = 10000
  const h = studio(s, 'en-IN')
  await h.step()
  expect(h.player.playing).toBe(true)
  h.options.issue = 'Ease out of the side bend slightly'
  h.options.steady = false
  h.guide.sync()
  expect(h.player.playing).toBe(false)
  h.store.setState({ practice: { RIGHT: 17500, LEFT: 0 } })
  h.options.language = 'kn-IN'
  Object.assign(h.context, { decodeAudioData: async () => ({ label: 'Short warning', duration: 2 }) })
  h.options.steady = true
  await h.step(1500)
  expect(h.heard.at(-1)).toBe('Short warning')
  h.guide.close()
})

it.each(languages)('only invites speech once microphone capture is ready in %s', language => {
  const caption = { text: coachLanguage(language).arrival }
  const input = { state: 'Listening', transcript: '', listening: false }
  expect(voicePresentation(true, input, caption, language)).toEqual({ inDialogue: false, line: caption.text })
  expect(voicePresentation(true, { ...input, listening: true }, caption, language))
    .toEqual({ inDialogue: true, line: cueText('listening', language) })
  expect(voicePresentation(true, { ...input, state: 'Thinking' }, caption, language).line)
    .toBe(coachLanguage(language).thinking)
  const paused = control(practicing([11]), 'pause', 0)
  const guide = { language, guardrails: [], beat: beat(paused, { ...clear, language }) }
  const copy = coachLanguage(language)
  expect(guide.beat.text).toBe(copy.resumeButton)
  expect(guideCaption(paused, guide).text).toBe(copy.resumeButton)
  expect(guideCaption(paused, guide, false).text).toBe(copy.resumeButton)
  expect(guideCaption(paused, guide, true).text).toBe(copy.resume)
  expect(copy.resumeButton).not.toBe(copy.resume)
})

it('debounces a visible shoulder violation independently of a preceding unscored framing gap', async () => {
  const h = studio(practicing([12], false, ['shoulder-gentle']), 'te-IN')
  h.options.framed = false
  h.guide.sync()
  await h.step(1200)
  h.options.steady = false
  h.options.issue = shoulderLimit
  h.guide.sync()
  const caption = guideCaption(h.state(), h.view())
  expect(voicePresentation(false, dialogue, caption, 'te-IN').line).toBe(manifest['te-IN'].limit_shoulders.text)
  await h.step(1499)
  expect(h.heard).toEqual([])
  h.options.steady = true
  h.guide.sync()
  await h.step(1)
  expect(h.heard).toEqual([mediaLabel(manifest['te-IN'].limit_shoulders)])
  h.guide.sync()
  expect(h.player.playing).toBe(true)
  expect(h.state().last).toBeNull()
  h.guide.close()
})

it('reissues an interrupted warning after the user finishes when the same limit is still exceeded', async () => {
  const h = studio({ ...practicing([11]), last: 0 }, 'ta-IN')
  h.options.issue = shoulderLimit
  h.guide.sync()
  await h.step()
  expect(h.player.playing).toBe(true)
  h.guide.interrupt(true)
  await h.step(700)
  const ticket = h.guide.listen()!
  await h.step(2000)
  expect(h.heard).toHaveLength(1)
  h.player.finish(ticket, true)
  h.store.setState({ last: performance.now() })
  await h.step()
  expect(h.heard).toEqual(Array(2).fill(mediaLabel(manifest['ta-IN'].limit_shoulders)))
  h.guide.close()
})

it('retries a warning that could not start without requesting it on every tick', async () => {
  const h = studio({ ...practicing([11]), last: 0 })
  h.options.issue = shoulderLimit
  Object.assign(h.context, { state: 'interrupted' })
  await h.step()
  expect(h.heard).toEqual([])
  Object.assign(h.context, { state: 'running' })
  await h.step(100)
  expect(h.heard).toEqual([])
  await h.step(1400)
  expect(h.heard).toEqual([mediaLabel(manifest['en-IN'].limit_shoulders)])
  h.guide.close()
})
