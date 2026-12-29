import type { ReactElement } from 'react'
import type { RecapSummary } from '../src/practiceHistory'
import { documentLanguages } from '../src/engine/noteTypes'
import { flows, languages, type Language } from '../src/catalog'
import { flowCopy, nextFlowLabel } from '../src/engine/scripts/flows'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'

// Bundled Sarvam translations now restore a saved Home language without the network.
function bundled(code: string, source: string) {
  const bundle = JSON.parse(readFileSync(new URL('../src/home-translations/' + code + '.json', import.meta.url), 'utf8'))
  return bundle.texts[bundle.sources.indexOf(source)] as string
}

// Render the actual app route without starting a browser media device. Use
// the current store snapshot, just as the client does on the first render.
const root = vi.hoisted(() => ({ render: vi.fn<(element: ReactElement) => void>() }))
vi.mock('react-dom/client', () => ({ createRoot: () => root }))
vi.mock('zustand', () => ({ useStore: (store: { getState(): unknown }) => store.getState() }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  root.render.mockClear()
})

async function renderRoute(path: string, summary?: RecapSummary) {
  const location = new URL(path, 'https://yogai.test')
  vi.stubGlobal('location', location)
  vi.stubGlobal('window', { location, history: { state: { yogai: true, summary } } })
  vi.stubGlobal('document', { getElementById: () => ({}) })
  await import('../src/main')
  return renderToStaticMarkup(root.render.mock.calls[0][0])
}

it('offers all 23 screen languages on Home independently of voice detection', async () => {
  const html = await renderRoute('/')
  expect(html).toContain('Try seated coaching')
  expect(html).not.toContain('Voice language')
  expect(html).not.toContain('Auto-detect')
  expect(html).not.toContain('Two beginner poses')
  expect(html).toContain('Stay seated. We’ll ask for camera and microphone access.')
  const header = html.split('</header>')[0]
  expect(header).toContain('aria-label="Screen language: English"')
  expect(header).toContain('aria-haspopup="listbox" aria-expanded="false"')
  expect(header).toContain('id="screen-heading">Screen language</h2>')
  expect(header).toContain('Translates this page · Your coach detects the language you speak.')
  expect(header).toContain('Try demo')
  expect(header).not.toContain('<select')
  const list = header.split('role="listbox"')[1].split('</div>')[0]
  expect(list.match(/role="option"/g)).toHaveLength(23)
  expect(list.match(/aria-selected="true"/g)).toHaveLength(1)
  for (const [code, name] of Object.entries(documentLanguages))
    expect(list).toContain('<bdi lang="' + code + '">' + name + '</bdi>')
  expect(html).toContain('<main class="home-shell" lang="en-IN" dir="ltr">')
  expect(html).toContain('aria-label="Comfort note"')
  expect(html.split('</button>')[0]).toContain('Powered by Sarvam AI')
  expect(html.replace('Powered by Sarvam AI', '')).not.toMatch(/Sarvam|Prism|Dictate|Mayura|Token Factory|Gemma|Saaras|Bulbul/i)
  expect(html).toContain('Desk &amp; Seated Calm')
  expect(html).toContain('Beginner Standing Surya')
})

it('keeps English visible during a cache miss for a previously selected screen language', async () => {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === 'yogai-home-language' ? 'mai-IN' : null,
  })
  const html = await renderRoute('/')
  expect(html).toContain('Translating this page…')
  expect(html).toContain('Try seated coaching')
  expect(html).toContain('aria-label="Screen language: English"')
  expect(html).toContain('<main class="home-shell" lang="en-IN" dir="ltr">')
})

