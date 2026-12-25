import { requestPracticeMedia } from '../src/practiceMedia'
import { afterEach, expect, it, vi } from 'vitest'
import type { RealTimeVADOptions } from '@ricky0123/vad-web'
import { requestMicrophone } from '../src/voice/useVoice'
import { createVad } from '../src/voice/vad'

const model = vi.hoisted(() => ({
  start: vi.fn(),
  create: vi.fn<(options: RealTimeVADOptions) => Promise<{ start: () => void }>>(),
}))
vi.mock('@ricky0123/vad-web', () => ({ MicVAD: { new: model.create }, utils: {} }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('requests only audio and treats denied permission as an optional input', async () => {
  const getUserMedia = vi.fn().mockRejectedValue(new Error('Permission denied'))
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  const pending = requestMicrophone()
  expect(getUserMedia).toHaveBeenCalledWith({
    audio: expect.objectContaining({ echoCancellation: true }),
  })
  await expect(pending).resolves.toBeNull()
})

it('hands the initial stream to VAD and resumes it after a cue without another prompt', async () => {
  const track = { enabled: true }
  const stream = { getAudioTracks: () => [track] } as unknown as MediaStream
  const getUserMedia = vi.fn().mockResolvedValue(stream)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  model.create.mockResolvedValue({ start: model.start })
  const mic = await requestMicrophone()
  await createVad({} as AudioContext, mic!, vi.fn(), vi.fn(), vi.fn())
  expect(model.start).toHaveBeenCalledOnce()
  const options = model.create.mock.calls[0][0]
  expect(await options.getStream()).toBe(stream)
  await options.pauseStream(stream)
  expect(track.enabled).toBe(false)
  expect(await options.resumeStream(stream)).toBe(stream)
  expect(track.enabled).toBe(true)
  expect(getUserMedia).toHaveBeenCalledOnce()
})

it('starts both prompts and unlocks audio before either permission settles', async () => {
  let allowCamera!: (stream: MediaStream) => void
  const camera = new Promise<MediaStream>(resolve => { allowCamera = resolve })
  const getUserMedia = vi.fn(({ video }: MediaStreamConstraints) =>
    video ? camera : Promise.reject(new DOMException('Denied', 'NotAllowedError')),
  )
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 800 })
  const resume = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('AudioContext', class { resume = resume })
  const live = requestPracticeMedia(false)
  expect(getUserMedia).toHaveBeenCalledTimes(2)
  expect(resume).toHaveBeenCalledOnce()
  expect(getUserMedia.mock.calls[0][0]).toMatchObject({ video: { facingMode: 'user' }, audio: false })
  await expect(live.microphone).resolves.toBeNull()
  const stream = {} as MediaStream
  allowCamera(stream)
  await expect(live.camera).resolves.toBe(stream)
})

it('unlocks preview guidance with no camera or mic prompt', () => {
  const getUserMedia = vi.fn()
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
  const resume = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('AudioContext', class { resume = resume })
  const preview = requestPracticeMedia(true)
  expect(getUserMedia).not.toHaveBeenCalled()
  expect(preview.context).toBeDefined()
  expect(resume).toHaveBeenCalledOnce()
})
