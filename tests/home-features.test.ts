import { Children, createElement, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { Home } from '../src/Home'
import { homeCopy, homeSources, homeText } from '../src/homeCopy'
import { noteScan, noteCopy } from '../src/engine/healthNote'
import { HomeHero } from '../src/HomeHero'
import { RoutinePreview, createRoutine, previewSteps } from '../src/CustomRoutine'
import { SpeakButton, useDictation } from '../src/Dictation'
import { languages, type Language, type PracticeRequest } from '../src/catalog'
import { savePreferences, preferences } from '../src/engine/guardrails'
import { fallbackRoutine, offlineRoutine } from '../src/engine/routinePlan'
import { practiceHistory, saveSession, sessionFlow } from '../src/practiceHistory'
import { initial, targetMs, tick, updatePlan } from '../src/engine/sessionMachine'
import { finishHold, practicing } from './sessionFixture'

vi.mock('zustand', () => ({ useStore: (store: { getState(): unknown }) => store.getState() }))

afterEach(() => {
  vi.unstubAllGlobals()
  savePreferences()
  noteScan.setState({ reading: false, status: '' })
})

it('only breathes while the hero and the document are visible, and stops observing on exit', () => {
  const page = Object.assign(new EventTarget(), { hidden: false })
  const hero = { toggleAttribute: vi.fn() }
  const disconnect = vi.fn()
  let intersect: (visible: boolean) => void
  vi.stubGlobal('document', page)
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
      intersect = isIntersecting => callback([{ isIntersecting }])
    }
    observe = vi.fn()
    disconnect = disconnect
  })
  const cleanup = HomeHero({ children: null, onStart: vi.fn() }).props.ref(hero)
  intersect!(true)
  page.hidden = true
  page.dispatchEvent(new Event('visibilitychange'))
  intersect!(false)
  page.hidden = false
  page.dispatchEvent(new Event('visibilitychange'))
  intersect!(true)
  cleanup()
  page.dispatchEvent(new Event('visibilitychange'))
  expect(hero.toggleAttribute.mock.calls.map(([, active]) => active)).toEqual([true, false, false, false, true])
  expect(disconnect).toHaveBeenCalledOnce()
})

it('only shows the recent sessions panel after a practice has been saved', () => {
  const render = () => renderToStaticMarkup(createElement(Home, { start: vi.fn() }))
  const history = { date: '2026-12-28', flow: 'Morning Energizer', duration: 90000,
    poses: 5, correctionsFixed: 1, scope: null, alignment: null }
  vi.stubGlobal('localStorage', { getItem: () => null })
  expect(render()).not.toContain('Recent sessions')
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === 'yogai-recent-sessions' ? JSON.stringify([history]) : null,
  })
  const html = render()
  const panels = html.slice(html.indexOf('<details class="recent">'), html.indexOf('Quick practice'))
  expect(panels).toContain('<details class="recent"><summary>')
  expect(panels).toContain('Recent sessions')
  expect(panels).toContain('Morning Energizer')
  expect(panels).toContain('1 min 30 s · 1 correction fixed')
})

it('groups the note actions before the collapsed voice and text builder, then lists guided flows', () => {
  const network = vi.fn()
  const microphone = vi.fn()
  vi.stubGlobal('fetch', network)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: microphone } })
  const html = renderToStaticMarkup(createElement(Home, { start: vi.fn() }))
  const comfort = html.indexOf('Adapt yoga to your comfort')
  const builder = html.indexOf('<details class="custom-routine">')
  const guided = html.indexOf('Guided flows')
  expect(comfort).toBeGreaterThan(-1)
  expect(builder).toBeGreaterThan(comfort)
  expect(guided).toBeGreaterThan(builder)
  expect(html.indexOf('class="flow tone')).toBeGreaterThan(guided)
  const notes = html.slice(comfort, builder)
  for (const label of ['Upload a note', 'Speak a note', 'Try a sample']) expect(notes).toContain(label)
  const panel = html.slice(builder, guided)
  const summary = panel.split('</summary>')[0]
  expect(summary).toContain('Create your own routine')
  expect(summary).toContain('Say or type what you need.')
  for (const label of ['Speak your request', 'Create routine', 'type="text"'])
    expect(panel).toContain(label)
  expect(panel).not.toContain('Start routine')
  expect(html).not.toMatch(/<select|Voice language|Auto-detect|Read recap in|Two beginner poses|Mountain → Raised Arms/)
  expect(network).not.toHaveBeenCalled()
  expect(microphone).not.toHaveBeenCalled()
})

