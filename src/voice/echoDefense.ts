export const audioConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  channelCount: 1,
}
const tokens = (t: string) =>
  t
    .normalize()
    .toLowerCase()
    .match(/[\p{L}\p{M}\p{N}]+/gu) ?? []
export class EchoDefense {
  playbackEpoch = 0
  private playing = false
  private ended = -Infinity
  private turn = -Infinity
  private spoken = new Set<string>()
  start(text: string) {
    this.spoken = new Set(tokens(text))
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
      epoch === this.playbackEpoch && !this.playing && now - this.ended >= 450
    )
  }
  accept(text: string, epoch: number, now: number) {
    const words = tokens(text)
    if (!words.length || !this.open(epoch, now) || now - this.turn < 3000)
      return false
    if (
      now - this.ended <= 4000 &&
      words.filter((w) => this.spoken.has(w)).length / words.length >= 0.6
    )
      return false
    this.turn = now
    return true
  }
}
