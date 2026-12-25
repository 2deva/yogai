import { afterEach, expect, it, vi } from 'vitest'
import { Playback, type AudioToken } from '../src/voice/playback'
import { cachedSpeech } from '../src/voice/speechAudio'
import { playCue } from '../src/voice/cues'

const active: AudioToken = { sessionEpoch: 1, poseKey: 'tree', side: 'RIGHT', phase: 'active' }
const clip = { duration: 3 } as AudioBuffer

// Track actual start/stop calls separately from the conductor's own count.
function speaker() {
  const playing = new Set<object>()
  const timeline: number[] = []
  const sources: ReturnType<typeof createSource>[] = []
  function createSource() {
    const source = {
      connect: vi.fn(),
      disconnect: vi.fn(),
      start() {
        playing.add(source)
        timeline.push(playing.size)
      },
      stop() {
        playing.delete(source)
        timeline.push(playing.size)
      },
      end() {
        source.stop()
        source.onended?.()
      },
      onended: null as null | (() => void),
    }
    return source
  }
  const context = {
    state: 'running',
    createBufferSource() {
      const source = createSource()
      sources.push(source)
      return source
    },
    decodeAudioData: vi.fn(async () => clip),
  } as unknown as AudioContext
  const audio = new Playback()
  audio.sync(active)
  return { context, audio, sources, timeline }
}

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('stops an active correction synchronously and leaves 650 ms of silence before a higher-priority event', async () => {
  vi.useFakeTimers()
  const { context, audio, sources, timeline } = speaker()
  const correction = audio.automatic()!
  const onEnd = vi.fn()
  await audio.play(correction, context, clip, 'Reach higher', onEnd)
  expect(audio.activeAudioCount).toBe(1)
  const staleEnd = sources[0].onended!
  expect(audio.automatic(true)).toBeUndefined()
  expect(correction.signal.aborted).toBe(true)
  expect(audio.activeAudioCount).toBe(0)
  expect(sources[0].onended).toBeNull()
  expect(sources[0].disconnect).toHaveBeenCalledOnce()
  expect(onEnd).toHaveBeenCalledWith(false)
  vi.advanceTimersByTime(649)
  expect(audio.automatic(true, true)).toBeUndefined()
  vi.advanceTimersByTime(1)
  const event = audio.automatic(true)!
  await audio.play(event, context, clip, 'Switch sides', onEnd)
  staleEnd()
  expect(audio.activeAudioCount).toBe(1)
  expect(audio.owns(event)).toBe(true)
  expect(await audio.play(event, context, clip, 'Duplicate', onEnd)).toBe(false)
  sources[1].end()
  expect(onEnd).toHaveBeenLastCalledWith(true)
  expect(audio.activeAudioCount).toBe(0)
  expect(timeline).toEqual([1, 0, 1, 0])
  vi.advanceTimersByTime(649)
  expect(audio.automatic()).toBeUndefined()
  vi.advanceTimersByTime(1)
  expect(audio.automatic()).toBeDefined()
})

it.each([
  { sessionEpoch: 2 }, { poseKey: 'triangle' }, { side: 'LEFT' }, { phase: 'completing' },
])('revokes a pending request when the session clock changes by %o', async change => {
  const { audio, context, sources } = speaker()
  const ticket = audio.automatic()!
  expect(ticket.token).toEqual(active)
  audio.sync({ ...active })
  expect(ticket.signal.aborted).toBe(false)
  audio.sync({ ...active, ...change })
  expect(ticket.signal.aborted).toBe(true)
  audio.sync(active) // Returning to the same pose must not revive the old ticket.
  expect(await audio.play(ticket, context, clip, 'Late', vi.fn())).toBe(false)
  expect(sources).toHaveLength(0)
})

