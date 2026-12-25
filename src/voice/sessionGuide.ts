import { poses, type Language } from '../catalog'
import { guidancePriority, type Beat, guidedLines } from '../engine/coaching'
import { inlineSideSwitch } from '../engine/guidedLines'
import {
  activeLine, blockClock, boundaryLine, fitsHold, lineEnded, lineStarted, pulse, type BoundaryLine,
} from '../engine/conductor'
import { hasNextSide, type session, type SessionState } from '../engine/sessionMachine'
import { cueText, playCue } from './cues'
import type { Playback, Ticket } from './playback'
import { cachedSpeech } from './speechAudio'

export type Guide = {
  beat: Beat
  language: Language
  guardrails: string[]
}
type Line = { text: string; clip?: string }

function boundaryContent(s: SessionState, g: Guide, kind: BoundaryLine): Line {
  const { language, guardrails, beat } = g
  const lines = guidedLines(poses[s.ids[s.index]].slug, language, guardrails, s.side)
  if (kind === 'intro') {
    // Do not tell someone who is already over-bending to bend further.
    if (beat.cueKey?.startsWith('ease_')) return { text: beat.text, clip: beat.cueKey }
    return { text: s.index > 0 && s.side === 'RIGHT' ? lines.transition : lines.setup }
  }
  // Telugu already introduces the left side in its setup.
  if (kind === 'release' || (kind === 'switch_sides' && s.side === 'RIGHT' && inlineSideSwitch(language, 'left')))
    return { text: lines.release }
  return { text: cueText(kind, language)!, clip: kind }
}

export function guideCaption(s: SessionState, g: Guide) {
  const { beat, language } = g
  const hi = language === 'hi-IN', te = language === 'te-IN'
  if (s.paused || s.lifecycle.phase === 'done') return beat
  switch (s.lifecycle.phase) {
    case 'settling': return {
      pill: hi ? 'तैयारी' : te ? 'సిద్ధం' : 'Settle in',
      text: hi ? 'एक गहरी साँस लीजिए। बस शुरू करने वाले हैं।'
        : te ? 'నెమ్మదిగా శ్వాస తీసుకోండి. కాసేపట్లో మొదలుపెడదాం.'
          : 'Take a breath — starting in a moment…',
    }
    case 'intro': return {
      pill: hi ? 'तैयारी' : te ? 'సిద్ధం' : 'Get ready',
      text: boundaryContent(s, g, 'intro').text,
    }
    case 'active':
      // Keep holding until zero. The catalog release becomes the completion line.
      if (beat.phase !== 'release' || !beat.speak) return beat
      return {
        pill: hi ? 'ठहरिए' : te ? 'ఇలాగే ఉండండి' : 'Hold',
        text: guidedLines(poses[s.ids[s.index]].slug, language, g.guardrails, s.side).breath,
      }
    default: {
      const closing = s.lifecycle.phase === 'transition' && !hasNextSide(s) && s.index + 1 === s.ids.length
      return {
        pill: hi ? 'विश्राम' : te ? 'విశ్రాంతి' : 'Release',
        text: boundaryContent(s, g, closing ? 'session_complete' : hasNextSide(s) ? 'switch_sides' : 'release').text,
      }
    }
  }
}

type View = Guide & { enabled: boolean; context?: AudioContext }
type Callbacks = {
  view: () => View
  started: () => void
  ended: () => void
  unavailable: (failed: boolean) => void
}
let epoch = 0

