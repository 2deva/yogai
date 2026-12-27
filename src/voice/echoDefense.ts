import { localCommand } from '../engine/commands'

export const audioConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
}
export const ECHO_TAIL_MS = 450
const tokens = (t: string) =>
  t
    .normalize()
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
export class EchoDefense {
  playbackEpoch = 0
  private playing = false
  private ended = -Infinity
  private spoken = new Set<string>()
  private phrase = ''
  start(text: string) {
    const words = tokens(text)
    this.spoken = new Set(words)
    this.phrase = words.join(' ')
    this.playing = true
    return ++this.playbackEpoch
  }
  finish(epoch: number, now: number) {
    if (epoch === this.playbackEpoch) {
      this.playing = false
      this.ended = now
    }
  }
  interrupt(now: number) {
    this.finish(++this.playbackEpoch, now)
  }
  open(epoch: number, now: number) {
    return (
      epoch === this.playbackEpoch && !this.playing && now - this.ended >= ECHO_TAIL_MS
    )
  }
  capture(at: number) {
    const epoch = this.playbackEpoch
    return this.open(epoch, at) ? { epoch, at } : undefined
  }
  accept(text: string, epoch: number, capturedAt: number) {
    const words = tokens(text)
    if (!words.length || !this.open(epoch, capturedAt))
      return false
    if (capturedAt - this.ended > 4000) return true
    // Even a command can be the exact line we just played. After the tail
    // guard, a distinct short control like "next" may share every word.
    if (words.join(' ') === this.phrase) return false
    if (words.length <= 4 && localCommand(text)) return true
    return words.filter(w => this.spoken.has(w)).length / words.length < 0.6
  }
}
