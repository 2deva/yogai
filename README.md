# YOGAI — Real-time hands-free multilingual AI yoga coach powered by Sarvam AI

**Live demo:** https://yogai-omega.vercel.app

Start seated at your desk with **Try seated coaching**. YOGAI demonstrates each pose, checks your posture through your webcam and guides you aloud in 11 languages. You can ask questions mid-pose in English, Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Gujarati, Marathi, Punjabi or Odia.

## 3-Minute Judge Demo

Open the live demo on a laptop and stay seated for the whole session. Times are approximate. Follow the on-screen cues and ask each question when the mic shows **Listening…**. The coach detects your language automatically.

| Time | What to try |
|---|---|
| 0:00–0:25 | **Try the sample note.** Under **Adapt yoga to your comfort**, select **Try a sample**. The Hindi note says to keep hands at or below shoulder height. Look for that restriction and the standing pose swap **Raised Arms → Five-Pointed Star**. |
| 0:25–0:50 | Select **Start adapted seated practice**. Allow camera and microphone access. Sit upright with your head, shoulders, elbows and hands in view. |
| 0:50–1:15 | **Ask why.** In Seated Side Stretch, notice the instructor’s hands resting on the thighs. Ask **“आसन क्यों बदला?”** (“Why did the pose change?”). The coach can explain how the shoulder restriction changed this pose. |
| 1:15–1:35 | **Try a camera correction.** On either side of the stretch, sit upright for a few seconds while the timer runs. Look for the dashed guide. Keep your hands on your thighs, lean gently toward the indicated side and hold steady as the guide fades. |
| 1:35–1:55 | While the correction guide is visible, ask **“Am I doing the pose correctly?”** The coach answers from what the camera sees. |
| 1:55–2:30 | **Switch to Telugu** during a hold by asking **“ఎంత సమయం?”** (“How much time is left?”). Listen for the remaining time in Telugu. You can also switch languages manually during practice. |
| 2:30–3:00 | Let the routine finish or select **End session**. Review **Practice time**, **Upper-body alignment**, **Corrections fixed** and the recommended next flow. |

## Make the practice your own

- **Speak a note** to describe movements you want to avoid, or choose **Upload a note** for a PDF or photo. Tap again to finish speaking early. The microphone stops after 15 seconds. Both kinds of note go through the same comfort checks. Review the adjustments before starting. Unclear notes leave your saved preferences in place. In all 23 note languages, a stated restriction is kept even if the same note also negates a separate symptom or movement.
- **Create your own routine** is just above **Guided flows**. Type a request such as “A 5-minute seated break with no overhead reaches” or tap the microphone to say it. Choose **Create routine** to review the sequence and timing. Requested minutes are rounded to a whole minute from 1 to 15. Each pose is used once or twice, and holds stay between 5 and 60 seconds. The routine adds suitable poses within your comfort restrictions when needed so active practice matches your requested minutes as closely as possible. If a generated routine goal asks for a movement your comfort settings protect, it is replaced with neutral reviewed wording. The preview shows the actual time, and guidance and transitions add a little more. **Start routine** opens that sequence. Comfort adjustments from the request apply to that routine. Saved preferences stay in place. If the planner is unavailable, a simple routine is still offered.
- **Speak naturally during practice.** The coach checks familiar commands on the device first. It can also recognise requests that mix languages, such as “konchem sepu break ivvu” to pause. Questions, discomfort reports and negated requests should leave the controls alone. Automatic posture cues never wait for this extra check.
│   ├── home-translations/ # Bundled Home translations for 22 languages
- **Recap** opens in your session language. Use the language menu below the buttons to read it in any of 23 languages. Your measurements stay the same. **Share / Save card** uses the selected text. If translation is unavailable, you can still read and save the recap with the wording available on your device.

Voice coaching and routine descriptions support the 11 languages above. The Home screen, notes, short recordings and recap translations support all 23 languages, including Assamese, Bodo, Dogri, Konkani, Kashmiri, Maithili, Manipuri, Nepali, Sanskrit, Santali, Sindhi and Urdu.

## What it does

