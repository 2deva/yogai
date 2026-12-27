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
  vi.restoreAllMocks()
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

it.each([
  ['Can you make it easier?', 'easier'],
  ['Could you skip this?', 'skip'],
  ['Please pause?', 'pause'],
])('acts locally on the whole polite request “%s”', async (transcript, action) => {
  const h = conversation('en-IN')
  h.fetcher.mockResolvedValueOnce(Response.json({ transcript, language_code: 'en-IN' }))
    .mockResolvedValueOnce(Response.json(audio))
  await h.run()
  expect(h.turn.command).toHaveBeenCalledExactlyOnceWith(action)
  expect(h.fetcher.mock.calls.map(([url]) => url)).not.toContain('/api/coach')
})

it('keeps a question about stopping conversational even if the coach suggests stop', async () => {
  const h = conversation('en-IN')
  const transcript = 'Should I stop if my knee hurts slightly during Chair pose?'
  h.fetcher.mockResolvedValueOnce(Response.json({ transcript, language_code: 'en-IN' }))
    .mockResolvedValueOnce(Response.json({ ...answer, action: 'stop' }))
    .mockResolvedValueOnce(Response.json(audio))
  await h.run()
  expect(h.turn.command).not.toHaveBeenCalled()
  expect(h.turn.reply).toHaveBeenCalledWith(answer, transcript)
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

it('delivers a genuine next command immediately after a next-pose answer', async () => {
  const h = conversation('en-IN')
  const line = 'Next is Five-Pointed Star.'
  await h.player.play(h.player.listen()!, h.context, { duration: 2 } as AudioBuffer, line, vi.fn())
  h.source.onended!()
  await vi.advanceTimersByTimeAsync(1500)
  h.fetcher.mockResolvedValueOnce(Response.json({ transcript: 'next', language_code: 'en-IN' }))
  await h.run()
  expect(h.turn.heard).toHaveBeenCalledWith('next')
  expect(h.turn.command).toHaveBeenCalledExactlyOnceWith('next')
  expect(h.fetcher).toHaveBeenCalledOnce()
})

function streamingTurn(supported = true) {
  const h = conversation()
  let network!: ReadableStreamDefaultController<Uint8Array>
  const cancel = vi.fn()
  const body = new ReadableStream<Uint8Array>({ start(c) { network = c }, cancel })
  h.fetcher.mockResolvedValueOnce(Response.json(question))
    .mockResolvedValueOnce(Response.json(answer))
    .mockResolvedValueOnce(new Response(body, { headers: { 'Content-Type': 'audio/mpeg' } }))

  let audible!: () => void
  const element = {
    currentTime: 0.75,
    onended: null as null | (() => void),
    onerror: null as null | (() => void),
    pause: vi.fn(), removeAttribute: vi.fn(), load: vi.fn(),
    play: vi.fn(() => new Promise<void>(resolve => { audible = resolve })),
  }
  const source = {
    appendBuffer: vi.fn(() => audible()),
    onupdateend: null as null | (() => void),
    onerror: null as null | (() => void),
  }
  const media = Object.assign(new EventTarget(), {
    addSourceBuffer: vi.fn(() => source),
    endOfStream: vi.fn(),
  })
  vi.stubGlobal('Audio', class { constructor() { return element } })
  vi.stubGlobal('MediaSource', class {
    static isTypeSupported(type: string) { return supported && type === 'audio/mpeg' }
    constructor() { return media }
  })
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:response')

  const firstChunk = async () => {
    const response = h.run()
    network.enqueue(Uint8Array.of(1, 2))
    await vi.advanceTimersByTimeAsync(0)
    media.dispatchEvent(new Event('sourceopen'))
    await response
    expect(source.appendBuffer).toHaveBeenCalledWith(Uint8Array.of(1, 2))
    expect(h.turn.started).toHaveBeenCalledOnce()
    expect(h.player.playing).toBe(true)
    expect(h.context.decodeAudioData).not.toHaveBeenCalled()
    expect(h.player.listen()).toBeUndefined()
  }
  return { ...h, network, element, media, sourceBuffer: source, firstChunk, cancel, revoke }
}

it('starts a conversational MP3 before EOF, appends under backpressure and owns playback until ended', async () => {
  const h = streamingTurn()
  await h.firstChunk()
  h.network.enqueue(Uint8Array.of(3, 4))
  await vi.advanceTimersByTimeAsync(0)
  expect(h.sourceBuffer.appendBuffer).toHaveBeenCalledOnce()
  h.sourceBuffer.onupdateend!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.sourceBuffer.appendBuffer).toHaveBeenLastCalledWith(Uint8Array.of(3, 4))
  h.network.close()
  h.sourceBuffer.onupdateend!()
  // Slow but advancing playback should outlive the startup deadline.
  for (let i = 0; i < 5; i++) {
    h.element.currentTime += 2
    await vi.advanceTimersByTimeAsync(2000)
  }
  expect(h.media.endOfStream).toHaveBeenCalledOnce()
  expect(h.player.inTurn).toBe(true)
  h.element.onended!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.revoke).toHaveBeenCalledWith('blob:response')
  expect(h.turn.ended).toHaveBeenCalledOnce()
  expect(h.player.inTurn).toBe(false)
  expect(h.fetcher).toHaveBeenCalledTimes(3)
})

