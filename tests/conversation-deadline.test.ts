import { afterEach, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { createStore } from 'zustand/vanilla'
import manifest from '../public/audio/cues/manifest.json'
import type { Language } from '../src/catalog'
import { coachLanguage } from '../src/engine/coachLanguage'
import { beat, snapshot } from '../src/engine/coaching'
import { REPLY_DEADLINE_MS, respondToSpeech } from '../src/voice/conversation'
import { Playback } from '../src/voice/playback'
import { completeMp3 } from '../src/voice/mp3Stream'
import { connectGuide } from '../src/voice/sessionGuide'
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

function conversation(language: Language = 'unknown', cue: string | null = null) {
  vi.useFakeTimers()
  const player = new Playback()
  const store = createStore(() => practicing([8, 0]))
  const frame = { score: 90, cue, cueKey: null, steadyCue: cue, framing: 'full', guardrails: [] }
  const live = {
    language: language === 'unknown' ? 'en-IN' as const : language,
    onDetectedLanguage: vi.fn(),
    snapshot: (code: Language) => snapshot(store.getState(), beat(store.getState(), frame), { ...frame, language: code }),
  }
  const guide = connectGuide(store, player, {
    view: () => ({ ...live, enabled: true, guardrails: [], beat: beat(store.getState(), frame) }),
    started: vi.fn(), ended: vi.fn(), unavailable: vi.fn(),
  })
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
  const run = () => respondToSpeech(player, guide.listen()!, new Blob(['question']), turn)
  return { player, turn, live, context, source, fetcher, run, state: store.getState }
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

it.each([
  ['pichhle aasan pe laut chalo', 'previous'],
  ['konchem sepu break ivvu', 'pause'],
  ['इसे फिर से कराइए', 'repeat'],
])('runs a confirmed fallback control once for “%s” without speaking unrelated prose', async (transcript, action) => {
  const h = conversation('en-IN')
  h.fetcher.mockResolvedValueOnce(Response.json({ transcript, language_code: 'en-IN' }))
    .mockResolvedValueOnce(Response.json({ action, commandConfirmed: true, speech_text: '', caption_text: '' }))
  await h.run()
  expect(h.turn.command).toHaveBeenCalledExactlyOnceWith(action)
  expect(h.turn.reply).not.toHaveBeenCalled()
  expect(h.fetcher.mock.calls.map(([url]) => url)).toEqual(['/api/stt', '/api/coach'])
  expect(h.player.inTurn).toBe(false)
})

it.each([
  ['stop mat karo', 'stop'],
  ['Should I stop?', 'stop'],
  ['change my practice', 'flip'],
])('vetoes even a confirmed fallback control for “%s”', async (transcript, action) => {
  const h = conversation('en-IN')
  h.fetcher.mockResolvedValueOnce(Response.json({ transcript, language_code: 'en-IN' }))
    .mockResolvedValueOnce(Response.json({ ...answer, action, commandConfirmed: true }))
    .mockResolvedValueOnce(Response.json(audio))
  await h.run()
  expect(h.turn.command).not.toHaveBeenCalled()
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
  expect(h.state().inTurn).toBe(true)
  expect(h.live.onDetectedLanguage).toHaveBeenCalledWith('hi-IN')
  await vi.advanceTimersByTimeAsync(1)
  await response
  const copy = coachLanguage('hi-IN')
  expect(h.turn.reply).toHaveBeenLastCalledWith(expect.objectContaining({
    language_code: 'hi-IN', caption_text: stage === 'coach' ? copy.retry : copy.textOnly + ' ' + answer.speech_text,
  }))
  expect(h.player.inTurn).toBe(false)
  expect(h.state().inTurn).toBe(false)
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

const warning = Uint8Array.from(readFileSync('public/audio/cues/en-IN/limit_shoulders.mp3'))
const prefix = warning.slice(0, Math.floor(warning.length * 0.65))

it.each(Object.entries(manifest))('checks full and truncated shoulder audio in %s', (_, clips) => {
  const bytes = Uint8Array.from(readFileSync('public' + clips.limit_shoulders.url))
  const partial = bytes.slice(0, Math.floor(bytes.length * 0.65))
  expect(completeMp3(bytes.buffer, new Headers())).toBe(true)
  expect(completeMp3(partial.buffer, new Headers())).toBe(false)
  expect(completeMp3(partial.buffer, 'json')).toBe(false)
})

function streamingTurn(supported = true, length?: number) {
  const h = conversation()
  let network!: ReadableStreamDefaultController<Uint8Array>
  const cancel = vi.fn()
  const body = new ReadableStream<Uint8Array>({ start(c) { network = c }, cancel })
  h.fetcher.mockResolvedValueOnce(Response.json(question))
    .mockResolvedValueOnce(Response.json(answer))
    .mockResolvedValueOnce(new Response(body, { headers: {
      'Content-Type': 'audio/mpeg', ...(length && { 'Content-Length': String(length) }),
    } }))

  let audible!: () => void
  const element = {
    currentTime: 0, duration: 0,
    onended: null as null | (() => void),
    onerror: null as null | (() => void),
    pause: vi.fn(), removeAttribute: vi.fn(), load: vi.fn(),
    play: vi.fn(() => new Promise<void>(resolve => { audible = resolve })),
  }
  const source = {
    appendBuffer: vi.fn(() => { element.currentTime = 0.75; audible() }),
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

  const firstChunk = async (bytes: Uint8Array = Uint8Array.of(1, 2)) => {
    const response = h.run()
    network.enqueue(bytes)
    await vi.advanceTimersByTimeAsync(0)
    media.dispatchEvent(new Event('sourceopen'))
    await response
    expect(source.appendBuffer).toHaveBeenCalledWith(bytes)
    expect(h.turn.started).toHaveBeenCalledOnce()
    expect(h.player.playing).toBe(true)
    expect(h.context.decodeAudioData).not.toHaveBeenCalled()
    expect(h.player.listen()).toBeUndefined()
  }
  const receive = async (bytes: Uint8Array = warning) => {
    await firstChunk(bytes)
    network.close()
    source.onupdateend!()
    await vi.advanceTimersByTimeAsync(0)
    expect(media.endOfStream).toHaveBeenCalledOnce()
  }
  return { ...h, network, element, media, sourceBuffer: source, firstChunk, receive, cancel, revoke }
}

it('starts a conversational MP3 before EOF, appends under backpressure and owns playback until ended', async () => {
  const h = streamingTurn(true, warning.length)
  await h.firstChunk(prefix)
  const tail = warning.slice(prefix.length)
  h.network.enqueue(tail)
  await vi.advanceTimersByTimeAsync(0)
  expect(h.sourceBuffer.appendBuffer).toHaveBeenCalledOnce()
  h.sourceBuffer.onupdateend!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.sourceBuffer.appendBuffer).toHaveBeenLastCalledWith(tail)
  h.network.close()
  h.sourceBuffer.onupdateend!()
  // Slow but advancing playback should outlive the startup deadline.
  for (let i = 0; i < 5; i++) {
    h.element.currentTime += 2
    await vi.advanceTimersByTimeAsync(2000)
  }
  expect(h.media.endOfStream).toHaveBeenCalledOnce()
  expect(h.player.inTurn).toBe(true)
  h.element.duration = h.element.currentTime
  h.element.onended!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.revoke).toHaveBeenCalledWith('blob:response')
  expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(true)
  expect(h.player.inTurn).toBe(false)
  expect(h.fetcher).toHaveBeenCalledTimes(3)
})

it('never treats the HTTP size of a headerless prefix as proof of a complete recording', async () => {
  const bytes = prefix.slice(1024)
  const h = streamingTurn(true, bytes.length)
  await h.receive(bytes)
  h.element.currentTime = h.element.duration = 1.33
  h.element.onended!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(false)
  expect(h.state().inTurn).toBe(false)
  expect(h.source.start).not.toHaveBeenCalled()
})

it.each([undefined, prefix.length, warning.length])(
  'keeps the full caption after a clean 65%% MP3 prefix (HTTP length %s)', async length => {
    const h = streamingTurn(true, length)
    await h.receive(prefix)
    h.element.currentTime = h.element.duration = 1.491
    h.element.onended!()
    await vi.advanceTimersByTimeAsync(0)
    expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(false)
    expect(h.turn.reply).toHaveBeenCalledExactlyOnceWith(answer, question.transcript)
    expect(h.fetcher).toHaveBeenCalledTimes(3)
    expect(h.source.start).not.toHaveBeenCalled()
    expect(h.player.inTurn).toBe(false)
    expect(h.state().inTurn).toBe(false)
    expect(h.player.canListen()).toBe(false)
    await vi.advanceTimersByTimeAsync(450)
    expect(h.player.canListen()).toBe(true)
  },
)

it.each([
  { bytes: warning, completed: true },
  { bytes: Uint8Array.of(1, 2), completed: false },
])('only confirms a chunked MP3 with an independently verified end ($completed)', async ({ bytes, completed }) => {
  const h = streamingTurn()
  await h.receive(bytes)
  h.element.currentTime = h.element.duration = 2.327
  h.element.onended!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(completed)
  expect(h.player.inTurn).toBe(false)
  expect(h.state().inTurn).toBe(false)
})

it.each(['guided', 'cue', 'live'] as const)('requires complete framed audio before decoding %s guidance', async mode => {
  const h = conversation()
  const line = 'Keep your arms at or below shoulder height.'
  const request = () => cachedSpeech(h.context, 'en-IN', line, undefined, true, mode)
  h.fetcher.mockResolvedValueOnce(Response.json({ audios: [Buffer.from(prefix).toString('base64')] }))
    .mockResolvedValueOnce(Response.json({ audios: [Buffer.from(warning).toString('base64')] }))
  await expect(request()).rejects.toThrow('Incomplete speech')
  expect(h.context.decodeAudioData).not.toHaveBeenCalled()
  await request()
  expect(h.context.decodeAudioData).toHaveBeenCalledExactlyOnceWith(warning.buffer)
  for (const [, init] of h.fetcher.mock.calls)
    expect(JSON.parse(String(init.body))).toMatchObject({ mode, transport: 'rest' })
})

it('fully buffers a local alignment answer even on a streaming-capable device', async () => {
  const h = conversation('en-IN', 'Keep your arms at or below shoulder height')
  const media = vi.fn()
  vi.stubGlobal('Audio', media)
  vi.stubGlobal('MediaSource', { isTypeSupported: () => true })
  h.fetcher.mockResolvedValueOnce(Response.json({ transcript: 'Am I doing this right?', language_code: 'en-IN' }))
    .mockResolvedValueOnce(Response.json(audio))
  await h.run()
  expect(h.fetcher).toHaveBeenCalledTimes(2)
  expect(JSON.parse(String(h.fetcher.mock.calls[1][1].body))).toMatchObject({
    transport: 'rest', text: 'Keep your arms at or below shoulder height.',
  })
  expect(media).not.toHaveBeenCalled()
  expect(h.context.decodeAudioData).toHaveBeenCalledOnce()
  expect(h.source.start).toHaveBeenCalledOnce()
  h.source.onended!()
  expect(h.state().inTurn).toBe(false)
})

it.each(['error', 'transport', 'stall'] as const)('never resynthesizes after audible output and a %s', async stage => {
  const h = streamingTurn()
  h.fetcher.mockResolvedValueOnce(Response.json(audio))
  vi.mocked(h.context.decodeAudioData).mockResolvedValueOnce({ duration: 0.65 } as AudioBuffer)
  await h.firstChunk()
  if (stage === 'error') h.element.onerror!()
  if (stage === 'transport') {
    h.sourceBuffer.onupdateend!()
    h.network.error(Error('truncated'))
  }
  await vi.advanceTimersByTimeAsync(stage === 'stall' ? 3500 : 0)
  expect(h.element.pause).toHaveBeenCalledOnce()
  expect(h.revoke).toHaveBeenCalledOnce()
  expect(h.fetcher).toHaveBeenCalledTimes(3)
  expect(h.source.start).not.toHaveBeenCalled()
  expect(h.player.activeAudioCount).toBe(0)
  expect(h.turn.reply).toHaveBeenCalledExactlyOnceWith(answer, question.transcript)
  expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(false)
  expect(h.state().inTurn).toBe(false)
})

it('continues only from the same fully received recording at its last audible position', async () => {
  const h = streamingTurn()
  await h.receive()
  h.element.onerror!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.fetcher).toHaveBeenCalledTimes(3)
  expect(h.context.decodeAudioData).toHaveBeenCalledExactlyOnceWith(warning.buffer)
  expect(h.source.start).toHaveBeenCalledExactlyOnceWith(0, 0.75)
  expect(h.turn.started).toHaveBeenCalledOnce()
  expect(h.turn.ended).not.toHaveBeenCalled()
  expect(h.player.activeAudioCount).toBe(1)
  expect(h.player.listen()).toBeUndefined()
  h.source.onended!()
  expect(h.state().inTurn).toBe(false)
  expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(true)
})

it('releases the clock if the continued source never signals its end', async () => {
  const h = streamingTurn()
  await h.receive()
  h.element.onerror!()
  // Two seconds decoded, less the 750 ms already heard, plus 1.5 seconds grace.
  await vi.advanceTimersByTimeAsync(2749)
  expect(h.state().inTurn).toBe(true)
  await vi.advanceTimersByTimeAsync(1)
  expect(h.source.stop).toHaveBeenCalledOnce()
  expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(false)
  expect(h.state().inTurn).toBe(false)
})

it.each([0.65, 0.75, 0.85])('does not restart when the decoded recording ends at %s seconds', async duration => {
  const h = streamingTurn()
  vi.mocked(h.context.decodeAudioData).mockResolvedValueOnce({ duration } as AudioBuffer)
  await h.receive()
  h.element.onerror!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.context.decodeAudioData).toHaveBeenCalledOnce()
  expect(h.source.start).not.toHaveBeenCalled()
  expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(false)
  expect(h.state().inTurn).toBe(false)
})

it.each(['decode', 'resume', 'new entry'])('bounds a pending continuation through %s and ignores late completion', async stage => {
  const h = streamingTurn()
  let deliver!: () => void
  if (stage === 'resume') Object.assign(h.context, {
    state: 'suspended', resume: () => new Promise<void>(resolve => { deliver = resolve }),
  })
  else vi.mocked(h.context.decodeAudioData).mockReturnValueOnce(new Promise(resolve => {
    deliver = () => resolve({ duration: 2.327 } as AudioBuffer)
  }))
  await h.receive()
  h.element.onerror!()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.state().inTurn).toBe(true)
  if (stage === 'new entry')
    h.player.sync({ sessionEpoch: 1, poseKey: 'tree', side: 'RIGHT', phase: 'intro' })
  else await vi.advanceTimersByTimeAsync(3000)
  expect(h.state().inTurn).toBe(false)
  Object.assign(h.context, { state: 'running' })
  deliver()
  await vi.advanceTimersByTimeAsync(0)
  expect(h.source.start).not.toHaveBeenCalled()
  expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(false)
  expect(h.fetcher).toHaveBeenCalledTimes(3)
})