- **9 guided flows and 13 individual poses.** Stay seated for One-Minute Desk Reset, Desk & Seated Calm or Gentle Evening Unwind. Standing Balance Basics builds from Mountain through Five-Pointed Star to Tree. Other standing choices include Beginner Standing Surya, Morning Energizer, Balance & Strength, Strength & Mobility and Full 10-Asana Flow. When a guided flow is adapted, its card describes the comfort adjustment, such as “Shallower knee bends”.
- **On-device posture tracking.** MediaPipe Pose Landmarker runs in the browser. Checks use 3D landmarks when available and fall back to the image for individual missing joints. A laptop camera can check seated poses without seeing your legs. When the camera crops out the lower body, a seated lean gets credit only with evidence that does not change with camera distance. Namaste needs both hands in view to verify the palm position.
- **Practice view.** The mirror shows a dashed target for a correction. A dot marks the end of a stick, a ring marks a hand or foot position, and a reference line shows a limit or upright posture. The marks fade as you adjust. The on-screen guide follows the same correction as the voice and captions. If a direction cannot be drawn, a ring marks that same body part instead of pointing at a different limb. On a portrait phone, tap the instructor to enlarge or shrink the demonstration.
- **Timed coaching.** Each asana moves through Enter, Align, Hold and Release. Single poses have 15–25 seconds of practice per side. Guided flows can vary the hold times, with longer breathing in Gentle Evening Unwind. A correction must persist for 1.5 seconds before the coach speaks it. The countdown pauses during questions and when the camera loses the required landmarks.
- **Personalized guidance.** During live practice, YOGAI can request one short remark from Sarvam 105B each time you enter a pose or side. It sends the current practice context, including timing, form observations and comfort settings. The coach can offer a gentler option, acknowledge an adjustment or preview the next pose. If the audio is late or the moment has passed, the regular guidance continues. Remarks cannot change the session.
- **Hands-free conversation.** Auto-detect follows the language of your latest supported question. Selecting a language in practice keeps guidance in that language. Timing questions and common commands are handled locally after transcription. For open questions, Sarvam 105B receives the current pose, timing, comfort settings and last instruction, up to three recent exchanges, four form observations or recoveries, and totals from the last three saved sessions. Camera frames and landmarks stay on your device. A nine-second limit covers transcription through reply audio startup. A localized caption remains available if speech fails.
- **Comfort preferences.** Uploads use automatic document language detection. The built-in sample uses Hindi. Shoulder comfort replaces Raised Arms with Five-Pointed Star. Modified poses use illustrations that match the low-arm spoken setup. Balance support replaces Tree with Mountain, so there are no single-leg balance holds. Knee protection replaces Tree with Mountain in guided flows, custom routines and single poses, and swaps other deep knee bends for gentler poses. Back preferences allow shallower bends. **Clear** on Home restores the original poses and cues. These adjustments are for comfort only and do not provide medical advice.
- **Practice recap.** The recap and share card show completed poses, elapsed practice time, measured alignment, aligned hold time and stable corrections fixed. Upper-body observations are labelled separately from full-body and mixed observations. The last ten live sessions with recorded practice time are stored on this device. Expand **Recent sessions** on Home for the latest three.

## Sarvam AI models

| Product | Where | Role |
|---|---|---|
| **Saaras v4** (`saaras:v4`) | `api/stt.ts` | Multilingual speech-to-text with auto language detection (`language_code=unknown`) and Sanskrit asana names as keyterms |
| **Sarvam 105B** (`sarvam-105b-conversations`) | `api/coach.ts`, `server/sarvam.ts` | Generates short coaching remarks from live practice context and answers follow-up questions using confirmed adjustments and recent session summaries |
| **Bulbul v4** (`bulbul:v4-pro`, `bulbul:v4-flash`) | `api/tts.ts`, `public/audio/cues/` | Pose guidance, corrections, conversation and recap in all 11 languages. The player reuses bundled audio and preloads upcoming speech. Planned guidance uses 0.9× pace. Corrections and live answers keep the normal pace. |
| **Document AI** (`sarvam-vision-v1`) | `api/vision.ts` | Reads PDFs and photos. Uploaded and spoken notes then use the same checks for exercise restrictions. |
| **Prism** (`sarvam-prism`) | `api/vision.ts`, `api/coach.ts`, `api/plan.ts` | Checks evidence for comfort adjustments and recognises less familiar voice commands. |
| **Dictate** (`dictate-v1`) | `api/dictate.ts` | Turns a short recording into a note or routine request. Uses the raw transcript if the cleaned text is unavailable. |
| **Token Factory** (`gemma4`) | `api/plan.ts` | Suggests a routine. The server checks each pose against the allowed list and your comfort preferences, and replaces a goal that conflicts with those preferences. |
| **Translation** (`mayura:v1`, `sarvam-translate:v1`) | `api/translate.ts` | Translates the Home screen, the recap and the share card. Home uses pre-translated bundles and falls back to live translation when the source text changes. The language pair determines which model handles it. |

