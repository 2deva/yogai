export async function createVad(
  context: AudioContext,
  stream: MediaStream,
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
    // Pause detection during speech without asking for a new mic after
    // every cue. The hook stops all tracks when muted or unmounted.
    getStream: async () => stream,
    pauseStream: async () => {
      for (const track of stream.getAudioTracks()) track.enabled = false
    },
    resumeStream: async () => {
      for (const track of stream.getAudioTracks()) track.enabled = true
      return stream
    },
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
