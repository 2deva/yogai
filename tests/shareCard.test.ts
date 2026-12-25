import { afterEach, expect, it, vi } from 'vitest'
import { recapStats, shareCard } from '../src/shareCard'
import { initial } from '../src/engine/sessionMachine'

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

it('uses rounded minutes and full-body observations for both recap and sharing', () => {
  const s = { ...initial([0]), elapsed: 175000, total: 92000, points: 180, samples: 2 }
  expect(recapStats(s)).toEqual([
    ['0', 'Poses completed'], ['3 min', 'Practice time'],
    ['2 min', 'Aligned hold'], ['90%', 'Full-body alignment'],
  ])
  expect(recapStats({ ...s, samples: 0 }).at(-1)?.[0]).toBe('—')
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
