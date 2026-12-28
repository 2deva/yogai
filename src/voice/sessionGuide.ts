import { poses, type Language } from '../catalog'
import { DRIFT_MS, guidancePriority, type Beat, guidedLines, isLimitCue, type SessionSnapshot } from '../engine/coaching'
import { recoveryText, type Remark } from '../engine/remark'
import { coachLanguage } from '../engine/coachLanguage'
import { MAX_FRAME_GAP_MS, RECOVERY_MS, Reinforcement, type RuleFeedback } from '../engine/reinforcement'
import { gentleLean, guidedFlowLine, inlineSideSwitch, poseName } from '../engine/guidedLines'
import { feedbackLines } from '../engine/scripts/feedback'
import {
  activeLine, blockClock, boundaryLine, fitsHold, fitsWarning, lineEnded, lineStarted, pulse, type BoundaryLine,
} from '../engine/conductor'
import { opposite } from '../engine/mirrorMath'
import { canPractice, hasNextSide, recordRecovery, targetMs, type session, type SessionState } from '../engine/sessionMachine'
import { ringBowl } from './bowl'
import { cueKeyFor, cueText, playCue, prefetchCue, warningClips } from './cues'
import type { Playback, Ticket } from './playback'
import { coachRemark } from './sarvamClient'
import { cachedSpeech, decodedSpeech } from './speechAudio'

export type Guide = {
  beat: Beat
  language: Language
  guardrails: string[]
  rules?: readonly RuleFeedback[]
  steadyCue?: string | null
  snapshot?: (language: Language) => SessionSnapshot
}
type Line = { text: string; clip?: string; buffer?: AudioBuffer }
const remarkSlot = {
  improvement: 'affirmation',
  persistent_issue: 'offer',
  transition_preview: 'upcoming',
} as const
const OFFER_GAP_MS = 5000
type RemarkJob = {
  detail: Remark
  controller: AbortController
  ready?: { text: string; buffer: AudioBuffer }
}

function liveFrame(s: SessionState, now: number) {
  return !s.simulated && !s.easier && s.last !== null && now - s.last <= MAX_FRAME_GAP_MS
}

function remarkApplies({ moment, cue, nextPose }: Remark, s: SessionState, view: Guide, now: number) {
  if (!canPractice(s) || !liveFrame(s, now) || !view.rules?.length ||
      view.beat.speak === 'framing' || isLimitCue(view.beat.cueKey)) return false
  // The store can already have a new primary cue one render before the view.
  if (moment === 'persistent_issue')
    return view.steadyCue === cue && (!s.formDrift.key || s.formDrift.key === cue) &&
      view.rules.some(rule => rule.ok === false && rule.cue === cue)
  if (s.formDrift.key || view.steadyCue || view.beat.cueKey || view.rules.some(rule => rule.ok === false))
    return false
  return moment === 'improvement' || ((s.locked || s.upper.locked) && !hasNextSide(s) &&
    poses[s.ids[s.index + 1]]?.name === nextPose)
}

function offerText(s: SessionState, view: Guide) {
  // The gentle side stretch depends on the low hand placement. Keep it
  // explicit even when the optional encouragement is late or invalid.
  if (view.steadyCue === 'Lean toward your ' + s.side.toLowerCase()) {
    const low = gentleLean(poses[s.ids[s.index]].slug, view.language, view.guardrails, s.side, s.easier)
    if (low) return low
  }
  return feedbackLines(view.language).easier
}

// Use the existing midpoint slot. A side change comes before the next pose,
// and an adapted plan may have replaced the pose originally selected.
function midpointPreview(s: SessionState, g: Guide) {
  if (s.simulated || !(s.locked || s.upper.locked) || hasNextSide(s) ||
      !g.rules?.length || g.rules.some(rule => rule.ok === false)) return
  const next = poses[s.ids[s.index + 1]]
  if (!next) return s.completed > 0 ? coachLanguage(g.language).last : undefined
  if (s.index % 2 === 0) return feedbackLines(g.language).upcoming(poseName(next.slug, g.language))
}

