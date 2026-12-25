import { it, expect } from 'vitest'
import {
  initial,
  tick,
  flip,
  advance,
  HOLD,
  gestureDetector,
} from '../src/engine/sessionMachine'
import { EchoDefense } from '../src/voice/echoDefense'
it('pauses on a wobble and requires re-entry after 800 ms', () => {
  let s = tick(initial([0]), 0, 100)
  s = tick(s, 600, 100)
  s = tick(s, 800, 100)
  expect(s.total).toBe(200)
  s = tick(s, 900, 60)
  s = tick(s, 1100, 100)
  expect(s.locked).toBe(true)
  expect(s.total).toBe(200)
  s = tick(s, 1200, 100)
  expect(s.total).toBe(300)
  s = tick(s, 2100, 60)
  expect(s.locked).toBe(false)
  expect(tick(s, 2200, 100).total).toBe(300)
  expect(tick({ ...s, paused: true }, 2300, 100)).toEqual({
    ...s,
    paused: true,
  })
})
it('never credits unobservable frames', () => {
  const s = tick(initial([0]), 0, 100)
  expect(tick(tick(s, 200, null), 300, 100).total).toBe(0)
})
it('requires both sides, advances the flow and finishes', () => {
  let s = initial([3, 0], true)
  for (let n = 0; n <= HOLD; n += 500) s = tick(s, n, 100)
  expect(s.side).toBe('LEFT')
  expect(s.completed).toBe(0)
  for (let n = 0; n <= HOLD; n += 500) s = tick(s, HOLD + 100 + n, 100)
  expect(s.index).toBe(1)
  expect(s.completed).toBe(1)
  for (let n = 0; n <= HOLD; n += 500) s = tick(s, HOLD * 2 + 200 + n, 100)
  expect(s.completed).toBe(2)
  // Aligned credit is capped by each asana target: Warrior II 25 s x 2 sides + Mountain 20 s.
  expect(s.total).toBe(2 * 25000 + 20000)
})
it('manual side changes preserve holds and skips do not count', () => {
  const s = tick(tick(initial([6], true), 0, 100), 500, 100)
  expect(flip(flip(s)).held.RIGHT).toBe(500)
  expect(advance(s).completed).toBe(0)
})
it('fires once after 700 ms and resets on release', () => {
  const detect = gestureDetector(),
    p = Array.from({ length: 33 }, () => ({ x: 0, y: 0 }))
  p[23].y = 1
  expect(detect(p, 0)).toBe(false)
  expect(detect(p, 699)).toBe(false)
  expect(detect(p, 700)).toBe(true)
  expect(detect(p, 800)).toBe(false)
  detect([], 900)
  expect(detect(p, 1000)).toBe(false)
  expect(detect(p, 1700)).toBe(true)
})
it('blocks stale captures during playback and the tail guard', () => {
  const g = new EchoDefense(),
    epoch = g.start('बाएँ मुड़ें')
  expect(g.open(epoch, 0)).toBe(false)
  g.finish(epoch, 100)
  expect(g.open(epoch, 549)).toBe(false)
  expect(g.open(epoch, 550)).toBe(true)
  expect(g.open(0, 900)).toBe(false)
  g.interrupt(1000)
  expect(g.open(epoch, 1500)).toBe(false)
})
it('filters 60% overlap then limits turns', () => {
  const g = new EchoDefense(),
    e = g.start('Lift your arms')
  g.finish(e, 0)
  expect(g.accept('Lift your arms up now!', e, 1000)).toBe(false)
  expect(g.accept('Can I rest?', e, 1200)).toBe(true)
  expect(g.accept('pause', e, 4199)).toBe(false)
  expect(g.accept('lift your arms', e, 4200)).toBe(true)
})
