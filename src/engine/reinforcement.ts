import { DRIFT_MS } from './coaching'

export type RuleFeedback = { ids: number[]; ok: boolean | null }
const RECOVERY_MS = 500

// Follow the same visible check through a correction. In particular, a knee
// can change cue direction without ever turning green. Loss of visibility,
// the end of a hold and clock locks all discard a pending affirmation.
export class Reinforcement {
  private amber = new Map<string, number>()
  private resolved?: { key: string; at: number; counted: boolean }
  private lastSpoken = -Infinity

  reset() {
    this.amber.clear()
    this.resolved = undefined
  }

  observe(rules: readonly RuleFeedback[] | undefined, now: number) {
    if (!rules?.length) return this.reset()
    const checks = new Map(rules.map((r, index) => [index + ':' + r.ids.join(','), r.ok]))
    for (const [key, since] of this.amber) {
      if (checks.get(key) === false) continue
      if (checks.get(key) === true && now - since >= DRIFT_MS)
        this.resolved = { key, at: now, counted: false }
      this.amber.delete(key)
    }
    for (const [key, ok] of checks)
      if (ok === false && !this.amber.has(key)) this.amber.set(key, now)
    if (this.amber.size || (this.resolved && checks.get(this.resolved.key) !== true))
      this.resolved = undefined
  }

  // A single movement can fix several checks. Count its stable recovery
  // once, independently of speech availability and affirmation cooldowns.
  takeRecovery(now: number) {
    if (!this.resolved || this.resolved.counted || now - this.resolved.at < RECOVERY_MS) return false
    this.resolved.counted = true
    return true
  }

  ready(now: number, sinceLastCue: number) {
    if (!this.resolved) return false
    const age = now - this.resolved.at
    return age >= RECOVERY_MS && age <= 7000 && sinceLastCue >= 4000 && now - this.lastSpoken >= 14000
  }

  spoken(now: number) {
    this.lastSpoken = now
    this.resolved = undefined
  }
}