function boundaryContent(s: SessionState, g: Guide, kind: BoundaryLine): Line {
  const { language, guardrails, beat } = g
  // The conductor credits this pose when the sign-off ends, unless the
  // student already completed it before going back to a previous pose.
  if (kind === 'session_complete') {
    const copy = coachLanguage(language)
    const recap = s.simulated ? copy.previewRecap : copy.recap
    const total = s.completed + Number(!s.completedIndices.includes(s.index))
    return { text: guidedFlowLine(s.flowId, language, 'recap', recap(total)) }
  }
  const lines = guidedLines(poses[s.ids[s.index]].slug, language, guardrails, s.side, s.easier)
  if (kind === 'intro') {
    if (beat.cueKey && isLimitCue(beat.cueKey)) return { text: beat.text, clip: beat.cueKey }
    if (s.index === 0 && s.lifecycle.entry === 0)
      return { text: guidedFlowLine(s.flowId, language, 'intro', lines.setup) }
    return { text: s.index > 0 && s.side === 'RIGHT' ? lines.transition : lines.setup }
  }
  // Telugu already introduces the left side in its setup.
  if (kind === 'release' || (kind === 'switch_sides' && s.side === 'RIGHT' && inlineSideSwitch(language, 'left')))
    return { text: lines.release }
  return { text: cueText(kind, language)!, clip: kind }
}

export function guideCaption(s: SessionState, g: Guide, listening = false) {
  const { beat, language } = g
  const copy = coachLanguage(language)
  if (s.paused) return listening ? { ...beat, text: copy.resume } : beat
  if (s.lifecycle.phase === 'done') return beat
  switch (s.lifecycle.phase) {
    case 'settling': return { pill: copy.settle, text: copy.arrival }
    case 'intro': return {
      pill: copy.intro,
      text: boundaryContent(s, g, 'intro').text,
      cueKey: isLimitCue(beat.cueKey) ? beat.cueKey : null,
    }
    case 'active':
      // Keep holding until zero. The catalog release becomes the completion line.
      if (beat.speak !== 'release') return beat
      return {
        pill: copy.hold,
        text: guidedLines(poses[s.ids[s.index]].slug, language, g.guardrails, s.side, s.easier).breath,
      }
    default: {
      const closing = s.lifecycle.phase === 'transition' && !hasNextSide(s) && s.index + 1 === s.ids.length
      return {
        pill: closing ? copy.done : copy.release,
        text: boundaryContent(s, g, closing ? 'session_complete' : hasNextSide(s) ? 'switch_sides' : 'release').text,
      }
    }
  }
}

export function voicePresentation(
  inTurn: boolean,
  voice: {
    listening: boolean
    state: string
    transcript: string
    guidanceText?: string
    reply?: { speech_text: string; caption_text: string }
  },
  caption: { text: string; cueKey?: string | null },
  language: Language,
) {
  if (isLimitCue(caption.cueKey)) return { inDialogue: false, line: caption.text }
  const answer = voice.reply?.speech_text || voice.reply?.caption_text
  // A manual interruption reserves the clock before microphone startup.
  // Invite speech only when the same input gate as the orb is open.
  const line = answer || (voice.state === 'Thinking' ? coachLanguage(language).thinking
    : inTurn && (voice.transcript || (voice.listening && cueText('listening', language))))
  return { inDialogue: !!line, line: line || voice.guidanceText || caption.text }
}

type View = Guide & { enabled: boolean; context?: AudioContext; micOn?: boolean }
type Callbacks = {
  view: () => View
  started: (text: string, correction?: string | null) => void
  ended: () => void
  unavailable: (failed: boolean) => void
}
// Use exactly the strings the future boundary will request. A correction
// seen now must never replace a later pose's planned setup in the cache.
export function upcomingLines(s: SessionState, g: Guide): Line[] {
  const { language, guardrails } = g
  const switching = hasNextSide(s)
  const lines: Line[] = []
  // During the silent arrival, the very next spoken line is this pose's intro.
  if (s.lifecycle.phase === 'settling') lines.push(boundaryContent(s, g, 'intro'))
  lines.push(boundaryContent(s, g, switching ? 'switch_sides' : 'release'))
  if (switching) {
    const other = opposite(s.side)
    const instructions = guidedLines(poses[s.ids[s.index]].slug, language, guardrails, other)
    lines.push({ text: other === 'RIGHT' && s.index > 0 ? instructions.transition : instructions.setup })
  }
  const next = poses[s.ids[s.index + 1]]
  if (next) lines.push({ text: guidedLines(next.slug, language, guardrails, 'RIGHT').transition })
  else if (!switching) lines.push(boundaryContent(s, g, 'session_complete'))
  return lines
}

