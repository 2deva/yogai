import { afterEach, expect, it, vi } from 'vitest'
import { shareCard } from '../src/shareCard'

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

it('shares a PNG including the demo disclosure and displayed results', async () => {
  const { share, link, ctx } = setup()
  await shareCard('Simulated results', [['94%', 'Alignment']])
  expect(ctx.fillText).toHaveBeenCalledWith('Simulated results', 600, 200)
  expect(ctx.fillText.mock.calls.flat()).toContain('94%')
  expect(share.mock.calls[0][0].files[0]).toMatchObject({
    type: 'image/png',
    name: 'yogai-practice.png',
  })
  expect(link.click).not.toHaveBeenCalled()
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