// The store notifies this adapter synchronously on every frame/command.
// Revoke stale audio before React paints a new pose. The pure lifecycle
// decides what to request and when a natural source end may advance it.
export function connectGuide(store: typeof session, player: Playback, callbacks: Callbacks) {
  const sessionEpoch = ++epoch
  let entry = ''
  let request: { ticket: Ticket; id: string; language: Language; plan: string; priority: string | null } | undefined
  const spoken = new Set<string>()
  let lastCueEnd = -Infinity
  let closed = false
  let listenTimer: ReturnType<typeof setTimeout> | undefined

  function turn(value: boolean) {
    clearTimeout(listenTimer)
    if (!closed) store.setState(s => blockClock(s, 'inTurn', value, performance.now()))
  }
  function interrupt(listen = false) {
    player.interrupt(listen)
    turn(listen)
    // A touch/Space interruption reserves time for the first word. VAD
    // takes over the lock, or silence/denied permission releases it.
    if (listen) listenTimer = setTimeout(() => turn(false), 5000)
  }
  function listen() {
    if (closed || !callbacks.view().enabled) return
    const ticket = player.listen()
    if (!ticket) return
    turn(true)
    // The source end, a misfire, an STT failure and a manual skip all
    // release the very same lock, synchronously with the audio ticket.
    ticket.signal.addEventListener('abort', () => turn(false), { once: true })
    return ticket
  }

  function sync() {
    if (closed) return
    const s = store.getState()
    const poseKey = [s.index, s.ids[s.index], s.lifecycle.entry, s.simulated].join('-')
    player.sync({ sessionEpoch, poseKey, side: s.side, phase: s.lifecycle.phase })
    if (poseKey !== entry) {
      entry = poseKey
      spoken.clear()
      lastCueEnd = -Infinity
    }
    const view = callbacks.view()
    if (!view.enabled && s.lifecycle.phase === 'settling' && s.lifecycle.since !== null) {
      // A preview can temporarily return to camera calibration. Count the
      // full quiet arrival from the point when the stage is visible again.
      store.setState({ lifecycle: { ...s.lifecycle, since: null } })
      return
    }
    if (!request || !player.owns(request.ticket)) return
    const active = s.lifecycle.phase === 'active'
    const priority = guidancePriority(view.beat)
    const unsafe = active && ((!s.simulated && s.last === null) ||
      (!player.playing && activeLine(s, view.beat, performance.now() - lastCueEnd) !== request.id))
    // Do not truncate a budgeted line in the last three seconds or interrupt
    // a completion because the student is stepping away from the camera.
    const changed = (active || s.lifecycle.phase === 'intro') &&
      priority !== 'release' && priority !== request.priority
    if (!view.enabled || s.paused || s.inTurn || unsafe || changed ||
        view.language !== request.language || view.guardrails.join('|') !== request.plan) {
      const interrupted = player.playing
      player.cancelAutomatic()
      if (interrupted && !s.paused && !s.inTurn && !active)
        store.setState(current => lineEnded(current, performance.now()))
    }
  }

  async function speak(ticket: Ticket, context: AudioContext, language: Language, id: string, line: Line) {
    const boundary = ticket.kind === 'event'
    const output = async (buffer: AudioBuffer, text: string) => {
      const started = await player.play(ticket, context, buffer, text, completed => {
        if (closed) return
        if (!boundary) lastCueEnd = performance.now()
        callbacks.ended()
        if (completed && boundary) store.setState(s => lineEnded(s, performance.now()))
      }, () => {
        const s = store.getState()
        const now = performance.now()
        if (boundary) return boundaryLine(s, now) === id
        return fitsHold(s, buffer.duration) && activeLine(s, callbacks.view().beat, now - lastCueEnd) === id
      })
      if (!started || !player.owns(ticket)) return
      if (boundary) store.setState(s => lineStarted(s, performance.now(), buffer.duration))
      if (line.clip?.startsWith('ease_')) spoken.add(line.clip)
      callbacks.unavailable(false)
      callbacks.started()
    }
    try {
      if (line.clip) await playCue(context, language, line.clip, output, ticket.signal)
      else await output(await cachedSpeech(context, language, line.text, ticket.signal), line.text)
    } catch {
      if (player.owns(ticket)) callbacks.unavailable(true)
    } finally {
      if (player.owns(ticket)) {
        // Also remember failed lines instead of hammering an offline endpoint.
        spoken.add(id)
        if (!player.playing) player.finish(ticket)
      }
    }
  }

  function step() {
    if (closed) return
    const view = callbacks.view()
    if (!view.enabled) return
    const now = performance.now()
    const before = store.getState()
    const s = pulse(before, now)
    if (s !== before) store.setState(s)
    // Wait for the next render's beat after a change of side or pose.
    if (s.lifecycle.entry !== before.lifecycle.entry || s.paused || s.inTurn || !view.context) return
    const { beat, language, guardrails } = view
    const boundary = boundaryLine(s, now)
    // A new over-bend vetoes the normal setup immediately. Wait for the
    // same steady-drift threshold before voicing the safer instruction.
    if (boundary === 'intro' && beat.cueKey?.startsWith('ease_') && !beat.speak) return
    const id = boundary ?? activeLine(s, beat, now - lastCueEnd)
    if (!id || spoken.has(id) || (!boundary && !s.simulated && s.last === null)) return
    const ticket = player.automatic(!!boundary, !!boundary)
    if (!ticket) return
    request = { ticket, id, language, plan: guardrails.join('|'), priority: guidancePriority(beat) }
    const line = boundary ? boundaryContent(s, view, boundary)
      : id === 'breath'
        ? { text: guidedLines(poses[s.ids[s.index]].slug, language, guardrails, s.side).breath }
        : { text: beat.text, clip: id }
    void speak(ticket, view.context, language, id, line)
  }

  const unsubscribe = store.subscribe(sync)
  sync()
  return {
    sync, step, interrupt, listen,
    close() {
      clearTimeout(listenTimer)
      closed = true
      unsubscribe()
      player.interrupt(false)
    },
  }
}
