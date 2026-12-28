import { afterEach, expect, it, vi } from 'vitest'
import { poseName } from '../src/engine/guidedLines'
import { cueText } from '../src/voice/cues'
import { feedbackLines } from '../src/engine/scripts/feedback'
import { studio } from './guideFixture'
import { practicing } from './sessionFixture'

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const copy = feedbackLines('en-IN')
const cue = 'Reach higher'
const scripted = copy.upcoming('Mountain')
const preview = copy.encouragement.focus + ' ' + scripted
const response = (speech_text: string, action = 'none') =>
  Response.json({ speech_text, caption_text: speech_text, language_code: 'en-IN', action })

// Drive independent camera and playback clocks. The shared studio fixture
// also checks that no two real source nodes ever sound at the same time.
function live(reply: () => Promise<Response> = async () => response(preview)) {
  const h = studio(practicing([1, 0]))
  const send = h.fetcher.getMockImplementation()!
  h.fetcher.mockImplementation((url, init) => url === '/api/coach' ? reply() : send(url, init))
  const requests = () => h.fetcher.mock.calls.filter(([url]) => url === '/api/coach').map(([, init]) => ({
    ...JSON.parse(String(init.body)), priority: init.priority, signal: init.signal,
  }))
  const observe = (elapsed: number, issue: string | null = null) => {
    h.options.issue = issue
    h.options.rules = [{ ids: [11, 13, 15], cue, ok: !issue }]
    h.store.setState({ last: performance.now(), locked: !issue, practice: { RIGHT: elapsed, LEFT: 0 } })
  }
  async function frame(elapsed: number, issue: string | null = null, ms = 200) {
    vi.advanceTimersByTime(ms)
    observe(elapsed, issue)
    await h.step()
  }
  async function steadyHold(start = 6000, end = 10000) {
    for (let t = start; t <= end; t += 200) await frame(t)
  }
  return Object.assign(h, { observe, frame, steadyHold, requests })
}

it('warms one live preview at low priority per entry and plays it in the existing midpoint slot', async () => {
  const h = live()
  await h.steadyHold(6000, 9800)
  expect(h.requests()).toEqual([expect.objectContaining({
    mode: 'remark', priority: 'low', language_code: 'en-IN',
    remark: { moment: 'transition_preview', nextPose: 'Mountain' },
    session: expect.objectContaining({ pose: 'Raised Arms', remainingSec: 14, alignmentScore: 100 }),
  })])
  expect(h.requests()[0].session).not.toHaveProperty('jointFeedback')
  expect(h.player.automaticPending).toBe(false)
  expect(h.heard).toEqual([])
  const synthesis = () => h.fetcher.mock.calls.filter(([url, init]) =>
    url === '/api/tts' && JSON.parse(String(init.body)).text === preview)
  expect(synthesis()).toHaveLength(1)
  expect(synthesis()[0][1].priority).toBe('low')
  expect(JSON.parse(String(synthesis()[0][1].body))).toMatchObject({ mode: 'live', language_code: 'en-IN' })
  await h.frame(10000)
  expect(h.heard).toEqual([preview])
  expect(h.state()).toMatchObject({ practice: { RIGHT: 10000 }, index: 0, paused: false, inTurn: false })
  expect(synthesis()).toHaveLength(1)
  h.end()
  await h.steadyHold(10200, 12000)
  expect(h.requests()).toHaveLength(1)
  h.command('repeat')
  h.store.setState(s => ({ lifecycle: { ...s.lifecycle, phase: 'active' } }))
  await h.frame(6000)
  expect(h.requests()).toHaveLength(2)
  h.guide.close()
})

it('pairs encouragement with the same persistent correction and never changes the practice', async () => {
  const text = copy.encouragement.support + ' ' + cueText('reach_higher', 'en-IN')
  const h = live(async () => response(text))
  await h.frame(5000, cue)
  expect(h.heard).toHaveLength(1)
  await h.frame(6000, cue, 1000)
  expect(h.requests()).toHaveLength(0)
  h.end()
  for (let t = 6200; t < 11000; t += 200) await h.frame(t, cue)
  expect(h.requests()).toHaveLength(1)
  expect(h.requests()[0].remark).toEqual({ moment: 'persistent_issue', cue })
  expect(h.heard).toHaveLength(1)
  await h.frame(11000, cue)
  expect(h.heard[1]).toBe(text)
  expect(h.spokenCue).toBe(cue)
  expect(h.state().easier).toBe(false)
  h.guide.close()
})

