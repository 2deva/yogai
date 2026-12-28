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
    direction: 'inherit',
    font: '',
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    roundRect: vi.fn(),
    stroke: vi.fn(),
    fillText: vi.fn(),
    measureText: (text: string) => ({ width: text.length * 20 }),
  }
  const link = { click: vi.fn(), download: '' }
  const canvas = {
    height: 0,
    getContext: () => ctx,
    toBlob: (done: BlobCallback, type: string) => done(new Blob([], { type })),
  }
  vi.stubGlobal('document', {
    createElement: (tag: string) => tag === 'canvas' ? canvas : link,
  })
  const share = vi.fn()
  const canShare = vi.fn(() => true)
  vi.stubGlobal('navigator', { share, canShare })
  return { share, canShare, link, ctx, canvas }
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

it('saves the translated headline, labels, recommendation and coaching takeaway on the same card', async () => {
  const { ctx, share } = setup()
  await shareCard('آرام · ۲۸ دسمبر', [['1 min 20 s', 'مشق کا وقت'], ['90%', 'توازن']], {
    headline: 'مشق مکمل ہو گئی۔',
    highlight: 'اپنے کندھے آرام سے رکھیں۔',
    nextLabel: 'اگلی مشق', nextName: 'بیٹھ کر آرام',
  })
  const text = ctx.fillText.mock.calls.map(([line]) => line)
  expect(text).toEqual([
    'Y O G A I', 'آرام · ۲۸ دسمبر', 'مشق مکمل ہو گئی۔', '1 min 20 s', 'مشق کا وقت', '90%', 'توازن',
    'اپنے کندھے آرام سے رکھیں۔', 'اگلی مشق · بیٹھ کر آرام',
  ])
  expect(ctx).toMatchObject({ direction: 'rtl' })
  expect(share).toHaveBeenCalledOnce()
})

it('measures and draws RTL columns from the right while keeping durations and percentages LTR', async () => {
  const { ctx } = setup()
  const measured = new Map<string, string>()
  const drawn = new Map<string, { x: number, dir: string }>()
  ctx.measureText = text => {
    measured.set(text, ctx.direction)
    return { width: text.length * 20 }
  }
  ctx.fillText.mockImplementation((text, x) => drawn.set(text, { x, dir: ctx.direction }))
  await shareCard('مشق', [['2 min', 'وقت'], ['100%', 'توازن']], {
    headline: 'Practice complete.', highlight: undefined, nextLabel: 'اگلی مشق', nextName: 'آرام',
  }, 'rtl')
  for (const text of ['وقت', 'توازن', '2 min', '100%']) {
    const expected = ['2 min', '100%'].includes(text) ? 'ltr' : 'rtl'
    expect(measured.get(text)).toBe(expected)
    expect(drawn.get(text)?.dir).toBe(expected)
  }
  expect(drawn.get('وقت')?.x).toBeGreaterThan(drawn.get('توازن')!.x)
  expect(drawn.get('وقت')?.x).toBe(drawn.get('2 min')?.x)
})

it('wraps long Indic text without squeezing it or letting tall labels overlap the next row', async () => {
  const { ctx, canvas } = setup()
  const subtitle = 'മേശയ്ക്കരികിൽ ഇരുന്നുള്ള വ്യായാമം · ക്യാമറ പ്രവർത്തിക്കുന്നില്ല · ഡിസംബർ 28'
  const headline = 'ഇന്നത്തെ നിങ്ങളുടെ യോഗ പരിശീലനം വിജയകരമായി പൂർത്തിയാക്കി'
  const label = 'മുകളിലെ ശരീരഭാഗത്തിന്റെ വിന്യാസം'
  const word = 'किं'.repeat(13)
  const nextName = 'కూర్చుని చేసే వ్యాయామం '.repeat(3).trim()
  await shareCard(subtitle, [['5', label], ['2 min', word], ['1 min', 'ഹോൾഡ്'], ['100%', 'നില'], ['2', 'മാറ്റങ്ങൾ']],
    { headline, highlight: undefined, nextLabel: 'తరువాత', nextName })
  const calls = ctx.fillText.mock.calls
  const between = (start: string, end: string) =>
    calls.slice(calls.findIndex(([text]) => text === start) + 1, calls.findIndex(([text]) => text === end))
  const header = between('Y O G A I', '5')
  expect(header.length).toBeGreaterThanOrEqual(4)
  expect(header.map(([text]) => text).join(' ')).toBe(subtitle + ' ' + headline)
  expect(between('5', '2 min').map(([text]) => text).join(' ')).toBe(label)
  const parts = between('2 min', '1 min')
  expect(parts.map(([text]) => text).join('')).toBe(word)
  expect(parts.every(([text]) => /^(?:किं)+$/u.test(text))).toBe(true)
  const secondRow = calls.find(([text]) => text === '100%')!
  expect(secondRow[2]).toBeGreaterThan(Math.max(...between('5', '100%').map(([, , y]) => y)))
  for (const [line] of between('5', '100%')) expect(ctx.measureText(line).width).toBeLessThanOrEqual(336)
  for (const call of calls) {
    const [text, , y] = call
    expect(call).toHaveLength(3)
    expect(ctx.measureText(text).width).toBeLessThanOrEqual(1060)
    expect(y).toBeLessThan(canvas.height - 60)
  }
  expect(canvas.height).toBeGreaterThan(900)
})

it('leaves space for tall glyphs in a wrapped Tamil headline', async () => {
  const { ctx } = setup()
  ctx.measureText = text => /\p{Script=Tamil}/u.test(text)
    ? { width: text.includes(' ') ? 1200 : 600, actualBoundingBoxAscent: 105, actualBoundingBoxDescent: 40 }
    : { width: text.length * 20 }
  await shareCard('Today', [], {
    headline: 'பயிற்சி முடிந்தது', highlight: undefined, nextLabel: 'Next', nextName: 'Desk',
  })
  const first = ctx.fillText.mock.calls.find(([line]) => line === 'பயிற்சி')!
  const second = ctx.fillText.mock.calls.find(([line]) => line === 'முடிந்தது')!
  expect(second[2] - 105).toBeGreaterThan(first[2] + 40)
})