it.each(['hi-IN', 'ur-IN'] as const)('restores a complete %s Home before rendering, including header and catalog', async code => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
  })
  const { translateHome, saveHomeLanguage } = await import('../src/homeTranslation')
  const { homeSources } = await import('../src/homeCopy')
  const network = vi.fn(async (_url: string, init: RequestInit) => {
    const { texts } = JSON.parse(String(init.body))
    return Response.json({
      target_language_code: code, fallback: false,
      texts: texts.map((line: string) => '✓' + line),
    })
  })
  vi.stubGlobal('fetch', network)
  await translateHome(homeSources(code), code, new AbortController().signal)
  saveHomeLanguage(code)
  network.mockClear()
  vi.resetModules()
  const html = await renderRoute('/')
  expect(network).not.toHaveBeenCalled()
  expect(html).toContain('YOGAI<small aria-hidden="true">Powered by Sarvam AI</small>')
  expect(html).toContain(bundled(code, 'Try demo'))
  expect(html).toContain(((t: string) => t.slice(0, t.lastIndexOf(' ') + 1) + '<em>' + t.slice(t.lastIndexOf(' ') + 1) + '</em>')(bundled(code, 'Find your flow.')))
  expect(html).toContain(bundled(code, 'Guided flows'))
  expect(html).toContain(bundled(code, 'Try seated coaching'))
  expect(html).toContain(bundled(code, 'Quick practice'))
  expect(html).toContain(bundled(code, 'Single poses'))
  expect(html).toContain(bundled(code, 'Screen language') + ': ' + documentLanguages[code])
  expect(html).not.toMatch(/Translating this page|Auto-detect|Voice language|<select/)
  if (code === 'ur-IN') {
    expect(html).toContain('<main class="home-shell" lang="ur-IN" dir="rtl">')
    expect(html).toContain(bundled(code, 'Mountain'))
    expect(html).toContain(bundled(code, 'Desk & Seated Calm').replace('&', '&amp;'))
    expect(html).toContain(bundled(code, 'Try right at your laptop - no standing needed').split(' - ')[0])
    expect(html).toContain('Tadasana')
    expect(html).not.toContain('✓Tadasana')
  } else {
    expect(html).toContain('<main class="home-shell" lang="hi-IN" dir="ltr">')
    expect(html).toContain(flowCopy('desk', code).name)
    expect(html.match(/<q lang="([^"]+)"/)?.[1]).toBe(code)
  }
})

it.each(['/#session', '/?demo=1'])('renders a camera-free seated preview at %s with a silent arrival and both clips primed', async path => {
  const getUserMedia = vi.fn()
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  const html = await renderRoute(path)
  expect(getUserMedia).not.toHaveBeenCalled()
  expect(html).toContain('Pose 1 of 3')
  expect(html).toContain('Guided preview')
  expect(html).toContain('data-phase="settling"')
  expect(html).toContain('Take a breath')
  expect(html).toContain('aria-keyshortcuts="Space"')
  expect(html).toContain('data-running="false"')
  expect(html).not.toContain('Full-body alignment')
  expect(html.match(/<video /g)).toHaveLength(2)
  expect(html).toContain('/poses/seated-namaste.mp4')
  expect(html).toContain('/poses/seated-side-stretch.mp4')
  expect(html.split('</header>')[0]).not.toContain('Voice language')
  expect(html).not.toContain('Powered by Sarvam AI')
  expect(html).toContain('Auto-detect')
  expect(html.match(/<option /g)).toHaveLength(12)
})

it('shows the full framing requirement during calibration', async () => {
  const html = await renderRoute('/?screen=calibration')
  expect(html).toContain('Sit tall, with your back comfortably straight.')
  expect(html).toContain('Show your head and both shoulders, plus your elbows, hands or hips.')
  expect(html).toContain('Guided preview')
  expect(html.split('</header>')[0]).not.toContain('Voice language')
  const controls = html.slice(html.indexOf('class="controls"'))
  expect(controls).toContain('Voice: <span lang="en">Auto-detect</span>')
  expect(controls).toContain('aria-label="Voice language"')
  expect(controls.match(/<option /g)).toHaveLength(Object.keys(languages).length)
})

