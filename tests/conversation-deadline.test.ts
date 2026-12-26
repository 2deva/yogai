import { afterEach, expect, it, vi } from 'vitest'
import type { Language } from '../src/catalog'
import { coachLanguage } from '../src/engine/coachLanguage'
import { beat, snapshot } from '../src/engine/coaching'
import { REPLY_DEADLINE_MS, respondToSpeech } from '../src/voice/conversation'
import { Playback } from '../src/voice/playback'
import { cachedSpeech } from '../src/voice/speechAudio'
import { practicing } from './sessionFixture'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const question = { transcript: 'आसन क्यों बदला?', language_code: 'hi-IN' }
const answer = {
  language_code: 'hi-IN', action: 'none',
  speech_text: 'कंधों को आराम देने के लिए।', caption_text: 'Kandhon ko aaram dene ke liye.',
}
const audio = { audios: [btoa('voice')] }

function conversation(language: Language = 'unknown') {
  vi.useFakeTimers()
  const player = new Playback()
  player.sync({ sessionEpoch: 1, poseKey: 'chair', side: 'RIGHT', phase: 'active' })
  const state = practicing([8, 0])
  const frame = { score: 90, cue: null, cueKey: null, steadyCue: null, framing: 'full', guardrails: [] }
  const live = {
    language: language === 'unknown' ? 'en-IN' as const : language,
    onDetectedLanguage: vi.fn(),
    snapshot: (code: Language) => snapshot(state, beat(state, frame), { ...frame, language: code }),
  }
  const source = { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null as null | (() => void) }
  const context = {
    state: 'running',
    decodeAudioData: vi.fn(async () => ({ duration: 2 })),
    createBufferSource: () => source,
  } as unknown as AudioContext
  const turn = {
    view: () => ({ language, live }), context, history: [],
    heard: vi.fn(), reply: vi.fn(), command: vi.fn(), started: vi.fn(), ended: vi.fn(),
  }
  const fetcher = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
  vi.stubGlobal('fetch', fetcher)
  const run = () => respondToSpeech(player, player.listen()!, new Blob(['question']), turn)
  return { player, turn, live, context, source, fetcher, run }
}

it('bounds a stalled transcription and discards its late result', async () => {
  const h = conversation('kn-IN')
  let resolve!: (response: Response) => void
  h.fetcher.mockReturnValueOnce(new Promise(done => { resolve = done }))
  const response = h.run()
  expect(REPLY_DEADLINE_MS).toBeGreaterThanOrEqual(8000)
  expect(REPLY_DEADLINE_MS).toBeLessThanOrEqual(10000)
  await vi.advanceTimersByTimeAsync(REPLY_DEADLINE_MS)
  await response
  expect(h.fetcher.mock.calls[0][1].signal?.aborted).toBe(true)
  expect(h.turn.reply).toHaveBeenCalledWith(expect.objectContaining({
    language_code: 'kn-IN', caption_text: coachLanguage('kn-IN').retry,
  }))
  expect(h.player.inTurn).toBe(false)
  resolve(Response.json(question))
  await vi.advanceTimersByTimeAsync(0)
  expect(h.fetcher).toHaveBeenCalledOnce()
  expect(h.turn.heard).not.toHaveBeenCalled()
})

it('keeps a conversational reply from an older server from ending the practice', async () => {
  const h = conversation()
  h.fetcher.mockResolvedValueOnce(Response.json(question))
    .mockResolvedValueOnce(Response.json({ ...answer, action: 'stop' }))
    .mockResolvedValueOnce(Response.json(audio))
  await h.run()
  expect(h.turn.command).not.toHaveBeenCalled()
  expect(h.turn.reply).toHaveBeenCalledWith(answer, question.transcript)
})