it('speaks a personalized improvement only after a sustained recovery and stops on a new issue', async () => {
  const text = copy.encouragement.effort + ' ' + copy.arms
  const h = live(async () => response(text))
  for (let t = 0; t <= 1600; t += 200) await h.frame(t, cue)
  expect(h.requests()).toHaveLength(0)
  await h.frame(1800)
  await h.frame(2000)
  await h.frame(2200)
  expect(h.requests()[0].remark).toEqual({ moment: 'improvement', cue })
  expect(h.heard).toEqual([])
  await h.frame(2400)
  expect(h.state().correctionsFixed).toBe(1)
  expect(h.heard).toEqual([text])
  h.observe(2600, 'Straighten your elbows')
  expect(h.player.playing).toBe(false)
  await h.steadyHold(6000)
  expect(h.requests()).toHaveLength(1)
  expect(h.heard.at(-1)).toBe(scripted)
  h.guide.close()
})

it.each(['error', 'offline', 'wrong language', 'action', 'timeout', 'pending audio', 'overrun'] as const)(
  'keeps the canned midpoint on %s without retrying or delaying the clock', async failure => {
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(), ms)
      return controller.signal
    })
    const h = live(async () => {
      if (failure === 'error') throw Error('Network unavailable')
      if (failure === 'offline') return Response.json({ offline: true })
      if (failure === 'wrong language') return response('बहुत अच्छा है।')
      if (failure === 'action') return response(preview, 'stop')
      if (failure === 'timeout') return new Promise(() => {})
      return response(preview)
    })
    const send = h.fetcher.getMockImplementation()!
    let pending: AbortSignal | undefined
    h.fetcher.mockImplementation((url, init) => {
      if (url === '/api/tts' && JSON.parse(String(init.body)).text === preview && failure === 'pending audio') {
        pending = init.signal!
        return new Promise(() => {})
      }
      return send(url, init)
    })
    if (failure === 'overrun') {
      const decode = h.context.decodeAudioData
      h.context.decodeAudioData = async bytes => {
        const clip = await decode(bytes)
        if (new TextDecoder().decode(bytes) === preview) Object.assign(clip, { duration: 10 })
        return clip
      }
    }
    await h.steadyHold(6000, 9800)
    expect(h.player.automaticPending).toBe(false)
    expect(h.requests()).toHaveLength(1)
    if (failure === 'timeout') expect(h.requests()[0].signal.aborted).toBe(true)
    await h.frame(10000)
    if (failure === 'pending audio') expect(pending?.aborted).toBe(true)
    expect(h.heard).toEqual([scripted])
    expect(h.state().lifecycle.phase).toBe('active')
    h.guide.close()
  },
)

it.each(['correction', 'warning', 'dialogue', 'language', 'entry', 'tracking loss'] as const)(
  'discards a late response after a change in %s', async reason => {
    let resolve!: (result: Response) => void
    const h = live(() => new Promise(done => { resolve = done }))
    await h.frame(6000)
    const pending = h.requests()[0].signal
    expect(pending.aborted).toBe(false)
    if (reason === 'correction') h.observe(6200, cue)
    if (reason === 'warning') h.observe(6200, 'Keep your arms at or below shoulder height')
    if (reason === 'dialogue') h.guide.listen()
    if (reason === 'language') h.options.language = 'ta-IN'
    if (reason === 'entry') h.command('repeat')
    if (reason === 'tracking loss') h.store.setState({ last: null })
    h.guide.sync()
    expect(pending.aborted).toBe(true)
    resolve(response(preview))
    await vi.advanceTimersByTimeAsync(0)
    expect(h.fetcher.mock.calls.some(([url, init]) => url === '/api/tts' && String(init.body).includes(preview))).toBe(false)
    if (reason === 'correction' || reason === 'tracking loss' || reason === 'language') {
      await h.steadyHold(6400)
      const { language } = h.options
      expect(h.heard).toEqual([feedbackLines(language).upcoming(poseName('mountain', language))])
      expect(h.requests()).toHaveLength(1)
    }
    h.guide.close()
  },
)

it('keeps a ready preview silent when another source owns the midpoint', async () => {
  const h = live()
  await h.steadyHold(6000, 9800)
  const other = h.player.automatic()!
  const clip = { duration: 3, label: 'Existing guidance' } as unknown as AudioBuffer
  await h.player.play(other, h.context, clip, 'Existing guidance', vi.fn())
  await h.steadyHold(10000, 12200)
  expect(h.player.owns(other)).toBe(true)
  h.end()
  await h.steadyHold(12400, 13400)
  expect(h.heard).toEqual(['Existing guidance'])
  expect(h.requests()).toHaveLength(1)
  h.guide.close()
})

it('revokes a prepared remark during audio resume if the correction changes', async () => {
  const h = live()
  await h.steadyHold(6000, 9800)
  let resume!: () => void
  Object.assign(h.context, {
    state: 'suspended', resume: () => new Promise<void>(done => { resume = done }),
  })
  await h.frame(10000)
  h.observe(10100, 'Keep your arms at or below shoulder height')
  Object.assign(h.context, { state: 'running' })
  resume()
  await h.step()
  expect(h.heard).toHaveLength(1)
  expect(h.heard[0]).toContain('limit_shoulders')
  h.guide.close()
})
