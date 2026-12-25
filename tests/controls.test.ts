import { expect, it } from 'vitest'
import { formatElapsed, formatMinutes } from '../src/duration'
import { spaceAction } from '../src/voice/shortcut'

it.each([[0, 1], [15, 1], [90, 2], [175, 3], [325, 5]])(
  'shows %i seconds as %i whole minutes', (seconds, minutes) => {
    expect(formatMinutes(seconds)).toBe(minutes + ' min')
  },
)
it('keeps elapsed time exact to the last completed second for sharing', () => {
  expect(formatElapsed(0)).toBe('0 s')
  expect(formatElapsed(18500)).toBe('18 s')
  expect(formatElapsed(60000)).toBe('1 min')
  expect(formatElapsed(80000)).toBe('1 min 20 s')
  expect(formatElapsed(175000)).toBe('2 min 55 s')
})

const space = {
  code: 'Space', defaultPrevented: false, isComposing: false,
  repeat: false, metaKey: false, altKey: false, shiftKey: false, ctrlKey: false,
}
it('claims Space once on the page or mic, leaving other controls alone', () => {
  for (const focus of ['page', 'mic'] as const) {
    expect(spaceAction(space, focus)).toBe('toggle')
    expect(spaceAction({ ...space, repeat: true }, focus)).toBe('prevent')
  }
  expect(spaceAction(space, 'control')).toBe('native')
  expect(spaceAction(space, 'link')).toBe('prevent')
  expect(spaceAction({ ...space, code: 'Enter' }, 'page')).toBe('native')
})
it.each(['ctrlKey', 'altKey', 'shiftKey', 'metaKey', 'defaultPrevented', 'isComposing'])(
  'ignores Space with %s', (flag) => {
    expect(spaceAction({ ...space, [flag]: true }, 'page')).toBe('native')
    expect(spaceAction({ ...space, [flag]: true }, 'mic')).not.toBe('toggle')
  },
)
