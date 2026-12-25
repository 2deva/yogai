import { requestCamera } from './Camera'
import { requestMicrophone } from './voice/useVoice'

// Run directly in the start gesture. Neither permission request waits on the
// other, and playback can be unlocked even if both permissions are denied.
export function requestPracticeMedia(preview: boolean, exit?: AbortSignal) {
  const camera = preview ? undefined : requestCamera(exit)
  const microphone = preview ? undefined : requestMicrophone()
  let context: AudioContext | undefined
  try {
    context = new AudioContext()
    void context.resume().catch(() => {})
  } catch {
    // Keep visual practice available on browsers without Web Audio.
  }
  return { camera, microphone, context }
}
