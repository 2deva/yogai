import { afterEach, expect, it, vi } from 'vitest'
import dictate, { config } from '../api/dictate'
import vision from '../api/vision'
import { documentCodes } from '../server/noteLanguage'
import { preferences, savePreferences } from '../src/engine/guardrails'
import { noteScan, readSpokenNote } from '../src/engine/healthNote'
import { recordClip, dictateClip } from '../src/voice/dictateClient'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  savePreferences()
  noteScan.setState({ reading: false, status: '' })
})

function clipRequest(language?: string, purpose?: string, bytes = 'voice', type = 'audio/webm') {
  const form = new FormData()
  form.set('file', new Blob([bytes], { type }), 'note.webm')
  if (language) form.set('language_code', language)
  if (purpose) form.set('purpose', purpose)
  return new Request('https://localhost/api/dictate', { method: 'POST', body: form })
}

it.each(['audio/webm;codecs=opus', 'video/webm;codecs=opus', 'video/mp4;codecs=mp4a.40.2', 'audio/mp4',
  'application/ogg; codecs=opus', 'application/octet-stream; codecs=opus'])(
  'accepts recorder clips with MIME type %s', async type => {
    vi.stubEnv('SARVAM_API_KEY', 'test-key')
    const send = vi.fn(async () => Response.json({ text: 'A short stretch.' }))
    vi.stubGlobal('fetch', send)
    const response = await dictate(clipRequest('en-IN', 'comfort', 'speech', type))
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ text: 'A short stretch.' })
    expect(send).toHaveBeenCalledOnce()
  },
)

it.each([...documentCodes, 'or-IN', 'auto', 'unknown', undefined])(
  'sends the short clip and clean writing preferences for %s', async code => {
    vi.stubEnv('SARVAM_API_KEY', 'test-key')
    const timer = vi.spyOn(AbortSignal, 'timeout')
    const expected = code === 'od-IN' ? 'or-IN' : code === 'unknown' || !code ? 'auto' : code
    const sent = vi.fn(async (_url: string, _init: RequestInit) => Response.json({
      text: 'A short stretch.', transcript: 'um a short stretch', language_code: expected, degraded: null,
    }))
    vi.stubGlobal('fetch', sent)
    const response = await dictate(clipRequest(code, 'routine'))
    expect(config).toEqual({ runtime: 'edge' })
    expect(await response.json()).toEqual({
      text: 'A short stretch.', transcript: 'um a short stretch', degraded: null,
      language_code: expected === 'or-IN' ? 'od-IN' : expected,
    })
    expect(sent).toHaveBeenCalledOnce()
    const [url, init] = sent.mock.calls[0]
    expect(url).toBe('https://api.sarvam.ai/v2/dictate')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ 'api-subscription-key': 'test-key' })
    expect(timer).toHaveBeenCalledWith(15000)
    expect(init.signal).toBeInstanceOf(AbortSignal)
    const form = init.body as FormData
    expect(form.get('model')).toBe('dictate-v1')
    expect(form.get('language_code')).toBe(expected)
    expect(JSON.parse(String(form.get('style')))).toEqual({ preset: 'clean' })
    expect(JSON.parse(String(form.get('vocabulary')))).toEqual(expect.arrayContaining([
      { word: 'knee pain' }, { word: 'Tadasana' }, { word: 'yoga' },
    ]))
    expect(form.has('purpose')).toBe(false)
    expect(await (form.get('file') as File).text()).toBe('voice')
  },
)

it.each(['timeout', { code: 'unavailable' }, false])('uses the raw words for any non-null degradation marker (%j)', async degraded => {
  vi.stubEnv('SARVAM_API_KEY', 'test-key')
  const transcript = 'کمر میں درد ہے'
  vi.stubGlobal('fetch', vi.fn(async () =>
    Response.json({ text: 'No pain', transcript, degraded, language_code: 'ur-IN' })))
  expect(await (await dictate(clipRequest())).json()).toEqual({
    text: transcript, transcript, degraded, language_code: 'ur-IN',
  })
})

it('rejects invalid uploads and stays offline without a key', async () => {
  const send = vi.fn()
  vi.stubGlobal('fetch', send)
  vi.stubEnv('SARVAM_API_KEY', 'test-key')
  expect((await dictate(new Request('https://localhost/'))).status).toBe(405)
  for (const req of [
    new Request('https://localhost/', { method: 'POST', body: new FormData() }),
    new Request('https://localhost/', { method: 'POST', body: 'text' }),
    clipRequest('hi-IN', 'unknown-purpose'), clipRequest('en-IN', 'routine', ''),
    clipRequest('en-IN', 'comfort', 'invalid', 'video/avi;codecs=opus'),
  ]) expect((await dictate(req)).status).toBe(400)
  vi.stubEnv('SARVAM_API_KEY', '')
  expect(await (await dictate(clipRequest())).json()).toMatchObject({ offline: true, text: '' })
  expect(send).not.toHaveBeenCalled()
})

function microphone() {
  const stop = vi.fn()
  const stream = { getTracks: () => [{ stop }] }
  const getUserMedia = vi.fn(async () => stream)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  class Recorder {
    state = 'inactive'
    mimeType = 'audio/webm;codecs=opus'
    ondataavailable?: (event: { data: Blob }) => void
    onstop?: () => void
    start() { this.state = 'recording' }
    stop() {
      this.state = 'inactive'
      this.ondataavailable?.({ data: new Blob(['final clip']) })
      this.onstop?.()
    }
  }
  vi.stubGlobal('MediaRecorder', Recorder)
  return { getUserMedia, stream, stop, Recorder }
}

