import { lineEnded, pulse, TRANSITION_MS } from '../src/engine/conductor'
import { initial, type SessionState } from '../src/engine/sessionMachine'

// Scoring tests start just after the intro. Their timestamps are hold time.
export function practicing(...args: Parameters<typeof initial>) {
  const s = initial(...args)
  s.lifecycle.phase = 'active'
  return s
}

// Simulate the end of a one-second release, the quiet transition and a
// one-second intro (or the final sign-off). No camera time is credited here.
export function finishHold(s: SessionState, zeroAt: number) {
  const released = lineEnded(s, zeroAt + 1500)
  const next = pulse(released, zeroAt + 1500 + TRANSITION_MS)
  return lineEnded(next, zeroAt + 2500 + TRANSITION_MS)
}
