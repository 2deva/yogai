import type { DocumentLanguage } from '../engine/noteTypes'

export type ClipPurpose = 'comfort' | 'routine'
export type Dictation = { text: string; language_code: DocumentLanguage | 'auto' }

// Stop the tracks synchronously on navigation, even if the recorder is still
// preparing its final chunk. A late microphone grant must also be released.
export async function recordClip(signal: AbortSignal, ready: (stop: () => void) => void) {
  signal.throwIfAborted()
  if (typeof MediaRecorder === 'undefined') throw Error('Recording unavailable')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  let timer: ReturnType<typeof setTimeout> | undefined
  let cancel: (() => void) | undefined
  let released = false
  function release() {
    if (released) return
    released = true
    clearTimeout(timer)
    stream.getTracks().forEach(track => track.stop())
  }
  try {
    signal.throwIfAborted()
    const recorder = new MediaRecorder(stream)
    const parts: Blob[] = []
    return await new Promise<Blob>((resolve, reject) => {
      function stop() {
        if (released) return
        try {
          if (recorder.state !== 'inactive') recorder.stop()
        } catch (error) {
          reject(error)
        } finally {
          release()
        }
      }
      cancel = () => {
        reject(signal.reason)
        stop()
      }
      recorder.ondataavailable = event => {
        if (event.data.size) parts.push(event.data)
      }
      recorder.onerror = () => reject(Error('Recording interrupted'))
      recorder.onstop = () => {
        if (!parts.length) reject(Error('No recording'))
        else resolve(new Blob(parts, { type: recorder.mimeType || parts[0].type }))
      }
      recorder.start()
      timer = setTimeout(stop, 15000)
      signal.addEventListener('abort', cancel, { once: true })
      ready(stop)
    })
  } finally {
    if (cancel) signal.removeEventListener('abort', cancel)
    release()
  }
}

export async function dictateClip(clip: Blob, purpose: ClipPurpose, signal: AbortSignal): Promise<Dictation> {
  signal.throwIfAborted()
  const form = new FormData()
  const extension = clip.type.includes('mp4') ? 'm4a' : clip.type.includes('ogg') ? 'ogg' : 'webm'
  form.set('file', clip, 'voice.' + extension)
  form.set('purpose', purpose)
  form.set('language_code', 'auto')
  const response = await fetch('/api/dictate', {
    method: 'POST', body: form, signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
  })
  if (!response.ok) throw Error('Speech unavailable')
  const result = await response.json()
  if (result?.offline || typeof result?.text !== 'string' || !result.text.trim()) throw Error('No speech')
  return { text: result.text.trim(), language_code: result.language_code ?? 'auto' }
}
