# YOGAI — Real-time hands-free multilingual AI yoga coach powered by Sarvam AI

**Live demo:** https://yogai-omega.vercel.app

YOGAI demonstrates each asana, checks your posture through your webcam, and guides you aloud in 11 languages. You can ask questions mid-pose without touching the screen.

## What it does

- **10 standing and 3 seated asanas.** Try Desk & Seated Calm or Beginner Standing Surya first. Morning Energizer, Balance & Strength and Full 10-Asana Flow are also available. The three desk poses have seated voice instructions and posture checks. Their temporary videos show standing examples, so stay seated and follow the voice cues.
- **On-device posture tracking.** MediaPipe Pose Landmarker runs in the browser. Joint angles use 3D landmarks when available and fall back to the image for individual missing joints. A laptop camera can check the seated poses without seeing your legs. Upper-body observations count toward practice time and stay separate from full-body alignment scores.
- **4-beat calm coaching arc.** Every asana moves through `Enter` → `Align` → `Hold` → `Release`, paced to its own hold time (15–25 s per side). Corrections are spoken only when the same drift stays for 1.5 s, one at a time; once you are aligned the coach switches to breath cues.
- **Hands-free voice conversation.** Ask questions or give commands such as “how much longer?” or “make it easier”. Auto-detect follows the language of your latest supported question for the rest of practice. Selecting a language keeps guidance in that language. The coach remembers recent turns for follow-ups.
- **Health Note scanner.** Upload a doctor's note or medical report and YOGAI turns it into comfort guardrails (gentle knees, gentle back, gentle shoulders, no balance holds) that adjust pose scoring and coaching. It is a comfort filter, not a medical assessment.

## Sarvam AI stack

| Product | Where | Role |
|---|---|---|
| **Saaras v4** (`saaras:v4`) | `api/stt.ts` | Multilingual speech-to-text with auto language detection (`language_code=unknown`) and Sanskrit asana names as keyterms |
| **Sarvam 105B** (`sarvam-105b-conversations`) | `api/coach.ts`, `server/sarvam.ts` | Live context-aware yoga coach with multi-turn dialogue; receives the current asana, phase, seconds held and remaining, next pose and comfort guardrails |
| **Bulbul v4** (`bulbul:v4-pro`, `bulbul:v4-flash`) | `api/tts.ts`, `public/audio/cues/` | Pose guidance, corrections, conversation and recap in all 11 languages. The player reuses bundled audio where available and preloads upcoming speech. |
| **Document AI / Sarvam Vision** (`sarvam-vision-v1`, `/doc-ai/v1`) | `api/vision.ts` | Parses doctor's notes and health reports into comfort guardrails |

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

and set `SARVAM_API_KEY` in `.env.local`. Without a key the endpoints return offline responses and the pose tracking, timers and demo still work.

Verification:

```bash
npm run typecheck
npm test
npm run build
```

## How to use

1. Choose **Start live practice**, a flow, or a single pose. Allow camera and microphone access when prompted.
2. Keep your head and shoulders in view. Practice starts automatically once your framing is stable. **Try demo** opens a camera-free guided preview without alignment scores.
3. Tap the microphone or press Space to toggle it or interrupt the coach.
4. Touch the opposite shoulder for about 700 ms to interrupt playback.
5. Use **End session** for the recap. Browser Back from practice or recap returns to Home and stops any remaining audio or capture.

Refreshing `#session` or returning with Forward opens a guided preview without requesting camera or microphone access. A refresh on `#recap` keeps the displayed totals in the current history entry. Previous preview links still work with `?screen=session`, `?demo=1`, `?screen=calibration`, and `?screen=recap`.

## Replacing instructor clips

Use the existing slug for both the MP4 and JPG in `public/poses/`. Each video should start and end on the same neutral frame for its standing or seated group. Set the entry, hold, release and duration times in seconds in `src/poseTimings.ts`. Choose matching frames at the two ends of the breathing loop. The player repeats only that interval for the live hold and preloads the next different pose.

Update the asset metadata in `public/poses/manifest.json` and remove the seated clip's `placeholderSource` when its real demonstration is ready. Verify the unmirrored direction against `activeScreenSide` in `src/catalog.ts`.

## Project structure

```
yogai/
├── api/                  # Vercel functions: stt, coach, tts, vision
│   ├── stt.ts            # Saaras v4 speech-to-text
│   ├── coach.ts          # Sarvam 105B coaching replies
│   ├── tts.ts            # Bulbul v4 text-to-speech
│   └── vision.ts         # Document AI health-note parsing
├── server/               # Shared Sarvam client and Document AI markdown reader
├── public/
│   ├── poses/            # Full-length demonstrations and posters
│   ├── audio/cues/       # Native cue text and available pre-generated audio
│   └── models/           # On-device MediaPipe Pose and Silero VAD models
├── src/
│   ├── engine/           # Pose evaluation, mirror math, session state machine, coaching arc, guardrails
│   ├── vision/           # MediaPipe Pose Landmarker setup
│   ├── voice/            # VAD, echo defense, cue playback, voice session
│   ├── Camera.tsx        # Camera capture, framing and skeleton overlay
│   ├── Home.tsx          # Home screen and flow selection
│   ├── catalog.ts        # Asana catalog, flows and languages
│   └── main.tsx          # App shell and practice screen
├── tests/                # Vitest unit tests
├── vercel.json
└── vite.config.ts
```
