import { maskOutsideFrame, smooth, visible, type Point } from '../engine/poseEvaluator'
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
  onFrame: (raw: Point[], world: Point[], now: number) => void,
  visibleFrame: (frame: Point[]) => Point[] = maskOutsideFrame,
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
      // A cover crop can hide a joint even while it is inside the sensor.
      // Mask in the visible viewport before smoothing either skeleton.
      raw = smooth(raw, visibleFrame(result.landmarks[0] ?? []))
      // A hidden joint's 3D estimate must not bleed into its first valid frame.
      const currentWorld = (result.worldLandmarks[0] ?? []).map((p, i) =>
        visible(raw[i]) ? p : { ...p, visibility: 0 },
      )
      world = smooth(world, currentWorld)
      onFrame(raw, world, now)
    }
    id = requestAnimationFrame(draw)
  }
  id = requestAnimationFrame(draw)
  return () => {
    cancelAnimationFrame(id)
    landmarker.close()
  }
}
