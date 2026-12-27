export const DRIFT_MS = 1500
export type Drift = { key: string | null; since: number; steady: string | null }
export const freshDrift = (): Drift => ({ key: null, since: 0, steady: null })
// Track how long the same correction has been showing. A changed or cleared
// correction restarts the 1.5 s debounce.
export function trackDrift(d: Drift, cue: string | null, now: number): Drift {
  if (!cue) return freshDrift()
  if (cue !== d.key) return { key: cue, since: now, steady: null }
  return now - d.since >= DRIFT_MS ? { ...d, steady: cue } : d
}

export type RuleFeedback = { ids: number[]; ok: boolean | null; cue?: string }
export const RECOVERY_MS = 500
// The camera normally samples at 12–18 fps. Allow occasional dropped frames,
// while requiring observations throughout both the issue and its recovery.
export const MAX_FRAME_GAP_MS = 300

// Follow the same visible check through a correction. In particular, a knee
// can change cue direction without ever turning green. Loss of visibility,
// the end of a hold and clock locks all discard a pending affirmation.
export class Reinforcement {
  private amber = new Map<string, { since: number; cue?: string }>()
  private resolved?: { key: string; at: number; counted: boolean; cue?: string }
  private lastSpoken = -Infinity
  private lastFrame = -Infinity

  reset() {
    this.lastFrame = -Infinity
    this.amber.clear()
    this.resolved = undefined
  }

  observe(rules: readonly RuleFeedback[] | undefined, now: number) {
    if (!rules?.length) return this.reset()
    if (now < this.lastFrame || now - this.lastFrame > MAX_FRAME_GAP_MS) this.reset()
    this.lastFrame = now
    const checks = new Map(rules.map((r, index) => [index + ':' + r.ids.join(','), r]))
    for (const [key, { since, cue }] of this.amber) {
      if (checks.get(key)?.ok === false) continue
      if (checks.get(key)?.ok === true && now - since >= DRIFT_MS)
        this.resolved = { key, at: now, counted: false, cue }
      this.amber.delete(key)
    }
    for (const [key, { ok, cue }] of checks)
      if (ok === false) this.amber.set(key, { since: this.amber.get(key)?.since ?? now, cue })
    const pending = this.resolved
    if (!pending) return
    if (this.amber.size || checks.get(pending.key)?.ok !== true)
      this.resolved = undefined
  }

  private stable(now: number) {
    const fix = this.resolved
    return fix && this.lastFrame - fix.at >= RECOVERY_MS && now - this.lastFrame <= MAX_FRAME_GAP_MS
  }

  // Audio may warm during confirmation. Only ready() can authorize praise.
  get recoveringCue() {
    return this.resolved?.cue
  }

  // A single movement can fix several checks. Count its stable recovery
  // once, independently of speech availability and affirmation cooldowns.
  takeRecovery(now: number) {
    if (!this.resolved || this.resolved.counted || !this.stable(now)) return false
    this.resolved.counted = true
    return { cue: this.resolved.cue }
  }

  ready(now: number, sinceLastCue: number) {
    if (!this.resolved || !this.stable(now)) return false
    return now - this.resolved.at <= 7000 && sinceLastCue >= 4000 && now - this.lastSpoken >= 14000
  }

  spoken(now: number) {
    this.lastSpoken = now
    this.resolved = undefined
  }
}