it('repairs a decodable prefix after clean EOF even when the element reports ended', async () => {
  const h = streamingTurn()
  h.fetcher.mockResolvedValueOnce(Response.json(audio))
  await h.firstChunk()
  h.network.close()
  h.sourceBuffer.onupdateend!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.media.endOfStream).toHaveBeenCalledOnce()
  h.element.onended!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.source.start).toHaveBeenCalledExactlyOnceWith(0, 0.75)
  expect(h.player.inTurn).toBe(true)
  h.source.onended!()
  expect(h.turn.ended).toHaveBeenCalledOnce()
  expect(h.fetcher).toHaveBeenCalledTimes(4)
})

it('also repairs short clean EOF when the browser decodes the response as a buffer', async () => {
  const h = streamingTurn(false)
  h.fetcher.mockResolvedValueOnce(Response.json(audio))
  vi.mocked(h.context.decodeAudioData).mockResolvedValueOnce({ duration: 0.2 } as AudioBuffer)
  h.network.enqueue(Uint8Array.of(1, 2))
  h.network.close()
  await h.run()
  expect(h.context.decodeAudioData).toHaveBeenCalledTimes(2)
  expect(h.source.start).toHaveBeenCalledExactlyOnceWith(0, 0)
  expect(h.fetcher).toHaveBeenCalledTimes(4)
})

it('replays a shorter repair instead of seeking past its end', async () => {
  const h = streamingTurn()
  h.fetcher.mockResolvedValueOnce(Response.json(audio))
  vi.mocked(h.context.decodeAudioData).mockResolvedValueOnce({ duration: 0.65 } as AudioBuffer)
  await h.firstChunk()
  h.element.onerror!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.source.start).toHaveBeenCalledExactlyOnceWith(0, 0)
  expect(h.turn.ended).not.toHaveBeenCalled()
  h.source.onended!()
  expect(h.turn.ended).toHaveBeenCalledOnce()
  expect(h.player.inTurn).toBe(false)
})

it.each([true, false])('repairs a stalled playhead after a few seconds (started=%s)', async started => {
  const h = streamingTurn()
  h.fetcher.mockResolvedValueOnce(Response.json(audio))
  if (started) await h.firstChunk()
  else {
    h.element.currentTime = 0
    void h.run()
  }
  await vi.advanceTimersByTimeAsync(3500)
  expect(h.element.pause).toHaveBeenCalledOnce()
  expect(h.cancel).toHaveBeenCalledOnce()
  expect(h.fetcher).toHaveBeenCalledTimes(4)
  expect(h.source.start).toHaveBeenCalledExactlyOnceWith(0, started ? 0.75 : 0)
  expect(h.player.activeAudioCount).toBe(1)
  h.source.onended!()
  expect(h.player.inTurn).toBe(false)
  expect(h.turn.ended).toHaveBeenCalledOnce()
})

it('releases the practice clock even if both playback and the repair stall', async () => {
  const h = streamingTurn()
  h.fetcher.mockReturnValueOnce(new Promise(() => {}))
  await h.firstChunk()
  await vi.advanceTimersByTimeAsync(8500)
  expect(h.fetcher).toHaveBeenCalledTimes(4)
  expect(h.fetcher.mock.calls[3][1].signal?.aborted).toBe(true)
  expect(h.player.inTurn).toBe(false)
  expect(h.player.activeAudioCount).toBe(0)
  expect(h.turn.ended).toHaveBeenCalledOnce()
})