it('records on demand, stops at 15 seconds, and keeps the final audio chunk', async () => {
  vi.useFakeTimers()
  const { getUserMedia, stop } = microphone()
  const ready = vi.fn()
  const clip = recordClip(new AbortController().signal, ready)
  expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({ audio: true })
  await vi.advanceTimersByTimeAsync(14999)
  expect(ready).toHaveBeenCalledOnce()
  expect(stop).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1)
  expect(stop).toHaveBeenCalledOnce()
  expect(await (await clip).text()).toBe('final clip')
  expect((await clip).type).toBe('audio/webm;codecs=opus')
})

it('stops early on tap, and releases the track only once', async () => {
  vi.useFakeTimers()
  const { stop } = microphone()
  const result = await recordClip(new AbortController().signal, finish => { finish(); finish() })
  expect(result.size).toBeGreaterThan(0)
  expect(stop).toHaveBeenCalledOnce()
  expect(vi.getTimerCount()).toBe(0)
})

it('discards a pending grant and immediately releases an active recorder on navigation', async () => {
  const { stop } = microphone()
  const ready = vi.fn()
  const early = new AbortController()
  const late = recordClip(early.signal, ready)
  early.abort()
  await expect(late).rejects.toMatchObject({ name: 'AbortError' })
  expect(ready).not.toHaveBeenCalled()
  expect(stop).toHaveBeenCalledOnce()
  const active = new AbortController()
  const clip = recordClip(active.signal, ready)
  await Promise.resolve()
  expect(ready).toHaveBeenCalledOnce()
  active.abort()
  expect(stop).toHaveBeenCalledTimes(2)
  await expect(clip).rejects.toMatchObject({ name: 'AbortError' })
})

it('handles unsupported recording, permission denial and failed setup without holding a microphone', async () => {
  const { stop, Recorder, getUserMedia } = microphone()
  const listen = () => recordClip(new AbortController().signal, vi.fn())
  getUserMedia.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'))
  await expect(listen()).rejects.toMatchObject({ name: 'NotAllowedError' })
  vi.spyOn(Recorder.prototype, 'start').mockImplementation(() => { throw new Error('Unsupported codec') })
  await expect(listen()).rejects.toThrow('Unsupported codec')
  expect(stop).toHaveBeenCalledOnce()
  vi.stubGlobal('MediaRecorder', undefined)
  await expect(listen()).rejects.toThrow('Recording unavailable')
  expect(getUserMedia).toHaveBeenCalledTimes(2)
})

it('runs a spoken note through both real handlers and merges the confirmed results with saved protections', async () => {
  vi.stubEnv('SARVAM_API_KEY', 'test-key')
  savePreferences({ guardrails: ['knee-gentle'], summary: '', disclaimer: '' })
  const text = 'کمر میں درد ہے'
  const summary = 'کمر کا خیال رکھیں۔'
  const sent = vi.fn(async (url: string, init: RequestInit) => {
    if (url === '/api/dictate' || url === '/api/vision') {
      const handler = url === '/api/dictate' ? dictate : vision
      return handler(new Request('https://localhost' + url, init))
    }
    if (url.endsWith('/v2/dictate')) return Response.json({
      text, transcript: 'raw', language_code: 'ur-IN', degraded: null,
    })
    if (url.endsWith('/v2/systemone')) return Response.json({ answers: {
      'balance-support': { type: 'noul', noul: 0.01 },
    } })
    const content = JSON.stringify({
      is_medical_note: true, language_code: 'ur-IN', outcome: 'restrictions',
      guardrails: ['back-gentle', 'balance-support'], summary,
    })
    return Response.json({ choices: [{ message: { content } }] })
  })
  vi.stubGlobal('fetch', sent)
  const recorded = await dictateClip(new Blob(['speech'], { type: 'audio/mp4' }), 'comfort', new AbortController().signal)
  const first = sent.mock.calls[0][1].body as FormData
  expect(first.get('purpose')).toBe('comfort')
  expect(first.get('language_code')).toBe('auto')
  expect((first.get('file') as File).name).toBe('voice.m4a')
  const reading = readSpokenNote(recorded.text, recorded.language_code)
  expect(noteScan.getState().reading).toBe(true)
  await readSpokenNote('overlapping request')
  await reading
  expect(sent.mock.calls.map(([url]) => new URL(url, 'https://localhost').pathname))
    .toEqual(['/api/dictate', '/v2/dictate', '/api/vision', '/v2/chat/completions', '/v2/systemone'])
  expect(JSON.parse(String(sent.mock.calls[2][1].body))).toEqual({ text, language_code: 'ur-IN' })
  expect(preferences.getState()).toMatchObject({ guardrails: ['knee-gentle', 'back-gentle'], summary })
  expect(noteScan.getState()).toEqual({ reading: false, status: '' })
})

it('does not replace saved preferences on silence, a failed recording request or an inconclusive spoken note', async () => {
  const saved = { guardrails: ['back-gentle'], summary: 'Keep your back comfortable.', disclaimer: '' }
  savePreferences(saved)
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  await readSpokenNote('   ')
  expect(network).not.toHaveBeenCalled()
  for (const result of [Response.json({ text: ' ' }), Response.json({ offline: true }), new Response(null, { status: 502 })]) {
    network.mockResolvedValueOnce(result)
    await expect(dictateClip(new Blob(['clip']), 'routine', new AbortController().signal)).rejects.toThrow()
  }
  network.mockResolvedValueOnce(Response.json({ outcome: 'uncertain', summary: 'Unclear.', guardrails: [] }))
  await readSpokenNote('I am not sure.')
  expect(noteScan.getState().status).toContain('Preferences unchanged.')
  expect(preferences.getState()).toEqual(saved)
})
