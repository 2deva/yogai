import { afterEach, expect, it, vi } from 'vitest'
import { practiceHighlight, practiceHistory, recentSessions, releaseOnExit, saveSession, sessionFlow } from '../src/practiceHistory'
import { flows } from '../src/catalog'
import { initial, recordRecovery, tick } from '../src/engine/sessionMachine'
import { practicing } from './sessionFixture'
import { Playback } from '../src/voice/playback'

afterEach(() => vi.unstubAllGlobals())

// Only traversal dispatches popstate. Back is asynchronous, just like in a
// browser, so a second Home click can race it.
function browser(path = '/') {
  const location = new URL(path, 'https://yogai.test')
  const entries = [{ url: location.href, state: null as unknown }]
  let index = 0
  const events = new EventTarget()
  function move(by: number) {
    if (!entries[index + by]) throw Error('Left the app')
    index += by
    location.href = entries[index].url
    events.dispatchEvent(new Event('popstate'))
  }
  const history = {
    get state() { return entries[index].state },
    replaceState(state: unknown, _: string, url?: string | URL | null) {
      location.href = new URL(url ?? '', location).href
      entries[index] = { url: location.href, state }
    },
    pushState(state: unknown, title: string, url?: string | URL | null) {
      entries.splice(++index)
      history.replaceState(state, title, url)
    },
    back: vi.fn(() => queueMicrotask(() => move(-1))),
  }
  return Object.assign(events, { location, history, entries, back: () => move(-1), forward: () => move(1) })
}

const summary = { simulated: false, stats: [['2', 'Poses completed']], date: '1 January' }

it('Back from live practice stops media and returns to Home in one traversal', async () => {
  const tab = browser()
  const nav = practiceHistory(tab)
  const render = vi.fn()
  nav.listen(render)
  expect(nav.current.screen).toBe('home')
  const live = nav.start(false)!
  expect(live.screen).toBe('calibration')
  expect(tab.location.hash).toBe('#session')
  const camera = vi.fn(), microphone = vi.fn(), destroyVad = vi.fn()
  const player = new Playback()
  const source = { start: vi.fn(), connect: vi.fn(), stop: vi.fn() }
  const context = { createBufferSource: () => source } as unknown as AudioContext
  await player.play(player.automatic()!, context, {} as AudioBuffer, 'Breathe', vi.fn())
  const releaseCamera = releaseOnExit(live.exit, camera)
  const releaseVoice = releaseOnExit(live.exit, () => {
    microphone()
    destroyVad()
    player.interrupt(false)
  })
  tab.back()
  expect(render).toHaveBeenCalledWith(nav.current)
  expect(nav.current.screen).toBe('home')
  expect(tab.location.hash).toBe('')
  expect(player.playing).toBe(false)
  for (const stop of [camera, microphone, destroyVad, source.stop]) expect(stop).toHaveBeenCalledOnce()
  // Unmount must not re-release the same resources.
  releaseCamera()
  releaseVoice()
  expect(camera).toHaveBeenCalledOnce()
  expect(destroyVad).toHaveBeenCalledOnce()
})

it('replaces the session with recap and cancels its last cue on Back', () => {
  const tab = browser()
  const nav = practiceHistory(tab)
  nav.listen(vi.fn())
  const practice = nav.start(true)!
  expect(practice.screen).toBe('session')
  const recap = nav.finish(practice, summary)!
  expect(recap.screen).toBe('recap')
  expect(tab.location.hash).toBe('#recap')
  expect(tab.entries).toHaveLength(2)
  expect(practice.exit.aborted).toBe(false)
  tab.back()
  expect(nav.current.screen).toBe('home')
  expect(practice.exit.aborted).toBe(true)
  tab.forward()
  expect(nav.current).toMatchObject({ screen: 'recap', summary })
  expect(nav.current.exit.aborted).toBe(false)
})

it('uses the same Back for calibration, the brand and recap without duplicate entries', async () => {
  const tab = browser()
  const nav = practiceHistory(tab)
  nav.listen(vi.fn())
  nav.home()
  expect(tab.history.back).not.toHaveBeenCalled()
  for (const recap of [false, true]) {
    const page = nav.start(false)!
    expect(nav.start(false)).toBeUndefined()
    if (recap) nav.finish(page, summary)
    nav.home()
    nav.home()
    expect(nav.finish(page, summary)).toBeUndefined()
    await Promise.resolve()
    expect(nav.current.screen).toBe('home')
    expect(tab.entries).toHaveLength(2)
  }
  expect(tab.history.back).toHaveBeenCalledTimes(2)
})

it('ignores a late completion after Back, including after another start', () => {
  const tab = browser()
  const nav = practiceHistory(tab)
  nav.listen(vi.fn())
  const first = nav.start(false)!
  tab.back()
  expect(nav.finish(first, summary)).toBeUndefined()
  const second = nav.start(true)!
  expect(nav.finish(first, summary)).toBeUndefined()
  expect(nav.current).toBe(second)
  expect(tab.location.hash).toBe('#session')
})

it.each(['#session', '?screen=session', '?demo=1', '?screen=calibration'])(
  'keeps a single Home entry for %s and restores a preview on refresh and Forward', path => {
    const tab = browser('/' + path)
    const nav = practiceHistory(tab)
    expect(nav.current.screen).toBe(path.includes('calibration') ? 'calibration' : 'session')
    const refreshed = practiceHistory(tab)
    refreshed.listen(vi.fn())
    expect(refreshed.current.screen).toBe('session')
    expect(tab.entries).toHaveLength(2)
    tab.back()
    expect(tab.location.href).toBe('https://yogai.test/')
    expect(refreshed.current.screen).toBe('home')
    tab.forward()
    expect(refreshed.current.screen).toBe('session')
  },
)