it('keeps the timer, voice bar and practice controls available in preview', async () => {
  const html = await renderRoute('/?demo=1')
  expect(html).toContain('role="timer"')
  expect(html).toContain('Follow the guide')
  expect(html).toContain('Turn on your camera for alignment feedback.')
  expect(html).toContain('<small>Now</small>Seated Calm Breath')
  expect(html).toContain('<small>Up next · right</small>Seated Side Stretch')
  expect(html).toContain('Use camera')
  expect(html).not.toContain('Enlarge instructor')
  const bar = html.slice(html.indexOf('class="caption voicebar'), html.indexOf('class="controls"'))
  expect(bar).toContain('aria-keyshortcuts="Space"')
  expect(bar).toContain('Voice: <span lang="en">Auto-detect</span>')
  expect(bar).toContain('aria-label="Voice language"')
  expect(bar).toContain('class="coach-line')
  for (const control of ['Pause', 'Easier', 'Flip side', 'Next pose', 'End session'])
    expect(html.slice(html.indexOf('class="controls"'))).toContain(control)
})

it('previews the next side before another pose or the session recap', async () => {
  await renderRoute('/?demo=1')
  const { session, initial, flip, targetMs } = await import('../src/engine/sessionMachine')
  const render = () => renderToStaticMarkup(root.render.mock.calls[0][0])
  const warrior = initial([3], true)
  warrior.lifecycle.phase = 'intro'
  session.setState(warrior)
  const right = render()
  expect(right).toContain('<small>Now · right</small>Warrior II')
  expect(right).toContain('<small>Up next · left</small>Warrior II')
  expect(right).toContain('<strong>25s</strong><small lang="en-IN">Get ready</small>')

  warrior.practice.RIGHT = targetMs(warrior)
  session.setState(flip(warrior))
  const left = render()
  expect(left).toContain('<small>Now · left</small>Warrior II')
  expect(left).toContain('<small>Up next</small>Session recap')

  const flow = initial([3, 6], true, ['balance-support'])
  flow.practice.RIGHT = targetMs(flow)
  session.setState(flip(flow))
  expect(render()).toContain('<small>Up next</small>Mountain')
})

it('shows measured results, a recommendation and sharing on a restored recap', async () => {
  const summary = {
    simulated: false, flow: 'Desk & Seated Calm', date: '25 December',
    stats: [['1 min 20 s', 'Practice time'], ['90%', 'Upper-body alignment'], ['1', 'Corrections fixed']],
  }
  const html = await renderRoute('/#recap', summary)
  for (const text of ['Desk &amp; Seated Calm', '1 min 20 s', '90%', 'Upper-body alignment',
    'Corrections fixed', 'Next recommended flow', 'Share / Save card'])
    expect(html).toContain(text)
  expect(html).not.toContain('Full-body alignment')
  expect(html).not.toContain('Voice language')
})

const routines = flows.filter(flow => flow.goal)
const voices = (Object.keys(languages) as Language[]).filter(code => code !== 'unknown')
it.each(routines.flatMap(flow => voices.map(language => ({ flow, language }))))(
  'restores the $language title and repeat recommendation for $flow.name by ID',
  async ({ flow, language }) => {
    const html = await renderRoute('/#recap', {
      flowId: flow.id, language, simulated: true, date: '28 December', stats: [],
    })
    const name = flowCopy(flow.id, language).name
    expect(html).toContain(`<p lang="${language}">${name} · Guided preview`)
    expect(html).toContain(`<small>${nextFlowLabel(language)}</small>${name}`)
    expect(html).toMatch(new RegExp(`<option value="${language}"[^>]*selected=""`))
    expect(html).not.toContain('Original')
    expect(html.includes('Translating recap…')).toBe(language !== 'en-IN')
    if (language !== 'en-IN') expect(html).not.toContain(flow.name)
  },
)

it.each(['knee-gentle', 'balance-support'])('updates the balance card time and posters for %s', async tag => {
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === 'yogai-guardrails'
      ? JSON.stringify({ guardrails: [tag], summary: '', disclaimer: '' }) : null,
  })
  const html = await renderRoute('/')
  const card = html.split('Standing Balance Basics</h3>')[1].split('</button>')[0]
  expect(card).toContain('1 min')
  expect(card).not.toContain('tree.jpg')
  expect(card.match(/mountain\.jpg/g)).toHaveLength(2)
})