it('translates comfort, routine and history labels while keeping personal text out of the dictionary', () => {
  const summary = 'कंधे को आराम दें।'
  const title = 'My lunchtime stretch'
  const history = { date: '2026-12-28', flow: title, duration: 90000,
    poses: 5, correctionsFixed: 2, scope: null, alignment: null }
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === 'yogai-recent-sessions' ? JSON.stringify([history]) : null,
  })
  savePreferences({ summary, guardrails: ['balance-support'], disclaimer: homeCopy.disclaimer })
  noteScan.setState({ status: noteCopy.unavailable })
  const source = homeSources('ur-IN')
  expect(source).not.toContain(title)
  expect(source).not.toContain(summary)
  const t = homeText('ur-IN', new Map(source.map(line => [line, '[' + line + ']'])))
  const html = renderToStaticMarkup(createElement(Home, { start: vi.fn(), language: 'ur-IN', t }))
  for (const label of [
    'Comfort note', 'Try a sample', 'Upload a note', 'Speak a note', 'No balance holds', 'Remove balance support',
    noteCopy.unavailable, homeCopy.disclaimer, 'Clear note', 'Start adapted seated practice', 'Create your own routine',
    'A gentle break at my desk', 'Speak your request', 'Create routine', 'Recent sessions', 'Seated', 'Standing',
  ]) expect(html).toContain('[' + label + ']')
  expect(html).toContain('[Tree] ← [Mountain]')
  expect(html).toContain('1 [minute] 30 [seconds] · 2 [corrections fixed]')
  expect(html).toContain('3 [yoga poses]')
  expect(html).toContain('<bdi>' + summary + '</bdi>')
  expect(html).toContain('dir="auto">' + title + '</strong>')
})

it('keeps custom history titles even when they match catalog names or IDs', () => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
  for (const title of ['Mountain', 'desk']) {
    const request = { ...fallbackRoutine('Stretch', 'en-IN', []), title }
    saveSession({ ...initial(request), elapsed: 5000 })
  }
  saveSession({ ...initial([0]), elapsed: 5000 })
  const html = renderToStaticMarkup(createElement(Home, { start: vi.fn(), language: 'hi-IN' }))
  const history = html.split('<details class="recent">')[1].split('</details>')[0]
  expect(history).toContain('dir="auto">desk</strong>')
  expect(history).toContain('dir="auto">Mountain</strong>')
  expect(history).toContain('dir="auto">' + homeText('hi-IN')('Mountain') + '</strong>')
})

function findButton(tree: ReactNode): (() => void) | undefined {
  for (const item of Children.toArray(tree)) {
    if (!isValidElement<{ children?: ReactNode; onClick?: () => void }>(item)) continue
    if (item.type === 'button') return item.props.onClick
    const result = findButton(item.props.children)
    if (result) return result
  }
}

const codes = (Object.keys(languages) as Language[]).filter(code => code !== 'unknown')
it.each(codes)('starts exactly the previewed %s routine with its own title and temporary limits', code => {
  const start = vi.fn<(request: PracticeRequest) => void>()
  const plan = { ...fallbackRoutine('A short break', code, ['shoulder-gentle']), title: 'My gentle stretch' }
  const html = renderToStaticMarkup(createElement(RoutinePreview, { start, plan }))
  expect(html).toContain(plan.title)
  expect(html).toContain(plan.goal)
  expect(html).toContain('1 min')
  expect(html).toContain('Start routine')
  expect(html.match(/<li>/g)).toHaveLength(plan.poseIndices.length)
  expect(html).toContain('data-pose="seated-cactus"')
  expect(html).not.toContain('/poses/seated-cactus.jpg')
  const button = findButton(RoutinePreview({ start, plan }))
  button!()
  expect(start).toHaveBeenCalledOnce()
  const request = start.mock.calls[0][0]
  const practice = initial(request)
  expect(practice.ids).toEqual(plan.poseIndices)
  expect(practice.estimatedSeconds).toBe(plan.estimatedSeconds)
  // The sequence also matches a catalog flow. Only the timings are shared.
  expect(practice.flowId).toBeUndefined()
  expect(sessionFlow(practice)).toBe(plan.title)
  expect(practice.comfort.shoulders).toBe(true)
  expect(updatePlan(practice, [])).toBe(practice)
  expect(preferences.getState().guardrails).toEqual([])
  const next = updatePlan(practice, ['knee-gentle'])
  expect(next.comfort).toMatchObject({ knees: true, shoulders: true })
  expect(sessionFlow(initial(next.request, true, ['knee-gentle']))).toBe(plan.title)
})