it('refreshes recap with the original totals and preserves unrelated query parameters', () => {
  const tab = browser('/?lang=hi')
  const nav = practiceHistory(tab)
  nav.finish(nav.start(false)!, summary)
  const refreshed = practiceHistory(tab)
  refreshed.listen(vi.fn())
  expect(refreshed.current).toMatchObject({ screen: 'recap', summary })
  tab.back()
  expect(tab.location.href).toBe('https://yogai.test/?lang=hi')
  expect(refreshed.current.screen).toBe('home')
})

it('opens a recommended practice from recap without stacking entries or retaining media', () => {
  const tab = browser()
  const nav = practiceHistory(tab)
  nav.listen(vi.fn())
  const first = nav.start(false)!
  const recap = nav.finish(first, summary)!
  const next = nav.start(false)!
  expect(recap.exit.aborted).toBe(true)
  expect(next.exit.aborted).toBe(false)
  expect(next.screen).toBe('calibration')
  expect(tab.history.state).toEqual({ yogai: true })
  expect(tab.entries).toHaveLength(2)
  expect(nav.finish(first, summary)).toBeUndefined()
  tab.back()
  expect(nav.current.screen).toBe('home')
  expect(next.exit.aborted).toBe(true)
})

it('stores ten recent live practices in order, with per-pose measurements', () => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
  saveSession(initial([0]))
  saveSession({ ...initial([0], true), elapsed: 20000 })
  expect(recentSessions()).toEqual([])
  const s = tick(practicing(flows[0].ids, false, ['shoulder-gentle']), 0, 80, true)
  for (let i = 1; i <= 12; i++) {
    saveSession({ ...s, elapsed: i * 1000, completed: 1, correctionsFixed: 1 })
  }
  const log = recentSessions()
  expect(log).toHaveLength(10)
  expect(log[0]).toEqual({
    date: expect.any(String), flow: 'Desk & Seated Calm', duration: 12000,
    poses: 1, alignment: 80, scope: 'upper', correctionsFixed: 1,
    poseMetrics: { 'seated-namaste': { points: 80, samples: 1, upperSamples: 1, alignedMs: 0, practiceMs: 0 } },
  })
  expect(log.at(-1)?.duration).toBe(3000)
  expect(Array.from(values.values()).join('')).not.toContain('shoulder-gentle')
  expect(sessionFlow(initial(flows[1].ids, false, ['shoulder-gentle']))).toBe('Beginner Standing Surya')
  expect(sessionFlow(initial([1], false, ['shoulder-gentle']))).toBe('Five-Pointed Star')
})

it('keeps legacy records and the exact duration and form recovery from a new seated session', () => {
  const legacy = {
    date: '2026-10-01', flow: flows[1].name, duration: 23000,
    poses: 1, alignment: 68, scope: 'full', correctionsFixed: 0,
  }
  let value = JSON.stringify([legacy, { ...legacy, poseMetrics: { chair: null } }])
  vi.stubGlobal('localStorage', {
    getItem: () => value, setItem: (_key: string, data: string) => { value = data },
  })
  let s = practicing([10])
  for (let t = 0; t <= 6500; t += 500) s = tick(s, t, t < 2000 ? 60 : 100)
  const cue = 'Bring your palms together at your chest'
  saveSession(recordRecovery(s, cue))
  const log = recentSessions()
  expect(log).toHaveLength(2)
  expect(log[1]).toEqual(legacy)
  expect(log[0]).toMatchObject({ duration: 6500, scope: 'upper', correctionsFixed: 1, poseMetrics: {
    'seated-namaste': { samples: 14, upperSamples: 14, practiceMs: 6500, alignedMs: 3500, recoveredCue: cue },
  } })
  expect(practiceHighlight(log[0].poseMetrics)).toMatch(/Seated Calm Breath.*palms together/i)
  expect(practiceHighlight(s.poseMetrics)).toContain('upper-body alignment for 3 s')
  expect(practiceHighlight(log[1].poseMetrics)).toBeUndefined()
})

it('keeps recap usable with damaged or blocked device history', () => {
  const storage = {
    getItem: vi.fn(() => 'invalid JSON'),
    setItem: () => { throw Error('Storage is full') },
  }
  vi.stubGlobal('localStorage', storage)
  expect(recentSessions()).toEqual([])
  storage.getItem.mockReturnValue('[null, {"date":true}]')
  expect(recentSessions()).toEqual([])
  storage.getItem.mockImplementation(() => { throw Error('Blocked') })
  expect(recentSessions()).toEqual([])
  expect(() => saveSession({ ...initial([0]), elapsed: 1000 })).not.toThrow()
})

it('restores independent side measurements and discards corrupt side records', () => {
  let value = '[]'
  vi.stubGlobal('localStorage', {
    getItem: () => value, setItem: (_key: string, data: string) => { value = data },
  })
  let s = practicing([5])
  for (let t = 0; t <= 2000; t += 100) s = tick(s, t, 100)
  saveSession(s)
  const [entry] = recentSessions()
  expect(entry.poseMetrics?.['standing-side-bend']?.sides).toEqual({
    RIGHT: { samples: 21, points: 2100, practiceMs: 2000, alignedMs: 1400, upperSamples: 0 },
  })
  const metric = entry.poseMetrics!['standing-side-bend']!
  metric.sides!.RIGHT!.alignedMs = 3000
  value = JSON.stringify([entry])
  expect(recentSessions()).toEqual([])
})
