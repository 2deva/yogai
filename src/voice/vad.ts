import { audioConstraints } from './echoDefense'
export async function createVad(
  context: AudioContext,
  onStart: () => void,
  onEnd: (audio: Blob) => void,
  onVADMisfire: () => void,
) {
  const { MicVAD, utils } = await import('@ricky0123/vad-web')
  const vad = await MicVAD.new({
    startOnLoad: false,
    audioContext: context,
    model: 'v5',
    baseAssetPath: '/models/vad/',
    onnxWASMBasePath: '/models/vad/',
    getStream: () =>
      navigator.mediaDevices.getUserMedia({ audio: audioConstraints }),
    onVADMisfire,
    onSpeechStart: onStart,
    onSpeechEnd: (samples) =>
      onEnd(
        new Blob([utils.encodeWAV(samples.slice(0, 480000))], {
          type: 'audio/wav',
        }),
      ),
  })
  await vad.start()
  return vad
}
