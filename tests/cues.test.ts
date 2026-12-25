import { afterEach, it, expect, vi } from 'vitest'
import { statSync } from 'node:fs'
import manifest from '../public/audio/cues/manifest.json'
import { cueKeyFor, cueText, playCue } from '../src/voice/cues'

afterEach(() => vi.unstubAllGlobals())

it('keeps each language complete and references only bundled studio clips', () => {
  for (const entries of Object.values(manifest)) {
    expect(Object.keys(entries).sort()).toEqual(Object.keys(manifest['en-IN']).sort())
    for (const entry of Object.values(entries)) {
      expect(entry.text.trim()).not.toBe('')
      if ('url' in entry)
        expect(statSync('public' + entry.url).size).toBeGreaterThan(0)
    }
  }
})

it('maps tracking and alignment before choosing a correction', () => {
  expect(cueKeyFor('Reach higher', null)).toBe('step_into_view')
  expect(cueKeyFor(null, 100)).toBe('aligned')
  expect(cueKeyFor('Bend your front knee a little more', 70)).toBe('adjust_knee')
  expect(cueKeyFor('Straighten your front knee slightly', 70)).toBe('ease_front_knee')
  expect(cueKeyFor('Lean toward your left', 50)).toBe('lean_left')
  expect(cueKeyFor('Reach one hand down and the other up', 50)).toBe('triangle_arms')
})

it.each([
  ['en-IN', 'Straighten your front knee slightly.', 'Bend your front knee a little more.'],
  ['hi-IN', 'आगे वाला घुटना थोड़ा सीधा कीजिए।', 'आगे वाले घुटने को थोड़ा और मोड़िए।'],
  ['te-IN', 'ముందు మోకాలిని కాస్త నిటారుగా చేయండి.', 'ముందు మోకాలిని కొంచెం ఎక్కువగా వంచండి.'],
])('synthesizes and caches the %s over-bend instruction without requesting a missing clip', async (code, ease, bend) => {
  expect(cueText('ease_front_knee', code)).toBe(ease)
  expect(cueText('adjust_knee', code)).toBe(bend)
  const fetcher = vi.fn(async (_url: string, _options: RequestInit) =>
    Response.json({ audios: ['AQID'] }),
  )
  vi.stubGlobal('fetch', fetcher)
  const decoded = {} as AudioBuffer
  const context = { decodeAudioData: vi.fn(async () => decoded) } as unknown as AudioContext
  const play = vi.fn(async () => {})
  await playCue(context, code, 'ease_front_knee', play)
  await playCue(context, code, 'ease_front_knee', play)
  expect(fetcher).toHaveBeenCalledTimes(1)
  expect(fetcher.mock.calls[0][0]).toBe('/api/tts')
  expect(JSON.parse(String(fetcher.mock.calls[0][1].body))).toMatchObject({
    text: ease, language_code: code, model: 'bulbul:v4-pro',
  })
  expect(context.decodeAudioData).toHaveBeenCalledTimes(1)
  expect(play).toHaveBeenCalledTimes(2)
  expect(play).toHaveBeenCalledWith(decoded, ease)
})