it('sends only the request, voice language and current preferences, and falls back if the route is down or invalid', async () => {
  const saved = ['knee-gentle']
  const plan = { ...fallbackRoutine('A short break', 'te-IN', saved), title: 'చిన్న విరామం', fallback: false }
  const network = vi.fn().mockResolvedValueOnce(Response.json(plan))
    .mockResolvedValueOnce(Response.json({ ...plan, guardrails: [] }))
    .mockResolvedValueOnce(Response.json({ ...plan, poseIndices: [42, -1] }))
    .mockRejectedValueOnce(new DOMException('Timeout', 'TimeoutError'))
  vi.stubGlobal('fetch', network)
  const request = () => createRoutine('A short break', 'te-IN', saved, new AbortController().signal)
  expect(await request()).toEqual(plan)
  expect(network.mock.calls[0][0]).toBe('/api/plan')
  expect(JSON.parse(network.mock.calls[0][1].body)).toEqual({
    prompt: 'A short break', language_code: 'te-IN', guardrails: saved,
  })
  for (let i = 0; i < 3; i++) expect(await request()).toEqual(offlineRoutine('te-IN', saved))
})

it('practices the requested minutes from the preview, with temporary limits and bilateral holds', async () => {
  const prompt = '౫ నిమిషాలు కూర్చొని యోగా'
  const plan = fallbackRoutine(prompt, 'te-IN', ['knee-gentle'])
  const network = vi.fn().mockResolvedValue(Response.json(plan))
  vi.stubGlobal('fetch', network)
  const received = await createRoutine(prompt, 'hi-IN', [], new AbortController().signal)
  expect(JSON.parse(network.mock.calls[0][1].body).language_code).toBe('te-IN')
  expect(received).toEqual(plan)
  expect(received.rounds).toBe(2)
  expect(received.poseIndices.length).toBe(6)
  const start = vi.fn<(request: PracticeRequest) => void>()
  expect(renderToStaticMarkup(createElement(RoutinePreview, { start, plan }))).toContain('5 min')
  findButton(RoutinePreview({ start, plan: received }))!()
  let s = practicing(start.mock.calls[0][0])
  expect(s.ids).toEqual(plan.poseIndices)
  expect(s.holdSeconds).toEqual(plan.holdSeconds)
  expect(s.comfort.knees).toBe(true)
  s = updatePlan(s, ['balance-support'])
  expect(s.comfort).toMatchObject({ knees: true, balance: true })
  expect(s.holdSeconds).toEqual(plan.holdSeconds)
  let now = 0
  while (s.lifecycle.phase === 'active') {
    const hold = targetMs(s)
    expect(hold).toBe(plan.holdSeconds![s.index] * 1000)
    for (let t = 0; t <= hold; t += 1000) s = tick(s, now + t, 100)
    expect(s.lifecycle.phase).toBe('completing')
    s = finishHold(s, now + hold)
    now += hold + 4000
  }
  expect(s.lifecycle.phase).toBe('done')
  expect(s.completed).toBe(plan.poseIndices.length)
  expect(s.elapsed).toBe(300000)
  expect(s.poseMetrics['seated-side-stretch']?.sides?.LEFT?.practiceMs).toBeGreaterThan(0)
})

it('keeps the requested time and language when the service fails or returns invalid holds', async () => {
  const prompt = '३.५ मिनट के लिए योग'
  const saved = ['shoulder-gentle']
  const fallback = offlineRoutine('hi-IN', saved, prompt)
  const bad = { ...fallback, fallback: false }
  const network = vi.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ ...bad, holdSeconds: [] }))
    .mockResolvedValueOnce(Response.json({ ...bad, holdSeconds: [30, 10, ...bad.holdSeconds!.slice(2)] }))
    .mockResolvedValueOnce(Response.json({ ...bad, estimatedSeconds: 100 }))
  vi.stubGlobal('fetch', network)
  expect(fallback.estimatedSeconds).toBe(240)
  for (let i = 0; i < 4; i++)
    expect(await createRoutine(prompt, 'ta-IN', saved, new AbortController().signal)).toEqual(fallback)
})

