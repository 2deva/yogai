import { Children, createElement, isValidElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { Home } from '../src/Home'
import { RoutinePreview, createRoutine } from '../src/CustomRoutine'
import { SpeakButton, useDictation } from '../src/Dictation'
import { languages, type Language, type PracticeRequest } from '../src/catalog'
import { savePreferences, preferences } from '../src/engine/guardrails'
import { fallbackRoutine, offlineRoutine } from '../src/engine/routinePlan'
import { practiceHistory, sessionFlow } from '../src/practiceHistory'
import { initial, updatePlan } from '../src/engine/sessionMachine'

vi.mock('zustand', () => ({ useStore: (store: { getState(): unknown }) => store.getState() }))

afterEach(() => {
  vi.unstubAllGlobals()
  savePreferences()
})

it('keeps the note actions together and the custom builder closed below every guided flow', () => {
  const network = vi.fn()
  const microphone = vi.fn()
  vi.stubGlobal('fetch', network)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: microphone } })
  const html = renderToStaticMarkup(createElement(Home, { start: vi.fn() }))
  const notes = html.slice(html.indexOf('Scan a comfort note'), html.indexOf('Guided flows'))
  for (const label of ['Upload a note', 'Speak a note', 'Try a sample']) expect(notes).toContain(label)
  const builder = html.indexOf('<details class="custom-routine">')
  expect(builder).toBeGreaterThan(html.lastIndexOf('class="flow tone'))
  expect(builder).toBeLessThan(html.indexOf('Quick practice'))
  const panel = html.slice(builder, html.indexOf('Quick practice'))
  for (const label of ['Build a custom routine', 'Speak your request', 'Create routine', 'type="text"'])
    expect(panel).toContain(label)
  expect(panel).not.toContain('Start routine')
  expect(html).not.toMatch(/<select|Auto-detect|Read recap in|Two beginner poses|Mountain → Raised Arms/)
  expect(network).not.toHaveBeenCalled()
  expect(microphone).not.toHaveBeenCalled()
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
