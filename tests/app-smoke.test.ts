import { type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'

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

async function renderRoute(path: string) {
  const location = new URL(path, 'https://yogai.test')
  vi.stubGlobal('location', location)
  vi.stubGlobal('window', { location, history: { state: { yogai: true } } })
  vi.stubGlobal('document', { getElementById: () => ({}) })
  await import('../src/main')
  return renderToStaticMarkup(root.render.mock.calls[0][0])
}

it('renders the Home route with the trial, voice selector, Vision and beginner cards', async () => {
  const html = await renderRoute('/')
  expect(html).toContain('Start live practice')
  expect(html.match(/<option /g)).toHaveLength(12)
  expect(html).toContain('Sarvam Vision')
  expect(html).toContain('Desk &amp; Seated Calm')
  expect(html).toContain('Beginner Standing Surya')
})

it('renders the camera-free session route with a silent arrival and both clips primed', async () => {
  const html = await renderRoute('/#session')
  expect(html).toContain('Guided preview')
  expect(html).toContain('data-phase="settling"')
  expect(html).toContain('Take a breath')
  expect(html).toContain('aria-keyshortcuts="Space"')
  expect(html).toContain('data-running="false"')
  expect(html).not.toContain('Full-body alignment')
  expect(html.match(/<video /g)).toHaveLength(2)
  expect(html).toContain('/poses/warrior-ii.mp4')
  expect(html).toContain('/poses/tree.mp4')
})
