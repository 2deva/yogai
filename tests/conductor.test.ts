import { afterEach, expect, it, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import manifest from '../public/audio/cues/manifest.json'
import { poses, type Language } from '../src/catalog'
import { beat, guidedLines } from '../src/engine/coaching'
import { coachLanguage } from '../src/engine/coachLanguage'
import {
  activeLine, blockClock, boundaryLine, control, fitsHold, pulse,
} from '../src/engine/conductor'
import { initial, remainingMs, tick, tickPreview, type SessionState } from '../src/engine/sessionMachine'
import { cueKeyFor, cueText } from '../src/voice/cues'
import { cachedSpeech, decodedSpeech } from '../src/voice/speechAudio'
import { guidanceLanguage } from '../src/voice/useVoice'
import { ringBowl } from '../src/voice/bowl'
import { Reinforcement, type RuleFeedback } from '../src/engine/reinforcement'
import { Playback } from '../src/voice/playback'
import { connectGuide, guideCaption } from '../src/voice/sessionGuide'
import { practicing } from './sessionFixture'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const clear = { cue: null, score: 100, steadyCue: null, cueKey: null }
const mediaLabel = (cue: { text: string; url?: string }) => cue.url ?? cue.text

// Drive the same Zustand subscription and audio adapter used by the UI.
// Sources only end when the test explicitly signals onended, independently
// of the hold clock. Their buffers remember which text/MP3 was requested.
function studio(state: SessionState, language: Language = 'en-IN') {
  vi.useFakeTimers()
  const store = createStore(() => state)
  const player = new Playback()
  const options = { enabled: true, micOn: false, framed: true, language, issue: null as string | null, rules: undefined as RuleFeedback[] | undefined }
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url !== '/api/tts') return new Response(url)
    return Response.json({ audios: [Buffer.from(JSON.parse(String(init.body)).text).toString('base64')] })
  })
  vi.stubGlobal('fetch', fetcher)
  const heard: string[] = []
  let active = 0
  let end!: () => void
  const context = {
    state: 'running',
    decodeAudioData: async (data: ArrayBuffer) => ({ label: new TextDecoder().decode(data), duration: 4 }),
    createBufferSource() {
      const source = {
        buffer: { label: '' },
        onended: null as (() => void) | null,
        connect() {},
        start() {
          heard.push(source.buffer.label)
          expect(++active).toBe(1)
          end = () => { source.stop(); source.onended?.() }
        },
        stop() { expect(--active).toBe(0) },
      }
      return source
    },
  } as unknown as AudioContext
  const view = () => ({
    enabled: options.enabled, micOn: options.micOn, context, language: options.language, guardrails: [], rules: options.rules,
    beat: beat(store.getState(), {
      cue: options.issue, steadyCue: options.issue,
      cueKey: options.issue ? cueKeyFor(options.issue, 60) : null,
      score: options.framed ? options.issue ? 60 : 100 : null,
      language: options.language, demo: state.simulated,
    }),
  })
  const guide = connectGuide(store, player, {
    view, started: vi.fn(), ended: vi.fn(), unavailable: vi.fn(),
  })
  const step = async (ms = 0) => {
    vi.advanceTimersByTime(ms)
    guide.step()
    await vi.advanceTimersByTimeAsync(0)
    expect(active).toBe(player.activeAudioCount)
  }
  const command = (action: string) => {
    guide.interrupt()
    store.setState(s => control(s, action, performance.now()))
  }
  return {
    store, state: store.getState, guide, player, context, step, command, options,
    end: () => end(), heard, fetcher, view,
  }
}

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

