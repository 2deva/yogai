import { flows, poses } from './catalog'
import { observedAlignment, type SessionState } from './engine/sessionMachine'

type Screen = 'home' | 'calibration' | 'session' | 'recap'
export type RecapSummary = { simulated: boolean; stats: string[][]; date: string; flow?: string }
type Page = { screen: Screen; exit: AbortSignal; summary?: RecapSummary }
type Browser = {
  location: Pick<Location, 'href'>
  history: Pick<History, 'state' | 'pushState' | 'replaceState' | 'back'>
  addEventListener(type: 'popstate', listener: () => void): void
  removeEventListener(type: 'popstate', listener: () => void): void
}

const logKey = 'yogai-recent-sessions'
const limit = 10
type SessionRecord = ReturnType<typeof observedAlignment> & {
  date: string
  flow: string
  duration: number
  poses: number
  correctionsFixed: number
}

export function sessionFlow(s: SessionState) {
  const requested = s.requestedIds
  const flow = flows.find(({ ids }) =>
    ids.length === requested.length && ids.every((id, index) => id === requested[index]))
  return flow?.name ?? (s.ids.length === 1 ? poses[s.ids[0]].name : 'Custom practice')
}

function validRecord(item: SessionRecord) {
  return typeof item?.flow === 'string' && typeof item.date === 'string' &&
    Number.isFinite(Date.parse(item.date)) && Number.isFinite(item.duration) && item.duration > 0 &&
    Number.isInteger(item.poses) && item.poses >= 0 &&
    Number.isInteger(item.correctionsFixed) && item.correctionsFixed >= 0 &&
    (item.scope === null ? item.alignment === null :
      ['upper', 'full', 'mixed'].includes(item.scope) && item.alignment !== null &&
      Number.isInteger(item.alignment) && item.alignment >= 0 && item.alignment <= 100)
}

export function recentSessions(): SessionRecord[] {
  try {
    const entries = JSON.parse(localStorage.getItem(logKey) ?? '[]')
    return Array.isArray(entries) ? entries.filter(validRecord).slice(0, limit) : []
  } catch {
    return []
  }
}

// Only save measured practice totals. Exclude notes, transcripts, camera
// frames and permission-free previews from the device's practice history.
export function saveSession(s: SessionState) {
  if (s.simulated || s.elapsed <= 0) return
  const entry: SessionRecord = {
    date: new Date().toISOString(),
    flow: sessionFlow(s),
    duration: s.elapsed,
    poses: s.completed,
    ...observedAlignment(s),
    correctionsFixed: s.correctionsFixed,
  }
  try {
    localStorage.setItem(logKey, JSON.stringify([entry, ...recentSessions()].slice(0, limit)))
  } catch {
    // The current recap remains available if storage is blocked or full.
  }
}

// Stop a resource immediately on Back, or on ordinary React unmount (for
// example, switching from the camera to a preview). Run cleanup only once.
export function releaseOnExit(exit: AbortSignal, release: () => void) {
  if (exit.aborted) release()
  else exit.addEventListener('abort', release, { once: true })
  return () => {
    exit.removeEventListener('abort', release)
    if (!exit.aborted) release()
  }
}

// Calibration and practice share an entry. Recap takes its place so Back
// never reopens a camera or steps through a completed practice.
export function practiceHistory(browser: Browser) {
  const { history, location } = browser
  const url = new URL(location.href)
  const direct = url.searchParams.get('screen')
  const preview = direct === 'session' || url.searchParams.get('demo') === '1'
  const initial: Screen = preview ? 'session'
    : direct === 'calibration' || direct === 'recap' ? direct
    : url.hash === '#session' ? 'session'
    : url.hash === '#recap' ? 'recap' : 'home'
  url.searchParams.delete('screen')
  url.searchParams.delete('demo')
  const homeURL = url.pathname + url.search
  const entry = { yogai: true }
  const routeURL = (screen: Screen) => homeURL + (screen === 'recap' ? '#recap' : '#session')

  // Give a deep link the same Home destination as a start from the UI.
  // The marker survives reload, so refreshing cannot stack extra entries.
  if (initial !== 'home' && !history.state?.yogai) {
    history.replaceState(null, '', homeURL)
    history.pushState(entry, '', routeURL(initial))
  }

  let visit = new AbortController()
  let page: Page = { screen: initial, exit: visit.signal, summary: history.state?.summary }
  let leaving = false
  return {
    get current() { return page },
    listen(render: (next: Page) => void) {
      function pop() {
        visit.abort()
        leaving = false
        visit = new AbortController()
        // Forward and refresh may open a preview, never a new live capture.
        const hash = new URL(location.href).hash
        const screen = hash === '#session' ? 'session' : hash === '#recap' ? 'recap' : 'home'
        page = { screen, exit: visit.signal, summary: history.state?.summary }
        render(page)
      }
      browser.addEventListener('popstate', pop)
      return () => browser.removeEventListener('popstate', pop)
    },
    start(demo: boolean) {
      if (leaving || (page.screen !== 'home' && page.screen !== 'recap')) return
      if (page.screen === 'recap') {
        visit.abort()
        visit = new AbortController()
        history.replaceState(entry, '', routeURL('session'))
      } else {
        history.pushState(entry, '', routeURL('session'))
      }
      page = { screen: demo ? 'session' : 'calibration', exit: visit.signal }
      return page
    },
    finish(from: Page, summary: RecapSummary) {
      // A completion cue may still be decoding when Back is pressed.
      if (leaving || page !== from || page.screen === 'recap' || page.screen === 'home') return
      // Keep just the displayed totals for refresh, never a stream, note,
      // transcript or session object.
      history.replaceState({ ...entry, summary }, '', routeURL('recap'))
      page = { screen: 'recap', exit: visit.signal, summary }
      return page
    },
    home() {
      if (page.screen === 'home' || leaving) return
      leaving = true
      history.back()
    },
  }
}