it('shows different localized names for a measured desk break and the suggested longer practice', async () => {
  const hold = { practiceMs: 25000, alignedMs: 24000, points: 5000, samples: 50, upperSamples: 50 }
  const html = await renderRoute('/#recap', {
    flow: 'One-Minute Desk Reset', simulated: false, language: 'te-IN', date: '28 December',
    stats: [['50 s', 'Practice time']], completed: 2,
    poseMetrics: { 'seated-namaste': hold, 'seated-cactus': hold },
  })
  expect(html).toContain(flowCopy('desk-reset', 'te-IN').name)
  expect(html.split('class="next-flow"')[1]).toContain(flowCopy('evening-unwind', 'te-IN').name)
  expect(html).not.toContain('Desk &amp; Seated Calm')
})

it.each([
  [false, 0, false],
  [false, 5, true],
  [true, 5, false],
] as const)('checks measured coverage on a restored standing recap (preview %s, completed %i)', async (simulated, completed, advance) => {
  const strong = (seconds: number) => ({
    samples: 100, upperSamples: 0, points: 9500, practiceMs: seconds * 1000, alignedMs: seconds * 850,
  })
  const html = await renderRoute('/#recap', {
    flow: 'Beginner Standing Surya', date: '26 December', stats: [], simulated, completed,
    poseMetrics: completed ? {
      mountain: strong(40), 'raised-arms': strong(20), chair: strong(15),
      'standing-side-bend': { ...strong(40), sides: { LEFT: strong(20), RIGHT: strong(20) } },
    } : { mountain: strong(5) },
  })
  expect(html.includes('Strength &amp; Mobility')).toBe(advance)
  expect(html.includes('practice-highlight')).toBe(!simulated)
})

it('keeps both substitutions visible on Home even with the seated default', async () => {
  const settings = JSON.stringify({
    guardrails: ['shoulder-gentle', 'balance-support'], summary: 'आराम से अभ्यास करें।', disclaimer: '',
  })
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => key === 'yogai-guardrails' ? settings : null,
  })
  const html = await renderRoute('/')
  expect(html).toContain('Raised Arms → Five-Pointed Star')
  expect(html).toContain('Tree → Mountain')
  expect(html).toContain('No balance holds')
  expect(html).toContain('Arms at or below shoulder height')
  expect(html).toContain('Start adapted seated practice')
  expect(html).toContain('aria-label="Remove balance support"')
  expect(html).toContain('aria-label="Remove shoulder protection"')
  expect(html).toContain('Why did the pose change?')
  expect(html).not.toContain('/poses/seated-side-stretch.jpg')
  expect(html).toContain('Clear')
  expect(html).not.toContain('Auto-detect')
})

it('carries the active variation into the actual practice video and setup', async () => {
  await renderRoute('/?demo=1')
  const { session, initial } = await import('../src/engine/sessionMachine')
  const practice = initial([11], true, ['shoulder-gentle'])
  practice.lifecycle.phase = 'intro'
  session.setState(practice)
  const html = renderToStaticMarkup(root.render.mock.calls[0][0])
  expect(html).toContain('Comfort modification')
  expect(html.match(/Keep your hands on your thighs and lean gently to your right\./g)).toHaveLength(2)
  expect(html).not.toContain('Raise your left arm')
  expect(html).not.toContain('/poses/seated-side-stretch.')
  expect(html).not.toContain('<video')
  session.setState(initial([11], true))
  expect(renderToStaticMarkup(root.render.mock.calls[0][0])).not.toContain('Comfort modification')
})

it('shows a measured correction and repeats the seated flow when a pose still needs practice', async () => {
  const result: RecapSummary = {
    simulated: false, flow: 'Desk & Seated Calm', date: '26 December',
    stats: [['23 s', 'Practice time'], ['72%', 'Upper-body alignment']],
    poseMetrics: {
      'seated-side-stretch': {
        samples: 20, upperSamples: 20, points: 1440, alignedMs: 4200, practiceMs: 23000,
        recoveredCue: 'Lean toward your right',
      },
    },
  }
  const html = await renderRoute('/#recap', result)
  expect(html).toMatch(/corrected your form in Seated Side Stretch.*right/i)
  expect(html).toContain('23 s')
  expect(html).toMatch(/Next recommended flow.*Desk &amp; Seated Calm/)
  expect(html).not.toContain('Full-body')
})