it('lists each pose once in a long custom routine and marks the second round', () => {
  const plan = offlineRoutine('en-IN', [], '15 minutes')
  const html = renderToStaticMarkup(createElement(RoutinePreview, { start: vi.fn(), plan }))
  expect(html.match(/<li>/g)).toHaveLength(previewSteps(plan))
  expect(html).toContain('2 rounds')
  expect(html).not.toMatch(/\d+\. /)
})

it('stops the Home microphone before opening practice and never uploads that recording', async () => {
  const browser = Object.assign(new EventTarget(), {
    location: new URL('https://localhost/'),
    history: { state: null, pushState: vi.fn(), replaceState: vi.fn(), back: vi.fn() },
  })
  const navigation = practiceHistory(browser)
  const exit = navigation.current.exit
  const stop = vi.fn(), send = vi.fn(), receive = vi.fn(), status = vi.fn()
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }))
  vi.stubGlobal('window', browser)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('fetch', send)
  vi.stubGlobal('MediaRecorder', class {
    state = 'recording'
    start() {}
    stop() {}
  })
  const recording = useDictation(exit).speak('comfort', receive, status)
  await Promise.resolve()
  const mic = useDictation(exit)
  expect(mic.capture?.phase).toBe('recording')
  const button = (purpose: 'routine' | 'comfort') =>
    renderToStaticMarkup(createElement(SpeakButton, { mic, purpose, status, receive }))
  expect(button('comfort')).toContain('Stop recording')
  expect(button('routine')).toContain('disabled=""')
  await mic.speak('routine', receive, status)
  expect(getUserMedia).toHaveBeenCalledOnce()
  const practice = navigation.start(false)!
  expect(practice.exit.aborted).toBe(false)
  expect(exit.aborted).toBe(true)
  expect(stop).toHaveBeenCalledOnce()
  expect(useDictation(exit).capture).toBeUndefined()
  await recording
  expect(send).not.toHaveBeenCalled()
  expect(receive).not.toHaveBeenCalled()
})

it.each(['comfort', 'routine'] as const)('keeps the alternative input available after a denied %s recording', async purpose => {
  vi.stubGlobal('window', new EventTarget())
  vi.stubGlobal('MediaRecorder', class {})
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')) },
  })
  const receive = vi.fn(), status = vi.fn()
  await useDictation().speak(purpose, receive, status)
  expect(status).toHaveBeenLastCalledWith(expect.stringContaining(purpose === 'comfort' ? 'upload' : 'type'))
  expect(useDictation().capture).toBeUndefined()
  expect(receive).not.toHaveBeenCalled()
})

it.each([
  ['A short mental break', 'en-IN'], ['बैठकर थोड़ा व्यायाम', 'hi-IN'],
  ['కూర్చొని చిన్న విరామం', 'te-IN'], ['அமர்ந்து சிறு ஓய்வு', 'ta-IN'],
  ['ಕುಳಿತು ಸ್ವಲ್ಪ ವಿರಾಮ', 'kn-IN'], ['ഇരുന്നൊരു ഇടവേള', 'ml-IN'],
  ['বসে একটু বিশ্রাম', 'bn-IN'], ['બેસીને થોડો વિરામ', 'gu-IN'],
  ['मला बसून सराव करायचा आहे', 'mr-IN'], ['ਬੈਠ ਕੇ ਥੋੜ੍ਹਾ ਆਰਾਮ', 'pa-IN'],
  ['ବସି ଟିକେ ବିରାମ', 'od-IN'],
])('starts with appropriate language hints for the first typed request “%s”', async (prompt, code) => {
  const network = vi.fn().mockResolvedValue(new Response(null, { status: 503 }))
  vi.stubGlobal('fetch', network)
  const plan = await createRoutine(prompt, 'unknown', [], new AbortController().signal)
  expect(JSON.parse(network.mock.calls[0][1].body).language_code).toBe(code)
  expect(plan.language_code).toBe(code)
  expect(plan.poseSlugs).toEqual(['seated-namaste', 'seated-cactus'])
})
