const MP3 = 'audio/mpeg'
const STALL_MS = 3000
const MAX_RECORDING_BYTES = 4 * 1024 * 1024

// The first MPEG Layer III frame can declare the recording's byte count.
// Xing/Info excludes the preceding ID3 tag. Even a clean HTTP response
// and a successful decode can be a prefix of this recording.
function recordingLength(bytes: ArrayBuffer) {
  const data = new DataView(bytes)
  if (bytes.byteLength < 10) return
  let frame = 0
  if (data.getUint32(0) >>> 8 === 0x494433) { // ID3, four synchsafe size bytes
    for (let i = 6; i < 10; i++) frame = frame * 128 + (data.getUint8(i) & 0x7f)
    frame += 10
  }
  if (frame + 4 > bytes.byteLength) return
  const header = data.getUint16(frame)
  if ((header & 0xffe6) !== 0xffe2) return
  const mono = (data.getUint8(frame + 3) >> 6) === 3
  const mpeg1 = (header & 0x18) === 0x18
  const sideInfo = mpeg1 ? (mono ? 17 : 32) : (mono ? 9 : 17)
  const tag = frame + 4 + (header & 1 ? 0 : 2) + sideInfo
  if (tag + 16 > bytes.byteLength) return
  const marker = data.getUint32(tag)
  if (marker !== 0x58696e67 && marker !== 0x496e666f) return // Xing or Info
  const flags = data.getUint32(tag + 4)
  if (flags & 2) return frame + data.getUint32(tag + (flags & 1 ? 12 : 8))
}

// The REST endpoint returns an independently framed JSON audio envelope.
// For a stream, Content-Length can describe a cached prefix. It can veto
// completion but cannot prove it without a length in the recording itself.
export function completeMp3(bytes: ArrayBuffer, transport: Headers | 'json') {
  const length = transport === 'json' ? null : transport.get('content-length')
  if (!bytes.byteLength || (length !== null && Number(length) !== bytes.byteLength)) return false
  const expected = recordingLength(bytes)
  return expected === undefined ? transport === 'json' : expected === bytes.byteLength
}

export function supportsMp3Stream() {
  return typeof Audio !== 'undefined' && typeof MediaSource !== 'undefined' &&
    typeof URL.createObjectURL === 'function' && MediaSource.isTypeSupported?.(MP3)
}

export type PlayingStream = {
  stop: () => void
  done: Promise<{ completed: boolean; position: number; recording?: ArrayBuffer }>
}

// Resolve only once the browser has actually started output. Before that
// point a decoder failure can still fall back within the startup deadline.
export function startMp3(body: ReadableStream<Uint8Array>, signal: AbortSignal, headers = new Headers()): Promise<PlayingStream> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const audio = new Audio()
    const media = new MediaSource()
    const url = URL.createObjectURL(media)
    const reader = body.getReader()
    let source: SourceBuffer | undefined
    let started = false
    let closed = false
    const chunks: Uint8Array[] = []
    let received = 0
    let recording: ArrayBuffer | undefined
    let lastPosition = 0
    let progressed = performance.now()
    // A pending play() can stall too. Leave time for buffered recovery
    // inside the existing startup budget, then monitor the actual playhead.
    const watchdog = setInterval(() => {
      const now = performance.now()
      if (audio.currentTime > lastPosition) {
        lastPosition = audio.currentTime
        progressed = now
      } else if (now - progressed >= STALL_MS) stop()
    }, 250)
    let finish!: (result: Awaited<PlayingStream['done']>) => void
    const done: PlayingStream['done'] = new Promise(resolve => { finish = resolve })

    function close(completed: boolean) {
      if (closed) return
      closed = true
      clearInterval(watchdog)
      const position = Math.max(lastPosition, audio.currentTime)
      signal.removeEventListener('abort', stop)
      audio.onended = audio.onerror = null
      media.removeEventListener('sourceopen', open)
      if (source) source.onupdateend = source.onerror = null
      void reader.cancel().catch(() => {})
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
      // Some devices advance the playhead before play() settles. Only a
      // failure before any output may start another synthesis.
      if (!started && !(position > 0)) return reject(signal.reason ?? Error('MP3 playback unavailable'))
      if (!started) resolve({ stop, done })
      finish({ completed: completed && !!recording, position, recording })
    }
    function stop() { close(false) }

    // SourceBuffer accepts the next chunk only after the prior append
    // finishes. Pull one chunk at a time to preserve network backpressure.
    async function append() {
      try {
        const { value, done } = await reader.read()
        if (closed || !source) return
        if (done) {
          const bytes = new Uint8Array(received)
          let offset = 0
          for (const chunk of chunks) {
            bytes.set(chunk, offset)
            offset += chunk.byteLength
          }
          chunks.length = 0
          if (completeMp3(bytes.buffer, headers)) recording = bytes.buffer
          media.endOfStream()
        } else {
          received += value.byteLength
          if (received > MAX_RECORDING_BYTES) return stop()
          const chunk = new Uint8Array(value)
          chunks.push(chunk)
          source.appendBuffer(chunk)
        }
      } catch {
        stop()
      }
    }
    function open() {
      try {
        source = media.addSourceBuffer(MP3)
        source.onupdateend = append
        source.onerror = stop
        void append()
      } catch {
        stop()
      }
    }
    signal.addEventListener('abort', stop, { once: true })
    media.addEventListener('sourceopen', open, { once: true })
    audio.onerror = stop
    audio.onended = () => close(Number.isFinite(audio.duration) && audio.duration > 0 &&
      audio.currentTime + 0.1 >= audio.duration)
    try {
      audio.src = url
      void audio.play().then(() => {
        if (closed) return
        started = true
        resolve({ stop, done })
      }, stop)
    } catch {
      stop()
    }
  })
}
