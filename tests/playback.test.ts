import { afterEach, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { beat, guidancePriority } from '../src/engine/coaching'
import { initial } from '../src/engine/sessionMachine'
import { Playback } from '../src/voice/playback'
import { cachedSpeech, synthesize } from '../src/voice/speechAudio'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function output() {
  const source = {
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    onended: null as (() => void) | null,
  }
  const context = {
    state: 'running',
    createBufferSource: vi.fn(() => source),
  } as unknown as AudioContext
  return { source, context }
}
const buffer = { duration: 2 } as AudioBuffer

it('a late automatic decode cannot invalidate a question or stop a spoken answer', async () => {
  const audio = new Playback()
  const { source, context } = output()
  const pending = audio.automatic()!
  let decode!: (buffer: AudioBuffer) => void
  const late = new Promise<AudioBuffer>((resolve) => { decode = resolve })
    .then((clip) => audio.play(pending, context, clip, 'Old cue', vi.fn()))

  const user = audio.listen()!
  expect(audio.automatic(true)).toBeUndefined() // event during capture
  expect(audio.accept(user, 'Why did the pose change?')).toBe(true)
  expect(audio.automatic()).toBeUndefined() // posture cue during thinking
  await audio.play(user, context, buffer, 'For shoulder comfort.', vi.fn())
  decode(buffer)
  expect(await late).toBe(false)
  audio.finish(pending)
  audio.cancelAutomatic() // e.g. a side change
  expect(audio.owns(user)).toBe(true)
  expect(audio.automatic(true)).toBeUndefined()
  expect(source.start).toHaveBeenCalledOnce()
  expect(source.stop).not.toHaveBeenCalled()
})

it('checks ownership again after resuming Web Audio and after the turn ends', async () => {
  const audio = new Playback()
  const { context, source } = output()
  let resume!: () => void
  Object.assign(context, {
    state: 'suspended',
    resume: () => new Promise<void>((resolve) => { resume = resolve }),
  })
  const stale = audio.automatic(true)!
  const ready = audio.play(stale, context, buffer, 'Switch sides', vi.fn())
  const user = audio.listen()!
  audio.finish(user)
  resume()
  expect(await ready).toBe(false)
  expect(source.start).not.toHaveBeenCalled()
  expect(audio.automatic()).toBeDefined()
})

it('holds every automatic cue for eight seconds after a reply finishes', async () => {
  vi.useFakeTimers()
  const audio = new Playback()
  const { context, source } = output()
  await audio.play(audio.listen()!, context, buffer, 'Keep breathing', vi.fn())
  source.onended!()
  vi.advanceTimersByTime(7999)
  expect(audio.automatic(true)).toBeUndefined()
  expect(audio.automatic()).toBeUndefined()
  vi.advanceTimersByTime(1)
  expect(audio.automatic()).toBeDefined()
})

it('a deliberate interruption stops the current clip once and allows a follow-up', async () => {
  vi.useFakeTimers()
  const audio = new Playback()
  const { context, source } = output()
  const end = vi.fn()
  await audio.play(audio.automatic()!, context, buffer, 'Breathe', end)
  audio.interrupt()
  expect(source.stop).toHaveBeenCalledOnce()
  expect(end).toHaveBeenCalledOnce()
  expect(audio.listen()).toBeUndefined() // don't capture the echo tail
  vi.advanceTimersByTime(470)
  expect(audio.automatic(true)).toBeUndefined()
  expect(audio.listen()).toBeDefined()
})

it('drops stale posture guidance on frame loss without suppressing the side switch', () => {
  const audio = new Playback()
  const posture = audio.automatic()!
  audio.cancelAutomatic('guidance')
  expect(audio.owns(posture)).toBe(false)
  const event = audio.automatic(true)!
  audio.cancelAutomatic('guidance')
  expect(audio.owns(event)).toBe(true)
  const question = audio.listen()!
  audio.cancelAutomatic()
  expect(audio.owns(question)).toBe(true)
})

it('interrupts a playing bend cue when either knee gets too bent or release begins', async () => {
  const audio = new Playback()
  const { context, source } = output()
  const s = initial([4])
  s.practice.RIGHT = 6000
  const bend = 'Bend your right knee a little more'
  const frame = { cue: bend, steadyCue: bend, score: 60, cueKey: 'bend_right_knee' }
  const active = beat(s, frame)
  expect(guidancePriority(active)).toBeNull()
  await audio.play(audio.automatic()!, context, buffer, active.text, vi.fn())
  const left = guidancePriority(beat(s, { ...frame, cue: 'Straighten your left knee slightly' }))
  const right = guidancePriority(beat(s, { ...frame, cue: 'Straighten your right knee slightly' }))
  expect(left).toBe('ease_left_knee')
  expect(right).toBe('ease_right_knee')
  s.practice.RIGHT = 17000
  const release = guidancePriority(beat(s, frame))
  expect(release).toBe('release')
  if (release) audio.cancelAutomatic('guidance')
  expect(source.stop).toHaveBeenCalledOnce()
  expect(audio.playing).toBe(false)
})

it('rejects a delayed next fragment captured during playback and accepts a fresh follow-up', async () => {
  vi.useFakeTimers()
  const audio = new Playback()
  const { context, source } = output()
  const line = 'Next, Five-Pointed Star. Step wide. Open your arms no higher than your shoulders.'
  await audio.play(audio.automatic()!, context, buffer, line, vi.fn())
  vi.advanceTimersByTime(10)
  const stale = audio.listen()
  expect(stale).toBeUndefined()
  expect(source.stop).not.toHaveBeenCalled()
  source.onended!()
  vi.advanceTimersByTime(449)
  expect(audio.listen()).toBeUndefined()
  vi.advanceTimersByTime(1)
  const user = audio.listen()!
  vi.advanceTimersByTime(330)
  expect(audio.accept(stale!, 'next')).toBe(false)
  expect(audio.accept(user, 'next')).toBe(true)
  // A slow transcription cannot age a captured echo out of the overlap guard.
  vi.advanceTimersByTime(4000)
  expect(audio.accept(user, line)).toBe(false)
  expect(audio.accept(user, 'next')).toBe(true)
})

it('shares pending and decoded Pro guidance by language and text and retries failures', async () => {
  const post = vi.fn(async () => Response.json({ audios: [btoa('clip')] }))
  vi.stubGlobal('fetch', post)
  const decode = vi.fn(async () => buffer)
  const context = { decodeAudioData: decode } as unknown as AudioContext
  const line = 'धीरे साँस लीजिए।'
  const first = cachedSpeech(context, 'hi-IN', line)
  expect(cachedSpeech(context, 'hi-IN', line)).toBe(first)
  expect(await first).toBe(buffer)
  expect(await cachedSpeech(context, 'hi-IN', line)).toBe(buffer)
  expect(post).toHaveBeenCalledOnce()
  expect(post).toHaveBeenCalledWith('/api/tts', expect.objectContaining({
    body: expect.stringContaining('"model":"bulbul:v4-pro"'),
  }))
  expect(decode).toHaveBeenCalledOnce()
  await cachedSpeech(context, 'mr-IN', line)
  expect(decode).toHaveBeenCalledTimes(2)
  post.mockResolvedValueOnce(Response.json({ audios: [] }))
  await expect(cachedSpeech(context, 'te-IN', 'శ్వాస తీసుకోండి.')).rejects.toThrow()
  await expect(cachedSpeech(context, 'te-IN', 'శ్వాస తీసుకోండి.')).resolves.toBe(buffer)
  expect(post).toHaveBeenCalledTimes(4)
})

it('accepts a verified binary recording returned for a buffered Web Audio request', async () => {
  const bytes = Uint8Array.from(readFileSync('public/audio/cues/od-IN/limit_shoulders.mp3'))
  const post = vi.fn(async () => new Response(bytes, {
    headers: { 'Content-Type': 'audio/mpeg', 'Content-Length': String(bytes.length) },
  }))
  vi.stubGlobal('fetch', post)
  const decodeAudioData = vi.fn(async () => buffer)
  const context = { decodeAudioData } as unknown as AudioContext
  expect(await synthesize(context, 'od-IN', 'ଶ୍ୱାସ ନିଅନ୍ତୁ', true)).toBe(buffer)
  expect(post).toHaveBeenCalledWith('/api/tts', expect.objectContaining({
    headers: expect.objectContaining({ Accept: expect.stringContaining('audio/mpeg') }),
    body: expect.stringContaining('"transport":"rest"'),
  }))
  expect(decodeAudioData).toHaveBeenCalledWith(bytes.buffer)
})
