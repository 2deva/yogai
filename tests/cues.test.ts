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

it('synthesizes text-only cues once without a request for a missing clip', async () => {
  const fetcher = vi.fn(async (_url: string) => Response.json({ audios: ['AQID'] }))
  vi.stubGlobal('fetch', fetcher)
  const context = { decodeAudioData: vi.fn(async () => ({})) } as unknown as AudioContext
  const play = vi.fn(async () => {})
  await playCue(context, 'en-IN', 'chair_hinge', play)
  await playCue(context, 'en-IN', 'chair_hinge', play)
  expect(fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/tts'])
  expect(context.decodeAudioData).toHaveBeenCalledOnce()
  expect(play).toHaveBeenCalledTimes(2)
  expect(play).toHaveBeenCalledWith({}, 'Lean forward slightly from your hips.')
})

it.each([
  ['en-IN', 'Straighten your front knee slightly.', 'Bend your front knee a little more.'],
  ['hi-IN', 'आगे वाला घुटना थोड़ा सीधा कीजिए।', 'आगे वाले घुटने को थोड़ा और मोड़िए।'],
  ['te-IN', 'ముందు మోకాలిని కాస్త నిటారుగా చేయండి.', 'ముందు మోకాలిని కొంచెం ఎక్కువగా వంచండి.'],
])('synthesizes and caches the %s over-bend instruction if the clip is unavailable', async (code, ease, bend) => {
  expect(cueText('ease_front_knee', code)).toBe(ease)
  expect(cueText('adjust_knee', code)).toBe(bend)
  const fetcher = vi.fn(async (url: string, _options: RequestInit) =>
    url === '/api/tts' ? Response.json({ audios: ['AQID'] }) : new Response(null, { status: 404 }),
  )
  vi.stubGlobal('fetch', fetcher)
  const decoded = {} as AudioBuffer
  const context = { decodeAudioData: vi.fn(async () => decoded) } as unknown as AudioContext
  const play = vi.fn(async () => {})
  await playCue(context, code, 'ease_front_knee', play)
  await playCue(context, code, 'ease_front_knee', play)
  const entry = manifest[code as keyof typeof manifest].ease_front_knee
  const clips = fetcher.mock.calls.filter(([url]) => url !== '/api/tts')
  if ('url' in entry) {
    expect(clips.length).toBeGreaterThan(0)
    for (const [url] of clips) expect(url).toBe(entry.url)
  } else expect(clips).toHaveLength(0)
  const synthesis = fetcher.mock.calls.filter(([url]) => url === '/api/tts')
  expect(synthesis).toHaveLength(1)
  expect(JSON.parse(String(synthesis[0][1].body))).toMatchObject({
    text: ease, language_code: code, model: 'bulbul:v4-pro',
  })
  expect(context.decodeAudioData).toHaveBeenCalledTimes(1)
  expect(play).toHaveBeenCalledTimes(2)
  expect(play).toHaveBeenCalledWith(decoded, ease)
})