it('releases the practice clock if both media startup and its pre-output REST fallback stall', async () => {
  const h = streamingTurn()
  h.fetcher.mockReturnValueOnce(new Promise(() => {}))
  const response = h.run()
  await vi.advanceTimersByTimeAsync(REPLY_DEADLINE_MS)
  await response
  expect(h.cancel).toHaveBeenCalledOnce()
  expect(h.fetcher).toHaveBeenCalledTimes(4)
  expect(h.fetcher.mock.calls[3][1].signal?.aborted).toBe(true)
  expect(h.player.activeAudioCount).toBe(0)
  expect(h.state().inTurn).toBe(false)
  expect(h.turn.ended).not.toHaveBeenCalled()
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

it('does not retry when output advances before the play promise settles', async () => {
  const h = streamingTurn()
  const pending = h.run()
  await vi.advanceTimersByTimeAsync(0)
  h.element.currentTime = 0.75
  h.element.onerror!()
  await pending
  await vi.advanceTimersByTimeAsync(0)
  expect(h.fetcher).toHaveBeenCalledTimes(3)
  expect(h.source.start).not.toHaveBeenCalled()
  expect(h.turn.ended).toHaveBeenCalledExactlyOnceWith(false)
  expect(h.state().inTurn).toBe(false)
})

it.each([true, false])('requests one buffered recording without MediaSource (complete=%s)', async complete => {
  const h = streamingTurn(false)
  const response = h.run()
  h.network.enqueue(prefix)
  await vi.advanceTimersByTimeAsync(0)
  expect(h.state().inTurn).toBe(true)
  expect(h.source.start).not.toHaveBeenCalled()
  expect(h.element.play).not.toHaveBeenCalled()
  if (complete) h.network.enqueue(warning.slice(prefix.length))
  h.network.close()
  await response
  expect(h.fetcher).toHaveBeenCalledTimes(3)
  expect(JSON.parse(String(h.fetcher.mock.calls[2][1].body)).transport).toBe('rest')
  expect(h.source.start).toHaveBeenCalledTimes(Number(complete))
  expect(h.player.playing).toBe(complete)
  if (complete) h.source.onended!()
  else expect(h.turn.reply).toHaveBeenLastCalledWith(expect.objectContaining({
    caption_text: coachLanguage('hi-IN').textOnly + ' ' + answer.speech_text,
  }))
  expect(h.state().inTurn).toBe(false)
})