it('aborts TTS for the first pose and ignores a late success, even when the next pose requests the same line', async () => {
  const { audio, context, sources } = speaker()
  let late!: (response: Response) => void
  const first = new Promise<Response>(resolve => { late = resolve })
  const response = () => Response.json({ audios: [btoa('new')] })
  const fetcher = vi.fn<(_: string, options: RequestInit) => Promise<Response>>()
    .mockReturnValueOnce(first).mockResolvedValueOnce(response())
  vi.stubGlobal('fetch', fetcher)
  const a = audio.automatic()!
  const text = 'Breathe at your own pace.'
  const stale = cachedSpeech(context, 'en-IN', text, a.signal)
    .then(buffer => audio.play(a, context, buffer, text, vi.fn()))
  expect(fetcher.mock.calls[0][0]).toBe('/api/tts')
  const signal = fetcher.mock.calls[0][1].signal!
  expect(signal.aborted).toBe(false)
  audio.sync({ ...active, poseKey: 'triangle', phase: 'intro' })
  expect(signal.aborted).toBe(true)
  const b = audio.automatic(true)!
  const next = await cachedSpeech(context, 'en-IN', text, b.signal)
  expect(await audio.play(b, context, next, text, vi.fn())).toBe(true)
  late(response())
  await expect(stale).rejects.toMatchObject({ name: 'AbortError' })
  expect(context.decodeAudioData).toHaveBeenCalledOnce()
  expect(sources).toHaveLength(1)
  expect(audio.owns(b)).toBe(true)
  expect(await cachedSpeech(context, 'en-IN', text, b.signal)).toBe(next)
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('aborts the MP3 request on speech onset and never runs TTS fallback or plays a stale clip', async () => {
  const { audio, context } = speaker()
  let fail!: (error: Error) => void
  const fetcher = vi.fn((_url: string, _options: RequestInit) =>
    new Promise<Response>((_resolve, reject) => { fail = reject }),
  )
  vi.stubGlobal('fetch', fetcher)
  const play = vi.fn()
  const pending = playCue(context, 'en-IN', 'adjust_knee', play, audio.automatic()!.signal)
  expect(audio.automaticPending).toBe(true)
  expect(fetcher.mock.calls[0][0]).toMatch(/adjust_knee\.mp3$/)
  const user = audio.listen()!
  expect(audio.automaticPending).toBe(false)
  expect(fetcher.mock.calls[0][1].signal!.aborted).toBe(true)
  fail(new Error('network cancelled'))
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  expect(fetcher).toHaveBeenCalledOnce()
  expect(play).not.toHaveBeenCalled()
  expect(audio.owns(user)).toBe(true)
})

it('checks the live time budget again after slow AudioContext resume', async () => {
  const { audio, context, sources } = speaker()
  let resume!: () => void
  Object.assign(context, {
    state: 'suspended',
    resume: () => new Promise<void>(resolve => { resume = resolve }),
  })
  let remaining = 5
  const pending = audio.play(audio.automatic()!, context, clip, 'Breathe', vi.fn(), () => remaining >= 4)
  remaining = 3
  Object.assign(context, { state: 'running' })
  resume()
  expect(await pending).toBe(false)
  expect(sources).toHaveLength(0)
})

it('never queues speech on a context that remains blocked after resume', async () => {
  const { audio, context, sources } = speaker()
  Object.assign(context, { state: 'suspended', resume: vi.fn(async () => {}) })
  expect(await audio.play(audio.automatic(true)!, context, clip, 'Ready', vi.fn())).toBe(false)
  expect(context.resume).toHaveBeenCalledOnce()
  expect(sources).toHaveLength(0)
})

it('waits for a reply and the breath gap even at boundaries, then clears the long quiet hold on a new session', async () => {
  vi.useFakeTimers()
  const { audio, context, sources } = speaker()
  await audio.play(audio.listen()!, context, clip, 'Your answer', vi.fn())
  expect(audio.automatic(true, true)).toBeUndefined()
  sources[0].end()
  vi.advanceTimersByTime(649)
  expect(audio.automatic(true, true)).toBeUndefined()
  vi.advanceTimersByTime(1)
  expect(audio.automatic()).toBeUndefined()
  expect(audio.automatic(true, true)).toBeDefined()
  audio.sync({ ...active, sessionEpoch: 3 })
  expect(audio.automatic()).toBeDefined()
})
