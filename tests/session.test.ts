import { it, expect } from 'vitest'
import { practicing, finishHold } from './sessionFixture'
import {
  initial,
  tick,
  tickPreview,
  switchedAutomatically,
  flip,
  advance,
  gestureDetector,
} from '../src/engine/sessionMachine'
import { EchoDefense } from '../src/voice/echoDefense'
it('pauses on a wobble and requires re-entry after 800 ms', () => {
  let s = tick(practicing([0]), 0, 100)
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
  const s = tick(practicing([0]), 0, 100)
  expect(tick(tick(s, 200, null), 300, 100).total).toBe(0)
})
it('requires both sides, advances the flow and finishes', () => {
  let s = practicing([3, 0])
  for (let n = 0; n <= 25000; n += 100) s = tick(s, n, 100)
  expect(s).toMatchObject({ side: 'RIGHT', lifecycle: { phase: 'completing' } })
  s = finishHold(s, 25000)
  expect(s.side).toBe('LEFT')
  expect(s.completed).toBe(0)
  for (let n = 29000; n <= 54000; n += 100) s = tick(s, n, 100)
  s = finishHold(s, 54000)
  expect(s.index).toBe(1)
  expect(s.completed).toBe(1)
  for (let n = 58000; n <= 78000; n += 100) s = tick(s, n, 100)
  s = finishHold(s, 78000)
  expect(s.completed).toBe(2)
  expect(s.elapsed).toBe(2 * 25000 + 20000)
  // Each of the three holds has a 600 ms stable entry.
  expect(s.total).toBe(s.elapsed - 3 * 600)
})
it('manual side changes preserve holds and skips do not count', () => {
  const s = tick(tick(tick(practicing([6]), 0, 100), 600, 100), 1100, 100)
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
it('filters 60% overlap while accepting quick follow-ups whenever the mic is open', () => {
  const g = new EchoDefense(),
    e = g.start('Lift your arms')
  g.finish(e, 0)
  expect(g.accept('Lift your arms up now!', e, 1000)).toBe(false)
  expect(g.accept('Can I rest?', e, 1200)).toBe(true)
  expect(g.open(e, 1300)).toBe(true)
  expect(g.accept('pause', e, 1300)).toBe(true)
  expect(g.accept('resume', e, 1500)).toBe(true)
  expect(g.accept('Lift your arms', e, 2000)).toBe(false)
  expect(g.accept('lift your arms', e, 4200)).toBe(true)
})

it('pauses the practice clock in an empty room and resets its time baseline', () => {
  let s = practicing([0, 1])
  for (let t = 0; t <= 19000; t += 500) s = tick(s, t, 100)
  for (let t = 19500; t <= 45000; t += 500) s = tick(s, t, null)
  expect(s.practice.RIGHT).toBe(19000)
  expect(s.completed).toBe(0)
  expect(s.index).toBe(0)
  expect(s.locked).toBe(false)
  s = tick(s, 45500, 75)
  expect(s.practice.RIGHT).toBe(19000)
  expect(finishHold(tick(s, 46500, 75), 46500).completed).toBe(1)
})
it('keeps upper-body practice out of full alignment and held-time statistics', () => {
  let s = practicing([0])
  for (let t = 0; t <= 2000; t += 500) s = tick(s, t, 100, true)
  expect(s).toMatchObject({ samples: 0, points: 0, total: 0, elapsed: 2000, locked: false })
  expect(s.upper).toMatchObject({ samples: 5, points: 500, total: 1000 })
  expect(s.held.RIGHT).toBe(0)
  s = tick(tick(s, 2500, null), 3000, 100, true)
  expect(s.upper).toMatchObject({ samples: 6, total: 1000, locked: false })
  s = tick(s, 3100, 100)
  expect(s).toMatchObject({ samples: 1, points: 100, total: 0, locked: false })
  expect(s.upper).toMatchObject({ samples: 6, total: 1000, locked: false })
})
it('reports seated checks as upper body even if the legs fit in frame', () => {
  const s = tick(practicing([10]), 0, 100)
  expect(s).toMatchObject({ samples: 0, upper: { samples: 1, points: 100 } })
})
it('distinguishes a lifecycle side switch after the final tick from a manual flip', () => {
  const s = { ...practicing([3]), last: 0, practice: { RIGHT: 24900, LEFT: 0 } }
  expect(switchedAutomatically(s, flip(s))).toBe(false)
  const atZero = tick(s, 100, 75)
  expect(switchedAutomatically(s, atZero)).toBe(false)
  expect(switchedAutomatically(s, finishHold(atZero, 100))).toBe(true)
})
it('previews the real countdown without sampling or crediting alignment', () => {
  let s = practicing([0], true)
  expect(tick(s, 0, 100)).toBe(s)
  for (let t = 0; t <= 20000; t += 500) s = tickPreview(s, t)
  expect(finishHold(s, 20000)).toMatchObject({ completed: 1, elapsed: 20000, samples: 0, points: 0, total: 0 })
  const live = practicing([0])
  expect(tickPreview(live, 100)).toBe(live)
})
it('does not advance when camera frames stall near the target', () => {
  const before = { ...practicing([0]), last: 10, practice: { LEFT: 0, RIGHT: 19900 } }
  expect(tick(before, 10010, 100)).toMatchObject({ index: 0, practice: before.practice })
})
it('replaces Raised Arms only for shoulder comfort and records the actual swap', () => {
  const ids = [0, 1, 5]
  const adapted = initial(ids, false, ['shoulder-gentle'])
  expect(adapted.ids).toEqual([0, 2, 5])
  expect(adapted.adaptationReason).toMatch(/Raised Arms.*Five-Pointed Star.*shoulder height/)
  expect(advance(adapted).adaptationReason).toBe(adapted.adaptationReason)
  expect(initial([0], false, ['shoulder-gentle']).adaptationReason).toBe('')
  expect(initial(ids, false, ['knee-gentle']).ids).toEqual([0, 1, 5])
})

it.each([
  ['Next is Five-Pointed Star.', 'next'],
  ['अब अगला आसन है।', 'अगला'],
  ['পরের আসন শুরু করুন।', 'পরের আসন'],
  ['આગલું આસન શરૂ કરો.', 'આગલું આસન'],
  ['ಮುಂದಿನ ಆಸನ ಪ್ರಾರಂಭಿಸಿ.', 'ಮುಂದಿನ ಆಸನ'],
  ['അടുത്ത ആസനം തുടങ്ങൂ.', 'അടുത്ത ആസനം'],
  ['पुढचे आसन सुरू करा.', 'पुढचे आसन'],
  ['ପରବର୍ତ୍ତୀ ଆସନ ଆରମ୍ଭ କରନ୍ତୁ।', 'ପରବର୍ତ୍ତୀ ଆସନ'],
  ['ਅਗਲਾ ਆਸਣ ਸ਼ੁਰੂ ਕਰੋ।', 'ਅਗਲਾ ਆਸਣ'],
  ['அடுத்த ஆசனம் தொடங்குங்கள்.', 'அடுத்த ஆசனம்'],
  ['తర్వాతి ఆసనం మొదలుపెట్టండి.', 'తర్వాతి ఆసనం'],
])('permits a short follow-up to “%s” after playback and the echo tail', (line, command) => {
  const echo = new EchoDefense()
  const epoch = echo.start(line)
  expect(echo.accept(command, epoch, 900)).toBe(false)
  echo.finish(epoch, 1000)
  expect(echo.accept(command, epoch, 1449)).toBe(false)
  expect(echo.accept(command, epoch, 1450)).toBe(true)
  expect(echo.accept(command, epoch, 2500)).toBe(true)
  expect(echo.accept(line, epoch, 2500)).toBe(false)
  expect(echo.accept(command + '?', epoch, 2500)).toBe(false)
  const second = echo.start(command)
  echo.finish(second, 3000)
  expect(echo.accept(command, epoch, 4500)).toBe(false)
  expect(echo.accept(command + '!', second, 4500)).toBe(false)
})