it('executes a quick pause and resume without a hidden cooldown or a coach round trip', async () => {
  const h = conversation('en-IN')
  for (const transcript of ['pause', 'resume']) {
    expect(h.player.canListen()).toBe(true)
    h.fetcher.mockResolvedValueOnce(Response.json({ transcript, language_code: 'en-IN' }))
    await h.run()
    expect(h.turn.command).toHaveBeenLastCalledWith(transcript)
    expect(h.player.inTurn).toBe(false)
    await vi.advanceTimersByTimeAsync(500)
  }
  expect(h.fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/stt', '/api/stt'])
})

it.each(['coach', 'tts', 'decode', 'resume'])('keeps a single reply deadline through %s', async stage => {
  const h = conversation()
  const delayed = async (value: object, ms: number) => {
    await new Promise(done => setTimeout(done, ms))
    return Response.json(value)
  }
  h.fetcher.mockImplementationOnce(() => delayed(question, 3000))
    .mockImplementationOnce(() => delayed(answer, stage === 'coach' ? 7000 : 3000))
    .mockImplementationOnce(() => delayed(audio, stage === 'tts' ? 4000 : 2000))
  if (stage === 'decode') Object.assign(h.context, { decodeAudioData: () => new Promise(() => {}) })
  if (stage === 'resume') Object.assign(h.context, { state: 'suspended', resume: () => new Promise(() => {}) })
  const response = h.run()
  await vi.advanceTimersByTimeAsync(REPLY_DEADLINE_MS - 1)
  expect(h.player.inTurn).toBe(true)
  expect(h.live.onDetectedLanguage).toHaveBeenCalledWith('hi-IN')
  await vi.advanceTimersByTimeAsync(1)
  await response
  const copy = coachLanguage('hi-IN')
  expect(h.turn.reply).toHaveBeenLastCalledWith(expect.objectContaining({
    language_code: 'hi-IN', caption_text: stage === 'coach' ? copy.retry : copy.textOnly + ' ' + answer.speech_text,
  }))
  expect(h.player.inTurn).toBe(false)
  expect(h.fetcher.mock.calls.at(-1)![1].signal?.aborted).toBe(true)
  await vi.advanceTimersByTimeAsync(5000)
  expect(h.source.start).not.toHaveBeenCalled()
  expect(h.fetcher.mock.calls.map(([url]) => url)).toEqual(stage === 'coach'
    ? ['/api/stt', '/api/coach'] : ['/api/stt', '/api/coach', '/api/tts'])
})

it('uses a cached retry prompt for an offline coach, without a new network call', async () => {
  const h = conversation('te-IN')
  h.fetcher.mockResolvedValueOnce(Response.json(audio))
  const retry = coachLanguage('te-IN').retry
  await cachedSpeech(h.context, 'te-IN', retry)
  h.fetcher.mockClear()
  h.fetcher.mockResolvedValueOnce(Response.json(question))
    .mockResolvedValueOnce(Response.json({ offline: true, caption_text: 'Breathe slowly.' }))
  await h.run()
  expect(h.fetcher).toHaveBeenCalledTimes(2)
  expect(h.turn.reply).toHaveBeenCalledWith(expect.objectContaining({ language_code: 'te-IN', caption_text: retry }))
  expect(h.source.start).toHaveBeenCalledOnce()
  expect(h.turn.started).toHaveBeenCalledOnce()
  expect(h.player.inTurn).toBe(true)
  h.source.onended!()
  expect(h.player.inTurn).toBe(false)
  expect(h.turn.ended).toHaveBeenCalledOnce()
})

it('drops an interrupted request without showing a failure or executing a late action', async () => {
  const h = conversation()
  let resolve!: (response: Response) => void
  h.fetcher.mockResolvedValueOnce(Response.json(question))
    .mockReturnValueOnce(new Promise(done => { resolve = done }))
  const response = h.run()
  await vi.advanceTimersByTimeAsync(1000)
  h.player.interrupt()
  await response
  resolve(Response.json({ ...answer, action: 'next' }))
  await vi.advanceTimersByTimeAsync(REPLY_DEADLINE_MS)
  expect(h.turn.command).not.toHaveBeenCalled()
  expect(h.turn.reply).not.toHaveBeenCalled()
  expect(h.source.start).not.toHaveBeenCalled()
})

it('lets a reply that started within budget play through to the end', async () => {
  const h = conversation()
  h.fetcher.mockResolvedValueOnce(Response.json(question))
    .mockResolvedValueOnce(Response.json(answer))
    .mockImplementationOnce(async () => {
      await new Promise(done => setTimeout(done, REPLY_DEADLINE_MS - 500))
      return Response.json(audio)
    })
  const response = h.run()
  await vi.advanceTimersByTimeAsync(REPLY_DEADLINE_MS + 100)
  await response
  expect(h.turn.reply).toHaveBeenCalledExactlyOnceWith(answer, question.transcript)
  expect(h.player.playing).toBe(true)
  expect(h.source.stop).not.toHaveBeenCalled()
  h.source.onended!()
  expect(h.player.inTurn).toBe(false)
})
