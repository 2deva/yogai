/** Whole-minute estimates for flows and longer session totals. */
export function formatMinutes(totalSeconds: number) {
  return Math.max(1, Math.round(totalSeconds / 60)) + ' min'
}

// Keep short measured holds (including no hold) honest on recap and share.
export function formatElapsed(ms: number) {
  return ms < 60000 ? Math.floor(ms / 1000) + ' s' : formatMinutes(ms / 1000)
}
