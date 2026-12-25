// This is a quiet transient on the already-unlocked practice context. It
// doesn't request a speech ticket, wake a suspended device, or gate the clock.
export function ringBowl(context?: AudioContext) {
  if (context?.state !== 'running' || !context.createOscillator) return
  try {
    const now = context.currentTime
    for (const [hz, peak, decay] of [[396, 0.034, 1.1], [528, 0.017, 1], [798, 0.007, 0.77], [1195, 0.003, 0.52]]) {
      const wave = context.createOscillator()
      const level = context.createGain()
      wave.frequency.value = hz
      level.gain.setValueAtTime(0, now)
      level.gain.linearRampToValueAtTime(peak, now + 0.025)
      level.gain.exponentialRampToValueAtTime(0.00001, now + decay)
      wave.connect(level)
      level.connect(context.destination)
      wave.onended = () => {
        wave.disconnect()
        level.disconnect()
      }
      wave.start(now)
      wave.stop(now + decay)
    }
  } catch {
    // Closing or interrupted audio devices must never block a release.
  }
}
