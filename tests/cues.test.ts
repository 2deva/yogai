import { afterEach, it, expect, vi } from 'vitest'
import { readFileSync, statSync } from 'node:fs'
import manifest from '../public/audio/cues/manifest.json'
import { cueKeyFor, cueText, playCue } from '../src/voice/cues'
import { studio } from './guideFixture'
import { practicing } from './sessionFixture'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('keeps each language complete and references only bundled studio clips', () => {
  for (const entries of Object.values(manifest)) {
    expect(Object.keys(entries).sort()).toEqual(Object.keys(manifest['en-IN']).sort())
    for (const entry of Object.values(entries)) {
      expect(entry.text.trim()).not.toBe('')
      if ('url' in entry) {
        expect(entry.bytes).toBeGreaterThan(0)
        expect(statSync('public' + entry.url).size).toBe(entry.bytes)
      }
    }
  }
})

it.each(Object.keys(manifest) as (keyof typeof manifest)[])(
  'rejects a decodable 65%% bundled warning prefix before playback and uses a complete %s synthesis', async code => {
    const entry = manifest[code].limit_shoulders
    const mp3 = new Uint8Array(readFileSync('public' + entry.url))
    const prefix = mp3.slice(0, Math.floor(mp3.length * 0.65))
    const fetcher = vi.fn(async (url: string, _init: RequestInit) => url === entry.url
      ? new Response(prefix)
      : Response.json({ audios: [Buffer.from(mp3).toString('base64')] }))
    vi.stubGlobal('fetch', fetcher)
    const full = { duration: 2.3 } as AudioBuffer
    const context = { decodeAudioData: vi.fn(async () => full) } as unknown as AudioContext
    const play = vi.fn(async () => {})
    await playCue(context, code, 'limit_shoulders', play)
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual([entry.url, '/api/tts'])
    expect(JSON.parse(String(fetcher.mock.calls[1][1].body))).toMatchObject({
      mode: 'cue', text: entry.text, language_code: code, transport: 'rest',
      model: code === 'ml-IN' || code === 'od-IN' ? 'bulbul:v4-flash' : 'bulbul:v4-pro',
    })
    expect(context.decodeAudioData).toHaveBeenCalledExactlyOnceWith(mp3.buffer)
    expect(play).toHaveBeenCalledExactlyOnceWith(full, entry.text)
  },
)

it.each(Object.keys(manifest) as (keyof typeof manifest)[])(
  'uses a predecoded bundled %s shoulder instruction with 5.2 seconds left even if synthesis stalls', async code => {
    const s = practicing([11], false, ['shoulder-gentle'])
    s.last = s.practice.RIGHT = 13000
    const h = studio(s, code)
    const bundled = h.fetcher.getMockImplementation()!
    h.fetcher.mockImplementation((url, init) => url === '/api/tts'
      ? new Promise<Response>((_, reject) => init.signal?.addEventListener('abort', () => reject(init.signal?.reason)))
      : bundled(url, init))
    h.options.issue = 'Keep your arms at or below shoulder height'
    h.options.steady = false
    await h.step()
    const decode = vi.spyOn(h.context, 'decodeAudioData')
    h.options.steady = true
    h.store.setState({ practice: { RIGHT: 14800, LEFT: 0 }, last: 14800 })
    await h.step(1800)
    const { lower_arms, relax_arms } = manifest[code]
    expect(h.heard).toEqual(['url' in lower_arms ? lower_arms.url : relax_arms.url])
    expect(decode).not.toHaveBeenCalled()
    h.end()
    expect(h.player.automaticPending).toBe(false)
    h.guide.close()
  },
)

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
