import { EchoDefense } from './echoDefense'
import { plausibleSpeech, type PlayingStream } from './mp3Stream'

export const CONVERSATION_QUIET_MS = 8000
export const BREATH_GAP_MS = 650
export type AudioToken = Readonly<{
  sessionEpoch: number
  poseKey: string
  side: string
  phase: string
}>
export type Ticket = Readonly<{
  kind: 'guidance' | 'event' | 'user'
  token: AudioToken
  signal: AbortSignal
  capture?: Readonly<{ epoch: number; at: number }>
}>
type Owner = Ticket & {
  controller: AbortController
  timeout?: ReturnType<typeof setTimeout>
  output?: {
    stop: (completed: boolean) => void
    epoch: number
    onEnd: (completed: boolean) => void
  }
}

// One owner from the start of a request through the last audio sample.
// Every ticket has a distinct identity even when a side or phase repeats.
export class Playback {
  private readonly echo = new EchoDefense()
  private current?: Owner
  private token: AudioToken = { sessionEpoch: 0, poseKey: '', side: '', phase: 'settling' }
  private quietUntil = -Infinity
  private nextAutomaticAt = -Infinity

  sync(next: AudioToken) {
    const { sessionEpoch, poseKey, side, phase } = this.token
    if (sessionEpoch === next.sessionEpoch && poseKey === next.poseKey &&
        side === next.side && phase === next.phase) return
    if (sessionEpoch !== next.sessionEpoch) this.quietUntil = -Infinity
    this.token = { ...next }
    this.interrupt(false)
  }
  get activeAudioCount() {
    return this.current?.output ? 1 : 0
  }
  get playing() {
    return this.activeAudioCount > 0
  }
  get inTurn() {
    return this.current?.kind === 'user'
  }
  get automaticPending() {
    return !!this.current && this.current.kind !== 'user'
  }
  owns(ticket: Ticket) {
    return !!this.current && ticket === this.current
  }
  canListen() {
    return this.echo.open(this.echo.playbackEpoch, performance.now())
  }
  private claim(kind: Ticket['kind'], capture?: Ticket['capture']): Ticket {
    const controller = new AbortController()
    this.current = { kind, controller, signal: controller.signal, token: this.token, capture }
    return this.current
  }
  // Boundaries and safety warnings can follow a reply before the caption
  // hold expires. They still wait for silence and never displace a user.
  automatic(event = false, priority = false): Ticket | undefined {
    if (event) this.cancelAutomatic('guidance')
    const now = performance.now()
    if (this.current || now < this.nextAutomaticAt) return
    if (!priority && now < this.quietUntil) return
    return this.claim(event ? 'event' : 'guidance')
  }
  listen(): Ticket | undefined {
    if (this.inTurn) return
    // Only an eligible onset can preempt a pending decode. Once playback
    // starts, a late VAD event may be the coach's own voice.
    const capture = this.echo.capture(performance.now())
    if (!capture) return
    this.cancelAutomatic()
    if (!this.current) return this.claim('user', capture)
  }
  accept(ticket: Ticket, text: string) {
    return this.owns(ticket) && !!ticket.capture &&
      this.echo.accept(text, ticket.capture.epoch, ticket.capture.at)
  }
  // Decoding and AudioContext.resume() may never settle on a blocked device.
  // A lost onended must not leave a dialogue holding the practice clock.
  expireReply(ticket: Ticket, ms: number) {
    const owner = this.current
    if (owner !== ticket || owner.kind !== 'user') return
    clearTimeout(owner.timeout)
    owner.timeout = setTimeout(() => this.finish(ticket, true), ms)
  }
  private release(ticket: Ticket, quiet: boolean, completed: boolean) {
    const owner = this.current
    if (!owner || owner !== ticket) return
    this.current = undefined
    clearTimeout(owner.timeout)
    const now = performance.now()
    if (quiet) this.quietUntil = now + CONVERSATION_QUIET_MS
    const output = owner.output
    if (output) {
      output.stop(completed)
      this.echo.finish(output.epoch, now)
      this.nextAutomaticAt = now + BREATH_GAP_MS
    }
    // Abort handlers and end callbacks can dispatch a new command. The old
    // source must already be disconnected before either can run.
    owner.controller.abort()
    output?.onEnd(completed)
  }
  finish(ticket: Ticket, quiet = false) {
    this.release(ticket, quiet, false)
  }
  cancelAutomatic(scope: 'all' | 'guidance' = 'all') {
    const ticket = this.current
    if (ticket && ticket.kind !== 'user' && (scope === 'all' || ticket.kind === scope))
      this.finish(ticket)
  }
  interrupt(quiet = true) {
    if (quiet) this.quietUntil = performance.now() + CONVERSATION_QUIET_MS
    if (this.current) this.finish(this.current)
  }

  async play(
    ticket: Ticket,
    context: AudioContext,
    buffer: AudioBuffer,
    text: string,
    onEnd: (completed: boolean) => void,
    canStart?: () => boolean,
  ) {
    if (!this.owns(ticket) || this.playing) return false
    if (context.state === 'suspended') await context.resume()
    if (context.state && context.state !== 'running') return false
    const owner = this.current
    if (!owner || owner !== ticket || owner.output || canStart?.() === false) return false

    this.startBuffer(owner, context, buffer, text, onEnd)
    return true
  }

  private startBuffer(
    owner: Owner, context: AudioContext, buffer: AudioBuffer, text: string,
    onEnd: (completed: boolean) => void, offset = 0,
  ) {
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.start(0, offset)
    const stop = (completed: boolean) => {
      source.onended = null
      if (!completed) source.stop()
      source.disconnect?.()
    }
    owner.output = { stop, epoch: this.echo.start(text), onEnd }
    source.onended = () => this.release(owner, owner.kind === 'user', true)
    if (owner.kind === 'user' && Number.isFinite(buffer.duration))
      this.expireReply(owner, (buffer.duration - offset) * 1000 + 1500)
  }

  // Keep the same turn and echo gate through a stream failure. Only one
  // buffered repair is permitted, resuming at the last audible position.
  playStream(
    ticket: Ticket, context: AudioContext, stream: PlayingStream, text: string,
    onEnd: (completed: boolean) => void, recover: () => Promise<AudioBuffer>,
  ) {
    const owner = this.current
    if (!owner || owner !== ticket || owner.kind !== 'user' || owner.output) {
      stream.stop()
      return false
    }
    owner.output = { stop: stream.stop, epoch: this.echo.start(text), onEnd }
    this.expireReply(ticket, 30000)
    void stream.done.then(async ({ completed, position }) => {
      if (!this.owns(ticket)) return
      if (completed && plausibleSpeech(text, position)) return this.release(ticket, true, true)
      this.expireReply(ticket, 5000)
      try {
        const buffer = await recover()
        ticket.signal.throwIfAborted()
        if (context.state === 'suspended') await context.resume()
        if (!this.owns(ticket)) return
        if (context.state !== 'running') throw Error('Audio unavailable')
        if (!Number.isFinite(buffer.duration) || buffer.duration <= 0) throw Error('Empty repair')
        // A new synthesis can be shorter. Replay it if seeking would leave
        // only silence or clip the last syllable.
        const offset = position > 0 && position < buffer.duration - 0.2 ? position : 0
        this.startBuffer(owner, context, buffer, text, onEnd, offset)
      } catch {
        this.finish(ticket, true)
      }
    })
    return true
  }
}

// Shared across practice mounts, camera changes, and Back/Forward navigation.
export const playback = new Playback()