it('recovers a broken MP3 once via REST and resumes at the last audible position', async () => {
  const h = streamingTurn()
  h.fetcher.mockResolvedValueOnce(Response.json(audio))
  await h.firstChunk()
  h.sourceBuffer.onupdateend!()
  h.network.error(Error('truncated'))
  await vi.advanceTimersByTimeAsync(0)
  expect(h.fetcher).toHaveBeenCalledTimes(4)
  expect(JSON.parse(String(h.fetcher.mock.calls[3][1].body))).toMatchObject({
    transport: 'rest', mode: 'live', language_code: answer.language_code, text: answer.speech_text,
  })
  expect(h.element.pause).toHaveBeenCalledOnce()
  expect(h.revoke).toHaveBeenCalledOnce()
  expect(h.source.start).toHaveBeenCalledExactlyOnceWith(0, 0.75)
  expect(h.player.activeAudioCount).toBe(1)
  expect(h.turn.started).toHaveBeenCalledOnce()
  expect(h.turn.ended).not.toHaveBeenCalled()
  h.source.onended!()
  expect(h.player.inTurn).toBe(false)
  expect(h.turn.ended).toHaveBeenCalledOnce()
})

it.each(['new entry', 'timeout'])('prevents late REST repair after %s', async reason => {
  const h = streamingTurn()
  let deliver!: (value: Response) => void
  h.fetcher.mockReturnValueOnce(new Promise(resolve => { deliver = resolve }))
  await h.firstChunk()
  h.element.onerror!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.fetcher).toHaveBeenCalledTimes(4)
  if (reason === 'new entry')
    h.player.sync({ sessionEpoch: 1, poseKey: 'tree', side: 'RIGHT', phase: 'intro' })
  else await vi.advanceTimersByTimeAsync(5000)
  expect(h.player.inTurn).toBe(false)
  expect(h.fetcher.mock.calls[3][1].signal?.aborted).toBe(true)
  deliver(Response.json(audio))
  await vi.advanceTimersByTimeAsync(0)
  expect(h.source.start).not.toHaveBeenCalled()
  expect(h.turn.ended).toHaveBeenCalledOnce()
  expect(h.fetcher).toHaveBeenCalledTimes(4)
})

it('synchronously cancels incremental output and never repairs a deliberately interrupted answer', async () => {
  const h = streamingTurn()
  await h.firstChunk()
  h.player.interrupt()
  expect(h.element.pause).toHaveBeenCalledOnce()
  expect(h.cancel).toHaveBeenCalledOnce()
  expect(h.revoke).toHaveBeenCalledOnce()
  expect(h.turn.ended).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(30000)
  expect(h.fetcher).toHaveBeenCalledTimes(3)
  expect(h.player.inTurn).toBe(false)
})

it('falls back from a rejected media play within the original turn budget', async () => {
  const h = streamingTurn()
  h.element.play.mockRejectedValueOnce(new Error('Blocked'))
  h.fetcher.mockResolvedValueOnce(Response.json(audio))
  await h.run()
  expect(h.revoke).toHaveBeenCalledOnce()
  expect(h.cancel).toHaveBeenCalledOnce()
  expect(h.source.start).toHaveBeenCalledOnce()
  expect(h.fetcher).toHaveBeenCalledTimes(4)
  expect(h.player.playing).toBe(true)
})

it.each([true, false])('bounds interrupted MP3 recovery without MediaSource (repair succeeds=%s)', async succeeds => {
  const h = streamingTurn(false)
  h.fetcher.mockResolvedValueOnce(Response.json(succeeds ? audio : { audios: [], offline: true }))
  const response = h.run()
  h.network.enqueue(Uint8Array.of(1, 2))
  await vi.advanceTimersByTimeAsync(0)
  expect(h.player.inTurn).toBe(true)
  expect(h.source.start).not.toHaveBeenCalled()
  expect(h.element.play).not.toHaveBeenCalled()
  h.network.error(Error('lost stream'))
  await response
  expect(h.fetcher).toHaveBeenCalledTimes(4)
  expect(JSON.parse(String(h.fetcher.mock.calls[3][1].body)).transport).toBe('rest')
  expect(h.source.start).toHaveBeenCalledTimes(Number(succeeds))
  expect(h.player.playing).toBe(succeeds)
  if (!succeeds) {
    expect(h.player.inTurn).toBe(false)
    expect(h.turn.reply).toHaveBeenLastCalledWith(expect.objectContaining({
      caption_text: coachLanguage('hi-IN').textOnly + ' ' + answer.speech_text,
    }))
  }
})
