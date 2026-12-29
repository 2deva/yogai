/** Whole-minute estimates for the flow picker. */
export function roundedMinutes(totalSeconds: number) {
  return Math.max(1, Math.round(totalSeconds / 60))
}

export function formatMinutes(totalSeconds: number) {
  return roundedMinutes(totalSeconds) + ' min'
}

// Recaps show completed seconds, even when the hold spans several minutes.
export function formatElapsed(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  const minutes = Math.floor(seconds / 60)
  if (!minutes) return seconds + ' s'
  return minutes + ' min' + (seconds % 60 ? ' ' + seconds % 60 + ' s' : '')
}
