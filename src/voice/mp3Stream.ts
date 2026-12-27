const MP3 = 'audio/mpeg'
const STALL_MS = 3000

// A clean HTTP end can still be a decodable prefix. Use a conservative
// lower bound (six words per second) for speech in any coaching language.
export function plausibleSpeech(text: string, seconds: number) {
  return Number.isFinite(seconds) && seconds >= Math.max(0.4, text.trim().split(/\s+/u).length / 6)
}

export function supportsMp3Stream() {
  return typeof Audio !== 'undefined' && typeof MediaSource !== 'undefined' &&
    typeof URL.createObjectURL === 'function' && MediaSource.isTypeSupported?.(MP3)
}

export type PlayingStream = {
  stop: () => void
  done: Promise<{ completed: boolean; position: number }>
}

// Resolve only once the browser has actually started output. Before that
// point a decoder failure can still fall back within the startup deadline.
export function startMp3(body: ReadableStream<Uint8Array>, signal: AbortSignal): Promise<PlayingStream> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const audio = new Audio()
    const media = new MediaSource()
    const url = URL.createObjectURL(media)
    const reader = body.getReader()
    let source: SourceBuffer | undefined
    let started = false
    let closed = false
    let eof = false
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
    let finish!: (result: { completed: boolean; position: number }) => void
    const done: PlayingStream['done'] = new Promise(resolve => { finish = resolve })

    function close(completed: boolean) {
      if (closed) return
      closed = true
      clearInterval(watchdog)
      const position = audio.currentTime
      signal.removeEventListener('abort', stop)
      audio.onended = audio.onerror = null
      media.removeEventListener('sourceopen', open)
      if (source) source.onupdateend = source.onerror = null
      void reader.cancel().catch(() => {})
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
      if (started) finish({ completed, position })
      else reject(signal.reason ?? Error('MP3 playback unavailable'))
    }
    function stop() { close(false) }

    // SourceBuffer accepts the next chunk only after the prior append
    // finishes. Pull one chunk at a time to preserve network backpressure.
    async function append() {
      try {
        const { value, done } = await reader.read()
        if (closed || !source) return
        if (done) {
          eof = true
          media.endOfStream()
        } else source.appendBuffer(new Uint8Array(value))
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
    audio.onended = () => close(eof &&
      (!Number.isFinite(audio.duration) || audio.currentTime + 0.1 >= audio.duration))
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