it.each([
  ['Listening', true, 'Listening…'],
  ['Listening', false, 'Mic on'],
  ['Coaching', false, 'Speaking…'],
] as const)('renders the microphone status during %s with active capture %s', async (state, listening, label) => {
  vi.doMock('../src/voice/useVoice', () => ({ useVoice: () => ({ state, micOn: true, listening }) }))
  try {
    const html = await renderRoute('/?demo=1')
    expect(html).toContain('aria-describedby="mic-status"')
    expect(html).toContain('class="orb-label" aria-hidden="true">' + label)
    expect(html).toContain('role="status" aria-live="polite">' + label)
    if (!listening) expect(html).not.toContain('Listening…')
  } finally {
    vi.doUnmock('../src/voice/useVoice')
  }
})

it('shows the easier seated guide and cue immediately without a saved shoulder note', async () => {
  await renderRoute('/?demo=1')
  const { session, initial } = await import('../src/engine/sessionMachine')
  const { control } = await import('../src/engine/conductor')
  const state = initial([11], true)
  state.lifecycle.phase = 'active'
  session.setState(control(state, 'easier', 5000))
  const html = renderToStaticMarkup(root.render.mock.calls[0][0])
  expect(html).toContain('Comfort modification')
  expect(html).not.toContain('Raise your left arm')
  expect(html).not.toContain('/poses/seated-side-stretch.')
  expect(html).not.toContain('<video')
  expect(html.match(/Keep your hands on your thighs and lean gently to your right\./g)).toHaveLength(2)
})

it.each([2, 9])('offers a manual easier option and displays the matching hands-on-hips guide for pose %i', async id => {
  await renderRoute('/?demo=1')
  const { session, initial } = await import('../src/engine/sessionMachine')
  const { control } = await import('../src/engine/conductor')
  const { poses } = await import('../src/catalog')
  const state = initial([id], true)
  state.lifecycle.phase = 'active'
  session.setState(state)
  const render = () => renderToStaticMarkup(root.render.mock.calls[0][0])
  expect(render()).toMatch(/<button aria-label="Make it easier" aria-pressed="false">/)
  session.setState(control(state, 'easier', 5000))
  const html = render()
  expect(html).toContain('aria-label="Make it easier" aria-pressed="true" disabled=""')
  expect(html.match(/data-arms="hips"/g)).toHaveLength(2)
  expect(html).toContain(poses[id].modification)
  expect(html).not.toContain('<video')
})

it.each([false, true])('gates both the orb and interruption prompt on mic readiness (%s)', async listening => {
  vi.doMock('../src/voice/useVoice', () => ({ useVoice: () => ({
    state: 'Listening', listening, micOn: listening, transcript: '', dialogue: true,
  }) }))
  try {
    await renderRoute('/?demo=1')
    const { session } = await import('../src/engine/sessionMachine')
    session.setState({ inTurn: true })
    const html = renderToStaticMarkup(root.render.mock.calls[0][0])
    expect(html.includes('Listening…')).toBe(listening)
    expect(html.includes('listening. Go ahead.')).toBe(listening)
    expect(html.includes('data-mode="dialogue"')).toBe(listening)
  } finally {
    vi.doUnmock('../src/voice/useVoice')
  }
})

it.each([
  [false, false], [true, false], [true, true],
] as const)('offers spoken resume only with ready capture (mic on %s, listening %s)', async (micOn, listening) => {
  vi.doMock('../src/voice/useVoice', () => ({ useVoice: () => ({
    state: micOn ? 'Listening' : 'Idle', micOn, listening, transcript: '',
  }) }))
  try {
    await renderRoute('/?demo=1')
    const { session } = await import('../src/engine/sessionMachine')
    session.setState({ paused: true })
    const html = renderToStaticMarkup(root.render.mock.calls[0][0])
    expect(html.includes('Say resume')).toBe(listening)
    expect(html.includes('Tap Resume')).toBe(!listening)
  } finally {
    vi.doUnmock('../src/voice/useVoice')
  }
})

