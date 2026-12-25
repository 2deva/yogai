import { smooth, type Point } from '../engine/poseEvaluator'
export async function loadPose() {
  const { FilesetResolver, PoseLandmarker } =
    await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.forVisionTasks('/models/mediapipe/wasm')
  for (const model of ['lite', 'full'])
    for (const delegate of ['GPU', 'CPU'] as const) {
      try {
        return await PoseLandmarker.createFromOptions(files, {
          runningMode: 'VIDEO',
          numPoses: 1,
          baseOptions: {
            delegate,
            modelAssetPath:
              '/models/mediapipe/pose_landmarker_' + model + '.task',
          },
        })
      } catch {
        /* Try the next local configuration. */
      }
    }
  throw Error('Pose tracking unavailable')
}
export function track(
  video: HTMLVideoElement,
  landmarker: Awaited<ReturnType<typeof loadPose>>,
  onFrame: (raw: Point[], aspect: Point[], world: Point[], now: number) => void,
) {
  const interval = 1000 / (matchMedia('(pointer:coarse)').matches ? 12 : 18)
  let last = -Infinity,
    id = 0,
    raw: Point[] = [],
    world: Point[] = [],
    time = -1
  function draw(now: number) {
    if (
      video.readyState >= 2 &&
      now - last >= interval &&
      time !== video.currentTime
    ) {
      last = now
      time = video.currentTime
      const result = landmarker.detectForVideo(video, now)
      raw = smooth(raw, result.landmarks[0] ?? [])
      world = smooth(world, result.worldLandmarks[0] ?? [])
      onFrame(
        raw,
        raw.map((p) => ({
          ...p,
          x: (p.x * video.videoWidth) / video.videoHeight,
        })),
        world,
        now,
      )
    }
    id = requestAnimationFrame(draw)
  }
  id = requestAnimationFrame(draw)
  return () => {
    cancelAnimationFrame(id)
    landmarker.close()
  }
}
