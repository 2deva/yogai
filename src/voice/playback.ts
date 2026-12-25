import { EchoDefense } from './echoDefense'

export const CONVERSATION_QUIET_MS = 8000
export type Ticket = { readonly kind: 'guidance' | 'event' | 'user' }

// One owner from the start of a request through the last audio sample.
// Ticket identity, independent of echo filtering, invalidates late async work.
export class Playback {
  private readonly echo = new EchoDefense()
  private current?: Ticket
  private stopSource?: () => void
  private quietUntil = -Infinity

  get playing() {
    return !!this.stopSource
  }
  get inTurn() {
    return this.current?.kind === 'user'
  }
  owns(ticket: Ticket) {
    return ticket === this.current
  }
  canListen() {
    return this.echo.open(this.echo.playbackEpoch, performance.now())
  }
  automatic(event = false): Ticket | undefined {
    if (this.current || performance.now() < this.quietUntil) return
    if (!event && !this.canListen()) return
    return (this.current = { kind: event ? 'event' : 'guidance' })
  }
  // A real speech start takes ownership immediately, including while an
  // automatic clip is being fetched, decoded, or waiting for AudioContext.
  listen(): Ticket | undefined {
    if (this.inTurn) return
    // A VAD onset already in flight can arrive just as a clip starts.
    if (this.playing) this.cancelAutomatic()
    else if (!this.canListen()) return
    return (this.current = { kind: 'user' })
  }
  accept(ticket: Ticket, text: string) {
    return this.owns(ticket) && this.echo.accept(text, this.echo.playbackEpoch, performance.now())
  }
  finish(ticket: Ticket, quiet = false) {
    if (!this.owns(ticket)) return
    this.current = undefined
    if (quiet) this.quietUntil = performance.now() + CONVERSATION_QUIET_MS
    this.stopSource?.()
  }
  cancelAutomatic(scope: 'all' | 'guidance' = 'all') {
    const ticket = this.current
    if (ticket && ticket.kind !== 'user' && (scope === 'all' || ticket.kind === scope))
      this.finish(ticket)
  }
  interrupt(quiet = true) {
    if (this.current) this.finish(this.current)
    if (quiet) this.quietUntil = performance.now() + CONVERSATION_QUIET_MS
  }

  async play(
    ticket: Ticket,
    context: AudioContext,
    buffer: AudioBuffer,
    text: string,
    onEnd: () => void,
  ) {
    if (!this.owns(ticket) || this.playing) return false
    if (context.state === 'suspended') await context.resume()
    if (!this.owns(ticket) || this.playing) return false

    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    source.start()
    const epoch = this.echo.start(text)
    let ended = false
    this.stopSource = () => {
      this.stopSource = undefined
      source.onended = null
      if (!ended) source.stop()
      this.echo.finish(epoch, performance.now())
      onEnd()
    }
    source.onended = () => {
      ended = true
      this.finish(ticket, ticket.kind === 'user')
    }
    return true
  }
}
