import { EchoDefense } from './echoDefense'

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
}>
type Owner = Ticket & {
  controller: AbortController
  timeout?: ReturnType<typeof setTimeout>
  output?: {
    source: AudioBufferSourceNode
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
    return ticket === this.current
  }
  canListen() {
    return this.echo.open(this.echo.playbackEpoch, performance.now())
  }
  private claim(kind: Ticket['kind']): Ticket {
    const controller = new AbortController()
    this.current = { kind, controller, signal: controller.signal, token: this.token }
    return this.current
  }
  // Boundary announcements may follow a reply before the normal caption
  // hold expires. They still wait for silence and never displace a user.
  automatic(event = false, boundary = false): Ticket | undefined {
    if (event) this.cancelAutomatic('guidance')
    const now = performance.now()
    if (this.current || now < this.nextAutomaticAt) return
    if (!(event && boundary) && now < this.quietUntil) return
    return this.claim(event ? 'event' : 'guidance')
  }
  listen(): Ticket | undefined {
    if (this.inTurn) return
    // A VAD onset already in flight can arrive just as a clip starts.
    if (!this.playing && !this.canListen()) return
    this.cancelAutomatic()
    if (!this.current) return this.claim('user')
  }
  accept(ticket: Ticket, text: string) {
    return this.owns(ticket) && this.echo.accept(text, this.echo.playbackEpoch, performance.now())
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
      output.source.onended = null
      if (!completed) output.source.stop()
      output.source.disconnect?.()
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

    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.start()
    owner.output = { source, epoch: this.echo.start(text), onEnd }
    source.onended = () => this.release(ticket, ticket.kind === 'user', true)
    if (ticket.kind === 'user' && Number.isFinite(buffer.duration))
      this.expireReply(ticket, buffer.duration * 1000 + 1500)
    return true
  }
}

// Shared across practice mounts, camera changes, and Back/Forward navigation.
export const playback = new Playback()