it('starts the adapted stretch and removes one reviewed protection without clearing the others', async () => {
  const { savePreferences, preferences } = await import('../src/engine/guardrails')
  const { Home } = await import('../src/Home')
  const { Badges } = await import('../src/Badges')
  const { noteScan } = await import('../src/engine/healthNote')
  const { initial } = await import('../src/engine/sessionMachine')
  const { Children, isValidElement } = await import('react')
  const start = vi.fn()
  const settings = { guardrails: ['balance-support', 'shoulder-gentle', 'knee-gentle'], summary: 'Use support.', disclaimer: '' }
  savePreferences(settings)
  try {
    // The route uses the current store snapshot. Exercise the actual handlers
    // on its two controls, including the disabled state during another scan.
    const controls = () => {
      const home = Home({ start, language: 'ta-IN' })
      const buttons = new Map<string, { onClick: () => void; disabled?: boolean }>()
      type ElementProps = {
        children?: React.ReactNode
        'aria-label'?: string
        className?: string
        disabled?: boolean
        onClick?: () => void
      }
      function visit(children: React.ReactNode) {
        Children.forEach(children, element => {
          if (!isValidElement<ElementProps>(element)) return
          const props = element.props
          if (element.type === Badges) return visit(Badges(props))
          const name = props['aria-label'] ?? props.className
          if (name && props.onClick) buttons.set(name, { onClick: props.onClick, disabled: props.disabled })
          visit(props.children)
        })
      }
      visit(home)
      return buttons
    }
    const html = renderToStaticMarkup(Home({ start, language: 'ta-IN' }))
    expect(html).toContain('இந்த ஆசனத்தை ஏன் மாற்றினீர்கள்?')
    expect(html).not.toContain('<select')
    controls().get('start-adapted')!.onClick()
    expect(start).toHaveBeenCalledExactlyOnceWith([11, 12, 10])
    noteScan.setState({ reading: true })
    expect(controls().get('Remove balance support')!.disabled).toBe(true)
    noteScan.setState({ reading: false })
    const tree = () => initial([6], false, preferences.getState().guardrails).ids[0]
    expect(tree()).toBe(0)
    controls().get('Remove balance support')!.onClick()
    expect(tree()).toBe(0)
    expect(preferences.getState().guardrails).toEqual(['shoulder-gentle', 'knee-gentle'])
    expect(controls().has('Remove balance support')).toBe(false)
    expect(controls().has('Remove shoulder protection')).toBe(true)
    controls().get('clear-note')!.onClick()
    expect(preferences.getState().guardrails).toEqual([])
    expect(tree()).toBe(6)
    expect(controls().has('start-adapted')).toBe(false)
  } finally {
    savePreferences()
    noteScan.setState({ reading: false, status: '' })
  }
})

it('offers all 23 reading languages and defaults an unset session language to English', async () => {
  const fetcher = vi.fn()
  vi.stubGlobal('fetch', fetcher)
  const html = await renderRoute('/?screen=recap')
  expect(html).toContain('aria-label="Read recap in"')
  expect(html).toMatch(/<option value="en-IN"[^>]*selected=""/)
  expect(html.match(/<option /g)).toHaveLength(23)
  for (const [code, name] of Object.entries(documentLanguages)) {
    expect(html).toContain('value="' + code + '"')
    expect(html).toContain(name)
  }
  expect(html).not.toMatch(/Auto-detect|Mayura|Sarvam/)
  expect(fetcher).not.toHaveBeenCalled()
})

it('isolates numeric values and keeps an unknown-language session in English', async () => {
  const html = await renderRoute('/#recap', {
    simulated: false, language: 'unknown', date: '28 December', stats: [['100%', 'Alignment'], ['2 min', 'Practice time']],
  })
  expect(html).toContain('<bdi dir="ltr">100%</bdi>')
  expect(html).toContain('<bdi dir="ltr">2 min</bdi>')
  expect(html).toMatch(/<option value="en-IN"[^>]*selected=""/)
  expect(html).not.toMatch(/Translating recap|Original/)
})