it('enforces the exact four-second cutoff and decoded duration for corrections and breathing', () => {
  const s = practicing([0])
  const correction = { ...beat(s, clear), speak: 'correction' as const, cueKey: 'ease_right_knee' }
  s.practice.RIGHT = 16000
  expect(activeLine(s, correction, Infinity)).toBe('ease_right_knee')
  expect(fitsHold(s, 3.5)).toBe(true)
  expect(fitsHold(s, 3.501)).toBe(false)
  s.practice.RIGHT++
  expect(fitsHold(s, 0.2)).toBe(false)
  expect(activeLine(s, correction, Infinity)).toBeNull()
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

it('drops a four-second decoded correction with only 4.2 seconds left and never requests another inside four', async () => {
  const s = practicing([6])
  s.last = 0
  s.practice.RIGHT = 15800
  const h = studio(s)
  h.options.issue = 'Straighten your left knee slightly'
  await h.step()
  expect(h.fetcher).toHaveBeenCalledOnce()
  expect(h.heard).toEqual([])
  h.store.setState(current => tick(current, 300, 60))
  h.options.issue = 'Straighten your right knee slightly'
  await h.step(300)
  expect(remainingMs(h.state())).toBe(3900)
  expect(h.fetcher).toHaveBeenCalledOnce()
  expect(h.heard).toHaveLength(0)
})

it('preloads only upcoming guidance, decodes once and stays silent until the intro', async () => {
  const h = studio(initial([10, 12], true), 'kn-IN')
  const decode = vi.spyOn(h.context, 'decodeAudioData')
  await h.step()
  await h.step(100)
  await h.step(100)
  const lines = [
    guidedLines('seated-namaste', 'kn-IN').setup,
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
  expect(h.heard).toEqual([guidedLines('seated-namaste', 'kn-IN').setup])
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

it('counts stable recoveries once per fix even between spoken affirmations', async () => {
  const h = studio({ ...practicing([10]), last: 0 })
  const observe = (ok: boolean | null, ms: number) => {
    vi.advanceTimersByTime(ms)
    h.options.rules = check(ok)
    h.guide.sync()
  }
  observe(false, 0)
  observe(true, 1500)
  observe(true, 499)
  await h.step()
  expect(h.state().correctionsFixed).toBe(0)
  observe(true, 1)
  await h.step()
  expect(h.state().correctionsFixed).toBe(1)
  h.end()
  observe(true, 500)
  observe(false, 500)
  observe(true, 1600)
  observe(true, 500)
  await h.step()
  expect(h.state().correctionsFixed).toBe(2)
  expect(h.heard).toHaveLength(1)
  observe(false, 100)
  observe(null, 1800)
  observe(true, 500)
  observe(true, 500)
  await h.step()
  expect(h.state().correctionsFixed).toBe(2)
  h.guide.close()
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
  gate.observe(check(false), 6500)
  gate.observe(check(true), 8000)
  expect(gate.ready(8499, Infinity)).toBe(false)
  expect(gate.ready(8500, 3999)).toBe(false)
  expect(gate.ready(8500, 4000)).toBe(true)
  gate.spoken(8500)
  expect(gate.ready(8600, Infinity)).toBe(false)
  gate.observe(check(false), 18000)
  gate.observe(check(true), 20000)
  expect(gate.ready(22499, Infinity)).toBe(false)
  expect(gate.ready(22500, Infinity)).toBe(true)
  gate.observe(check(false), 23000)
  expect(gate.ready(24000, Infinity)).toBe(false)
})

it('plays one gentle affirmation through the normal voice channel after a real improvement', async () => {
  const s = practicing([12])
  s.last = 0
  const h = studio(s, 'bn-IN')
  h.options.rules = check(false)
  h.guide.sync()
  await h.step(1600)
  h.options.rules = check(true)
  h.guide.sync()
  await h.step(499)
  expect(h.heard).toEqual([])
  await h.step(1)
  expect(h.heard).toEqual([mediaLabel(manifest['bn-IN'].affirmation)])
  expect(h.state().correctionsFixed).toBe(1)
  expect(h.player.activeAudioCount).toBe(1)
  h.end()
  await h.step(1000)
  expect(h.heard).toHaveLength(1)
  h.guide.close()
})

it.each(['paused', 'inTurn', 'empty', 'short', 'overrun', 'drift'])('suppresses pending praise on %s', async reason => {
  const s = practicing([10])
  s.last = 0
  const h = studio(s)
  h.options.rules = check(false)
  h.guide.sync()
  await h.step(1600)
  h.options.rules = check(true)
  h.guide.sync()
  if (reason === 'paused' || reason === 'inTurn') h.store.setState({ [reason]: true })
  if (reason === 'empty') h.store.setState({ last: null })
  if (reason === 'short' || reason === 'overrun')
    h.store.setState({ practice: { LEFT: 0, RIGHT: reason === 'short' ? 16100 : 15800 } })
  if (reason === 'drift') {
    h.options.rules = check(false)
    h.guide.sync()
  }
  await h.step(500)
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
  await h.step(1800)
  h.options.rules = [{ ids: [24, 26, 28], ok: true, cue: 'Bend your right knee a little more' }]
  h.guide.sync()
  await h.step(500)
  expect(h.state().correctionsFixed).toBe(1)
  expect(h.state().poseMetrics.chair?.recoveredCue).toBe(cue)
  h.guide.close()
})