## Local setup

Requires Node 22.12+ or Node 24.

```bash
npm install
npm run dev
```

Open the printed localhost URL. Camera and microphone need localhost or HTTPS.

The Sarvam endpoints in `api/` are Vercel functions and read a server-only `SARVAM_API_KEY` (create one at https://indus.sarvam.ai). To run them locally:

```bash
npx vercel dev
```

Set `SARVAM_API_KEY` in `.env.local` for these functions. Without a key, the routine planner uses local rules, the recap keeps its original text, and posture tracking, timers and the demo still work.

Run the checks locally. There are 2,410 automated tests. The tests use simulated service responses and do not require a key.

```bash
npm run typecheck
npm test
npm run build
```

## How to use

1. Choose **Try seated coaching** for Desk & Seated Calm, or select another flow or a single pose. Allow camera and microphone access when prompted.
2. Show your head, both shoulders and either both hips or two visible elbows or wrists. Practice starts when framing is stable. For standing leg checks, include your knees and ankles. **Try demo** and `?demo=1` open the same seated preview without requesting camera or microphone access. Enable spoken guidance if prompted.
3. Tap the microphone or press Space to toggle it or interrupt the coach.
4. Touch the opposite shoulder for about 700 ms to interrupt playback.
5. Use **End session** for the recap. Browser Back from practice or recap returns to Home and stops any remaining audio or capture.

Refreshing `#session` or returning with Forward opens a guided preview without requesting camera or microphone access. A refresh on `#recap` keeps the displayed totals in the current history entry. Previous preview links still work with `?screen=session`, `?demo=1`, `?screen=calibration`, and `?screen=recap`.

## Replacing instructor clips

Use the existing slug for both the MP4 and JPG in `public/poses/`. Each video should start and end on the same neutral frame for its standing or seated group. Set the entry, hold, release and duration times in seconds in `src/poseTimings.ts`. Choose matching frames at the two ends of the breathing loop. The player repeats only that interval for the live hold and preloads the next different pose.

Update the asset metadata in `public/poses/manifest.json`. For each bilateral pose, check the unflipped hold frame against `activeScreenSide` in `src/catalog.ts` and the recorded directions in `tests/geometry.test.ts`. The field identifies the screen side of the lean, front knee or lifted leg.

## Project structure

```
yogai/
├── api/                  # Vercel Edge functions
│   ├── stt.ts            # Saaras v4 speech-to-text
│   ├── coach.ts          # Sarvam 105B coaching replies
│   ├── tts.ts            # Bulbul v4 text-to-speech
│   ├── vision.ts         # Uploaded and spoken comfort notes
│   ├── dictate.ts        # Short voice recordings on Home
│   ├── plan.ts           # Custom routines and pose validation
│   └── translate.ts      # Home screen and recap translation
├── server/               # Shared Sarvam client and Document AI markdown reader
├── public/
│   ├── poses/            # Full-length demonstrations and posters
│   ├── audio/cues/       # Native cue text and available pre-generated audio
│   └── models/           # On-device MediaPipe Pose and Silero VAD models
├── src/
│   ├── home-translations/ # Bundled Home screen translations for 22 languages
│   ├── engine/            # Pose evaluation, mirror math, session state machine, coaching arc, guardrails
│   ├── vision/            # MediaPipe Pose Landmarker setup
│   ├── voice/             # VAD, echo defense, cue playback, voice session
│   ├── Camera.tsx         # Camera capture, framing and skeleton overlay
│   ├── Home.tsx           # Home screen and flow selection
│   ├── catalog.ts         # Asana catalog, flows and languages
│   └── main.tsx           # App shell and practice screen
├── tests/                # Vitest unit tests
├── vercel.json
└── vite.config.ts
```
