import { flows, isCustomRoutine, poses, type FlowId, type Language } from './catalog'
import { poseName } from './engine/guidedLines'
import { recapLanguage } from './engine/recapLanguage'
import { observedAlignment, sessionFlow, type MovementMetrics, type PoseMetrics, type SessionState } from './engine/sessionMachine'
import { cueKeyFor, cueText } from './voice/cues'

type Screen = 'home' | 'calibration' | 'session' | 'recap'
export type RecapSummary = {
  simulated: boolean; stats: string[][]; date: string; flow?: string; flowId?: FlowId
  poseMetrics?: PoseMetrics; language?: Language; completed?: number
}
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
  custom?: boolean
  duration: number
  poses: number
  correctionsFixed: number
  poseMetrics?: PoseMetrics
}

// Only a sustained, visible recovery can supply a correction. Otherwise
// describe an observed hold or suggest a specific exercise to revisit.
export function practiceHighlight(metrics?: PoseMetrics, language: Language = 'en-IN') {
  if (!metrics) return
  const code = language === 'unknown' ? 'en-IN' : language
  const copy = recapLanguage[code]
  const measured = poses.flatMap(({ slug }) => {
    const metric = metrics[slug]
    return metric?.samples ? [{ ...metric, name: poseName(slug, code), seated: slug.startsWith('seated-') }] : []
  })
  measured.sort((a, b) => (b.correctionsFixed ?? 0) - (a.correctionsFixed ?? 0))
  for (const { name, recoveredCue, correctionsFixed } of measured) {
    if (!recoveredCue) continue
    const cue = cueText(cueKeyFor(recoveredCue, 50), code)
    if (cue) {
      const sentence = (correctionsFixed ?? 0) >= 2 ? copy.repeat(name) : copy.corrected(name)
      return sentence + ' “' + cue + '”'
    }
  }
  const best = measured.sort((a, b) => b.alignedMs - a.alignedMs)[0]
  if (!best) return
  if (best.alignedMs >= 1000)
    return copy.held(best.name, Math.floor(best.alignedMs / 1000), best.seated || best.upperSamples === best.samples)
  const focus = measured.sort((a, b) => a.points / a.samples - b.points / b.samples)[0]
  if (focus.points < 100 * focus.samples)
    return copy.revisit(focus.name, Math.round(focus.points / focus.samples))
}

export { sessionFlow }

function validRecord(item: SessionRecord) {
  return typeof item?.flow === 'string' && typeof item.date === 'string' &&
    Number.isFinite(Date.parse(item.date)) && Number.isFinite(item.duration) && item.duration > 0 &&
    Number.isInteger(item.poses) && item.poses >= 0 &&
    Number.isInteger(item.correctionsFixed) && item.correctionsFixed >= 0 &&
    (item.poseMetrics === undefined || validMetrics(item.poseMetrics)) &&
    (item.scope === null ? item.alignment === null :
      ['upper', 'full', 'mixed'].includes(item.scope) && item.alignment !== null &&
      Number.isInteger(item.alignment) && item.alignment >= 0 && item.alignment <= 100)
}

function validMovement(p: MovementMetrics) {
  return p && Number.isInteger(p.samples) && p.samples > 0 &&
    Number.isInteger(p.upperSamples) && p.upperSamples >= 0 && p.upperSamples <= p.samples &&
    Number.isFinite(p.points) && p.points >= 0 && p.points <= p.samples * 100 &&
    Number.isFinite(p.practiceMs) && p.practiceMs >= 0 &&
    Number.isFinite(p.alignedMs) && p.alignedMs >= 0 && p.alignedMs <= p.practiceMs
}

function validMetrics(metrics: PoseMetrics) {
  return metrics && typeof metrics === 'object' && !Array.isArray(metrics) &&
    Object.entries(metrics).every(([slug, p]) =>
      poses.some(pose => pose.slug === slug) && validMovement(p) &&
      (p.sides === undefined || p.sides && typeof p.sides === 'object' && !Array.isArray(p.sides) &&
        Object.entries(p.sides).every(([side, m]) => (side === 'LEFT' || side === 'RIGHT') && validMovement(m))) &&
      (p.correctionsFixed === undefined || Number.isInteger(p.correctionsFixed) && p.correctionsFixed >= 0) &&
      (p.recoveredCue === undefined || typeof p.recoveredCue === 'string' && !!cueKeyFor(p.recoveredCue, 50)))
}

export function recentSessions(): SessionRecord[] {
  try {
    const entries = JSON.parse(localStorage.getItem(logKey) ?? '[]')
    return Array.isArray(entries) ? entries.filter(validRecord).slice(0, limit) : []
  } catch {
    return []
  }
}

// The coach only needs the same recent totals a student can see on Home.
// Leave timestamps and per-pose measurements in the local log.
export function practiceSummary() {
  return recentSessions().slice(0, 3).map(({ flow, duration, poses: completedPoses, scope, alignment, correctionsFixed }) => ({
    flow: flows.some(f => f.name === flow) || poses.some(p => p.name === flow) ? flow : 'Custom practice',
    practiceSec: Math.round(duration / 1000), completedPoses, scope, alignment, correctionsFixed,
  }))
}

// Only save measured practice totals. Exclude notes, transcripts, camera
// frames and permission-free previews from the device's practice history.
export function saveSession(s: SessionState) {
  if (s.simulated || s.elapsed <= 0) return
  const entry: SessionRecord = {
    date: new Date().toISOString(),
    flow: sessionFlow(s),
    custom: isCustomRoutine(s.request) || undefined,
    duration: s.elapsed,
    poses: s.completed,
    ...observedAlignment(s),
    correctionsFixed: s.correctionsFixed,
    poseMetrics: s.poseMetrics,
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
      // Release any Home recording before requesting the practice microphone.
      visit.abort()
      visit = new AbortController()
      if (page.screen === 'recap') {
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
