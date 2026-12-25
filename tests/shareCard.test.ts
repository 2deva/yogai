import { afterEach, expect, it, vi } from 'vitest'
import { recapStats, shareCard } from '../src/shareCard'
import { initial, tick } from '../src/engine/sessionMachine'
import { practicing } from './sessionFixture'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function setup() {
  vi.useFakeTimers()
  const ctx = {
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
  }
  const link = { click: vi.fn(), download: '' }
  const canvas = {
    getContext: () => ctx,
    toBlob: (done: BlobCallback, type: string) => done(new Blob([], { type })),
  }
  vi.stubGlobal('document', {
    createElement: (tag: string) => tag === 'canvas' ? canvas : link,
  })
  const share = vi.fn()
  const canShare = vi.fn(() => true)
  vi.stubGlobal('navigator', { share, canShare })
  return { share, canShare, link, ctx }
}

it('shares a preview PNG without claiming a measured alignment', async () => {
  const { share, link, ctx } = setup()
  const stats = recapStats({ ...initial([0, 1], true), completed: 2, elapsed: 40000 })
  await shareCard('Guided preview', stats, 'Preview')
  const text = ctx.fillText.mock.calls.map(([line]) => line)
  expect(text).toContain('40 s')
  expect(text).toContain('Preview complete.')
  expect(text.join(' ')).not.toMatch(/%|alignment/i)
  expect(share.mock.calls[0][0].files[0]).toMatchObject({
    type: 'image/png',
    name: 'yogai-practice.png',
  })
  expect(link.click).not.toHaveBeenCalled()
})

it('uses exact times and the recorded full-body observations for both recap and sharing', () => {
  const s = { ...initial([0]), elapsed: 175000, total: 92000, points: 180, samples: 2 }
  expect(recapStats(s)).toEqual([
    ['0', 'Poses completed'], ['2 min 55 s', 'Practice time'],
    ['1 min 32 s', 'Aligned hold'], ['90%', 'Full-body alignment'],
    ['0', 'Corrections fixed'],
  ])
  expect(recapStats({ ...s, samples: 0 })).toContainEqual(['—', 'Alignment'])
})

it('reports partial observations and stable recoveries on the exported PNG', async () => {
  const { ctx } = setup()
  const s = tick(tick(practicing([10]), 0, 50, true), 1000, 100, true)
  const stats = recapStats({ ...s, completed: 3, correctionsFixed: 2, elapsed: 80000 })
  await shareCard('Desk & Seated Calm', stats)
  const text = ctx.fillText.mock.calls.map(([line]) => line)
  expect(text).toEqual(expect.arrayContaining([
    '1 min 20 s', '75%', 'UPPER-BODY ALIGNMENT', '2', 'CORRECTIONS FIXED',
  ]))
  expect(text).not.toContain('FULL-BODY ALIGNMENT')
})

it('combines mixed framing observations without calling them full-body', () => {
  const s = tick(tick(practicing([0]), 0, 100), 500, 50, true)
  expect(recapStats(s)).toContainEqual(['75%', 'Observed alignment'])
  expect(recapStats(s).flat()).not.toContain('Full-body alignment')
})

it.each(['unsupported', 'failed', 'cancelled'])('handles %s file sharing', async (mode) => {
  const { share, canShare, link } = setup()
  canShare.mockReturnValue(mode !== 'unsupported')
  share.mockRejectedValue(new DOMException('', mode === 'cancelled' ? 'AbortError' : 'NotAllowedError'))
  await shareCard('Today', [])
  expect(share).toHaveBeenCalledTimes(mode === 'unsupported' ? 0 : 1)
  expect(link.click).toHaveBeenCalledTimes(mode === 'cancelled' ? 0 : 1)
  if (mode !== 'cancelled') expect(link.download).toBe('yogai-practice.png')
  vi.runAllTimers()
})