let epoch = 0

// The store notifies this adapter synchronously on every frame/command.
// Revoke stale audio before React paints a new pose. The pure lifecycle
// decides what to request and when a natural source end may advance it.
export function connectGuide(store: typeof session, player: Playback, callbacks: Callbacks) {
  const sessionEpoch = ++epoch
  let entry = ''
  let easier = false
  let request: {
    ticket: Ticket; id: string; language: Language; plan: string; priority: string | null; framing: boolean; generated: boolean
    offerCue?: string
  } | undefined
  const spoken = new Set<string>()
  // A warning is eligible until it starts. Only a natural end confirms delivery.
  const warnings = new Map<string,
    | { status: 'playing' | 'completed'; safe?: { first: number; last: number } }
    | { status: 'retry'; after: number }
  >()
  let lastCueEnd = -Infinity
  let deliveredCue: string | undefined
  let recoveredCue: string | undefined
  let nextOfferAt = -Infinity
  let missingSince: number | undefined
  let closed = false
  let listenTimer: ReturnType<typeof setTimeout> | undefined

  const praise = new Reinforcement()
  let chimedEntry = ''
  let planKey = ''
  let ahead: { controller: AbortController; language: Language; line: Line } | undefined
  let queue: Line[] | undefined
  const warmedRetry = new Set<Language>()
  let safety = new AbortController()
  const warningAudio = new Map<string, Promise<AudioBuffer | undefined>>()
  const warmedFeedback = new Set<string>()

  // Decode both lengths during the drift debounce. A delayed full clip
  // must not block a ready short one. Neither request owns the speaker.
  function prepareWarning(context: AudioContext, language: Language, id: string) {
    return warningClips(id, language).map(key => {
      let audio = warningAudio.get(key)
      if (!audio) {
        audio = prefetchCue(context, language, key, safety.signal).catch(() => undefined)
        warningAudio.set(key, audio)
      }
      return { key, audio }
    })
  }

  async function selectWarning(context: AudioContext, language: Language, id: string) {
    const cold = !warningAudio.has(id)
    const choices = prepareWarning(context, language, id)
    if (context.state === 'suspended') await context.resume()
    // Promise.any preserves priority order for already decoded recordings.
    const first = await Promise.any(choices.map(async ({ key, audio }) => {
      const buffer = await audio
      if (!buffer || !fitsWarning(store.getState(), buffer.duration)) throw Error('Warning unavailable')
      return { buffer, key }
    }))
    // A warning can first appear already debounced after a dialogue.
    // Give the specific correction a brief chance to finish loading only
    // when the ready alternative will still fit after the wait.
    if (cold && first.key !== id && fitsWarning(store.getState(), first.buffer.duration + 0.2)) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const full = await Promise.race([
        choices[0].audio,
        new Promise<undefined>(resolve => { timer = setTimeout(() => resolve(undefined), 200) }),
      ])
      clearTimeout(timer)
      if (full && fitsWarning(store.getState(), full.duration)) return { buffer: full, key: id }
    }
    return first
  }

  // Keep the spent slot even after cancellation or failure. Only entering
  // another pose/side gives the guide a new generation budget.
  let remark: RemarkJob | undefined
  function prefetchRemark(s: SessionState, view: View, context: AudioContext, now: number) {
    const { language, snapshot } = view
    if (remark || !snapshot || !liveFrame(s, now) || !fitsHold(s)) return
    const gap = now - lastCueEnd
    const untilMidpoint = targetMs(s) / 2 - s.practice[s.side]
    const next = poses[s.ids[s.index + 1]]
    const cue = praise.recoveringCue
    let detail: Remark
    if (cue && !spoken.has('affirmation')) {
      detail = { moment: 'improvement', cue }
    } else if (deliveredCue && deliveredCue === view.steadyCue && !spoken.has('breath') &&
        now >= nextOfferAt && gap >= 800 && gap < OFFER_GAP_MS) {
      // Leave room for the student to respond to the original correction.
      detail = { moment: 'persistent_issue', cue: deliveredCue }
    } else if (next && !spoken.has('breath') && view.beat.speak === 'breath' &&
        untilMidpoint > 0 && untilMidpoint <= 4500 && midpointPreview(s, view)) {
      detail = { moment: 'transition_preview', nextPose: next.name }
    } else return
    if (!remarkApplies(detail, s, view, now)) return
    const job: RemarkJob = { detail, controller: new AbortController() }
    remark = job
    const { signal } = job.controller
    void coachRemark(job.detail, language, snapshot(language), signal).then(async text => {
      if (!text || signal.aborted) return
      const buffer = await cachedSpeech(context, language, text, signal, true, 'live')
      if (!signal.aborted && Number.isFinite(buffer.duration) && buffer.duration > 0) job.ready = { text, buffer }
    }).catch(() => { /* Keep the existing script and its playback slot. */ })
  }

  function readyRemark(id: string, s: SessionState, view: View, now: number) {
    if (!remark?.ready || remarkSlot[remark.detail.moment] !== id || remark.controller.signal.aborted ||
        !remarkApplies(remark.detail, s, view, now) || !fitsHold(s, remark.ready.buffer.duration)) return
    if (id === 'affirmation' && remark.detail.cue !== recoveredCue) return
    return remark.ready
  }

  // Background decoding never acquires the playback ticket. Promote matching
  // work with its original cache signal and cancel it if the ticket is revoked.
  function stopPrefetch() {
    ahead?.controller.abort()
    ahead = undefined
  }
  function foregroundSignal(ticket: Ticket, language: Language, line: Line) {
    if (ahead && ahead.language === language && ahead.line.text === line.text && ahead.line.clip === line.clip) {
      const { controller } = ahead
      ahead = undefined
      queue?.shift()
      ticket.signal.addEventListener('abort', () => controller.abort(), { once: true })
      return controller.signal
    }
    stopPrefetch()
    return ticket.signal
  }
  function warm(s: SessionState, view: View, now: number) {
    const { context, language } = view
    if (!context || player.automaticPending || player.inTurn ||
        (s.lifecycle.phase !== 'settling' && s.lifecycle.phase !== 'active')) return
    prefetchRemark(s, view, context, now)
    queue ??= upcomingLines(s, view)
    const clip = view.beat.cueKey
    if (clip && isLimitCue(clip) && !view.beat.speak)
      prepareWarning(context, language, clip)
    if (ahead) return
    // Keep optional work outside the queue so an interruption cannot
    // trigger a retry for a movement or preview that is no longer relevant.
    let line: Line | undefined = queue[0]
    if (!line && !s.simulated && !s.easier && s.last !== null && fitsHold(s)) {
      const text = [
        !spoken.has('affirmation') && recoveryText(language, view.steadyCue ?? recoveredCue),
        deliveredCue && view.steadyCue === deliveredCue && now >= nextOfferAt && offerText(s, view),
        s.practice[s.side] < targetMs(s) / 2 && midpointPreview(s, view),
      ].find(line => line && !warmedFeedback.has(line))
      if (text) {
        warmedFeedback.add(text)
        line = { text }
      }
    }
    if (!line && view.micOn && s.lifecycle.phase === 'active' && !warmedRetry.has(language)) {
      warmedRetry.add(language)
      line = { text: coachLanguage(language).retry }
      queue.push(line)
    }
    if (!line) return
    const job = ahead = { controller: new AbortController(), language, line }
    const load = line.clip
      ? prefetchCue(context, language, line.clip, job.controller.signal)
      : cachedSpeech(context, language, line.text, job.controller.signal, true)
    void load.catch(() => {}).finally(() => {
      if (ahead !== job) return
      ahead = undefined
      queue?.shift()
    })
  }

  function candidate(s: SessionState, view: View, now: number) {
    if (view.beat.speak === 'framing') {
      return missingSince !== undefined && now - missingSince >= DRIFT_MS ? view.beat.cueKey : null
    }
    const gap = now - lastCueEnd
    const normal = activeLine(s, view.beat, gap)
    if (isLimitCue(view.beat.cueKey) || !fitsHold(s)) return normal
    // A completed cue can still be needed after the alignment window closes.
    // Offer a choice once, without changing the range or repeating the demand.
    const live = liveFrame(s, now)
    // Personal touches are opportunistic. Only take a playback ticket when
    // their audio is ready, even on a slow connection.
    if (live && deliveredCue && view.steadyCue === deliveredCue && !spoken.has('breath') &&
        now >= nextOfferAt && view.rules?.some(rule => rule.ok === false && rule.cue === deliveredCue) &&
        (readyRemark('offer', s, view, now) || decodedSpeech(view.language, offerText(s, view))))
      return gap >= OFFER_GAP_MS ? 'offer' : null
    if (view.beat.speak === 'correction' || view.beat.cueKey) return normal
    if (!spoken.has('affirmation') && praise.ready(now, gap)) return 'affirmation'
    if (normal === 'breath' && live && !spoken.has('breath')) {
      const text = midpointPreview(s, view)
      if (text && (readyRemark('upcoming', s, view, now) || decodedSpeech(view.language, text))) return 'upcoming'
    }
    return normal
  }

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

  function rearmWarnings(s: SessionState, view: View) {
    // A missing frame, a pause or a render of the same frame cannot recover.
    const frame = s.last
    for (const [id, warning] of warnings) {
      if (warning.status === 'retry') continue
      if (!view.enabled || !canPractice(s) || s.simulated || frame === null || view.beat.speak === 'framing' ||
          view.beat.cueKey === id || view.rules?.some(r => r.ok !== true && r.cue && cueKeyFor(r.cue, 50) === id)) {
        warning.safe = undefined
        continue
      }
      const safe = warning.safe
      if (!safe || frame < safe.last || frame - safe.last > MAX_FRAME_GAP_MS)
        warning.safe = { first: frame, last: frame }
      else if (frame - safe.first >= RECOVERY_MS) warnings.delete(id)
      else safe.last = frame
    }
  }

  function sync() {
    if (closed) return
    const s = store.getState()
    const poseKey = [s.index, s.ids[s.index], s.lifecycle.entry, s.simulated].join('-')
    player.sync({ sessionEpoch, poseKey, side: s.side, phase: s.lifecycle.phase })
    // A correction already delivered for the original pose can still be
    // needed after the student tries the new arm placement or range.
    if (poseKey !== entry || easier !== s.easier) {
      spoken.clear()
      easier = s.easier
    }
    if (poseKey !== entry) {
      entry = poseKey
      remark?.controller.abort()
      remark = undefined
      warnings.clear()
      lastCueEnd = -Infinity
      missingSince = undefined
    }
    // A voice request gets its instruction in the reply. A button press
    // needs the same line once during the current hold.
    if (s.easier && (s.inTurn || s.lifecycle.phase === 'intro')) spoken.add('modification')
    const view = callbacks.view()
    // The practice clock is frozen while key landmarks are missing. Use
    // wall time for this hint and discard it as soon as tracking returns.
    if (view.enabled && canPractice(s) && !s.simulated && s.last === null && view.beat.speak === 'framing')
      missingSince ??= performance.now()
    else missingSince = undefined
    const plan = [entry, s.side, s.easier, s.ids[s.index + 1], view.language, ...view.guardrails].join('|')
    if (plan !== planKey || !view.enabled || s.lifecycle.phase === 'done') {
      planKey = plan
      remark?.controller.abort()
      stopPrefetch()
      queue = undefined
      safety.abort()
      safety = new AbortController()
      warningAudio.clear()
      warmedFeedback.clear()
      deliveredCue = recoveredCue = undefined
      praise.reset()
    }
    if (s.inTurn || s.paused) stopPrefetch()
    if (remark && !remark.controller.signal.aborted && !remarkApplies(remark.detail, s, view, performance.now()))
      remark.controller.abort()
    rearmWarnings(s, view)
    const tracked = view.enabled && canPractice(s) && !s.simulated && !s.easier && s.last !== null
    // Store notifications and renders can repeat the same camera frame.
    praise.observe(tracked ? view.rules : undefined, s.last ?? 0)
    if (s.lifecycle.phase === 'completing' && chimedEntry !== entry) {
      chimedEntry = entry
      if (view.enabled && !s.paused && !s.inTurn) ringBowl(view.context)
    }
    if (!view.enabled && s.lifecycle.phase === 'settling' && s.lifecycle.since !== null) {
      // A preview can temporarily return to camera calibration. Count the
      // full quiet arrival from the point when the stage is visible again.
      store.setState({ lifecycle: { ...s.lifecycle, since: null } })
      return
    }
    if (!request || !player.owns(request.ticket)) return
    const active = s.lifecycle.phase === 'active'
    const priority = guidancePriority(view.beat)
    const unsafe = active && ((!s.simulated && s.last === null && !request.framing && !isLimitCue(request.id)) ||
      (request.framing && (missingSince === undefined || view.beat.cueKey !== request.id)) ||
      (request.generated && remark?.controller.signal.aborted) ||
      (request.offerCue && !remarkApplies({ moment: 'persistent_issue', cue: request.offerCue }, s, view, performance.now())) ||
      (request.id === 'affirmation' && view.rules?.some(rule => rule.ok === false)) ||
      (!player.playing && candidate(s, view, performance.now()) !== request.id))
    // Do not truncate a budgeted line in the last three seconds or interrupt
    // a completion because the student is stepping away from the camera.
    // Allow the current warning to finish through a transient safe or
    // occluded frame. Another limit still takes priority immediately.
    const confirmingRecovery = priority === null && request.priority &&
      warnings.get(request.priority)?.status === 'playing'
    const changed = !confirmingRecovery && (active || s.lifecycle.phase === 'intro') &&
      priority !== 'release' && priority !== request.priority
    if (!view.enabled || s.paused || s.inTurn || unsafe || changed ||
        view.language !== request.language || view.guardrails.join('|') !== request.plan) {
      const interrupted = player.playing
      player.cancelAutomatic()
      if (interrupted && !s.paused && !s.inTurn && !active)
        store.setState(current => lineEnded(current, performance.now()))
    }
  }

  async function speak(ticket: Ticket, context: AudioContext, language: Language, id: string, line: Line, correction?: string | null) {
    const signal = foregroundSignal(ticket, language, line)
    const boundary = ticket.kind === 'event'
    const warningId = line.clip && isLimitCue(line.clip) ? line.clip : undefined
    const output = async (buffer: AudioBuffer, text: string) => {
      const started = await player.play(ticket, context, buffer, text, completed => {
        if (closed) return
        if (!boundary || warningId) lastCueEnd = performance.now()
        if (completed && correction && !warningId) deliveredCue = correction
        if (warningId) {
          const warning = warnings.get(warningId)
          if (completed && warning?.status === 'playing') warning.status = 'completed'
          else warnings.delete(warningId)
        }
        callbacks.ended()
        if (completed && boundary) store.setState(s => lineEnded(s, performance.now()))
      }, () => {
        const s = store.getState()
        const now = performance.now()
        if (boundary) return boundaryLine(s, now) === id
        const latest = callbacks.view()
        if (line.buffer && readyRemark(id, s, latest, now) !== line) return false
        const fits = isLimitCue(id) ? fitsWarning(s, buffer.duration) : fitsHold(s, buffer.duration)
        return (latest.beat.speak === 'framing' || fits) &&
          candidate(s, latest, now) === id
      })
      if (!started || !player.owns(ticket)) return
      if (warningId) warnings.set(warningId, { status: 'playing' })
      if (boundary) store.setState(s => lineStarted(s, performance.now(), buffer.duration))
      callbacks.unavailable(false)
      if (id === 'affirmation') praise.spoken(performance.now())
      if (id === 'offer') nextOfferAt = performance.now() + 45000
      if (id === 'offer' || id === 'upcoming') spoken.add('breath')
      // Keep the evaluator's cue with the localized line until playback ends.
      // A different check may become primary while this clip is still audible.
      callbacks.started(text, correction)
    }
    try {
      if (warningId && !boundary) {
        // Keep the original id for priority, recovery and duplicate suppression.
        const { buffer, key } = await selectWarning(context, language, warningId)
        await output(buffer, cueText(key, language)!)
      } else if (line.buffer) await output(line.buffer, line.text)
      else if (line.clip) await playCue(context, language, line.clip, output, signal)
      else await output(await cachedSpeech(context, language, line.text, signal), line.text)
    } catch {
      if (player.owns(ticket)) callbacks.unavailable(true)
    } finally {
      if (player.owns(ticket)) {
        // Rate-limit unavailable clips without treating a failed warning as delivered.
        if (!isLimitCue(id)) spoken.add(id)
        else if (!player.playing) {
          for (const key of warningClips(id, language)) warningAudio.delete(key)
          warnings.set(id, { status: 'retry', after: performance.now() + DRIFT_MS })
        }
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
    const recovery = praise.takeRecovery(now)
    if (recovery) {
      recoveredCue = recovery.cue
      store.setState(current => recordRecovery(current, recovery.cue))
    }
    // Wait for the next render's beat after a change of side or pose.
    if (s.lifecycle.entry !== before.lifecycle.entry || s.paused || s.inTurn || !view.context) return
    const { beat, language, guardrails } = view
    const boundary = boundaryLine(s, now)
    if (boundary === 'intro' && isLimitCue(beat.cueKey) && !beat.speak) return
    const id = boundary ?? candidate(s, view, now)
    const warning = id && warnings.get(id)
    if (!id || spoken.has(id) || (warning && (warning.status !== 'retry' || now < warning.after)) ||
        (!boundary && !s.simulated && s.last === null &&
        beat.speak !== 'framing' && !isLimitCue(id))) {
      warm(s, view, now)
      return
    }
    const ticket = player.automatic(!!boundary, !!boundary || isLimitCue(id) || id === 'modification')
    if (!ticket) {
      warm(s, view, now)
      return
    }
    const generated = readyRemark(id, s, view, now)
    if (!generated && remark && (remarkSlot[remark.detail.moment] === id ||
        (id === 'breath' && remark.detail.moment === 'transition_preview')))
      remark.controller.abort()
    let line: Line
    if (generated) line = generated
    else if (boundary) line = boundaryContent(s, view, boundary)
    else if (id === 'affirmation') {
      // Acknowledgement is time-sensitive. Fall back to the bundled clip
      // instead of waiting for a new synthesis after the movement is over.
      const text = recoveryText(language, recoveredCue)
      line = text && decodedSpeech(language, text) ? { text } : { text: cueText(id, language)!, clip: id }
    } else if (id === 'offer') line = { text: offerText(s, view) }
    else if (id === 'upcoming') line = { text: midpointPreview(s, view)! }
    else if (id === 'breath') line = { text: guidedLines(poses[s.ids[s.index]].slug, language, guardrails, s.side, s.easier).breath }
    else line = { text: beat.text, clip: id.startsWith('frame_') || id === 'modification' ? undefined : id }
    const repeatsCue = id === 'offer' && (generated || line.text !== feedbackLines(language).easier)
    const correction = !boundary && (repeatsCue || (beat.speak === 'correction' && id === beat.cueKey))
      ? view.steadyCue : undefined
    request = {
      ticket, id, language, plan: guardrails.join('|'), priority: guidancePriority(beat),
      framing: !boundary && beat.speak === 'framing', generated: !!generated,
      offerCue: repeatsCue ? view.steadyCue ?? undefined : undefined,
    }
    void speak(ticket, view.context, language, id, line, correction)
  }

  const unsubscribe = store.subscribe(sync)
  sync()
  return {
    sync, step, interrupt, listen,
    close() {
      clearTimeout(listenTimer)
      closed = true
      remark?.controller.abort()
      stopPrefetch()
      safety.abort()
      unsubscribe()
      player.interrupt(false)
    },
  }
}
