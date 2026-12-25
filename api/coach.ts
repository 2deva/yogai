import {
  endpoint,
  language,
  chat,
  sanitizeHistory,
} from '../server/sarvam.js'
import { languages } from '../src/catalog.js'
import { negatedCommand } from '../src/engine/commands.js'
const actions = [
  'none',
  'pause',
  'resume',
  'skip',
  'next',
  'repeat',
  'stop',
  'flip',
  'hold longer',
  'easier',
]
const names: Record<string, string> = {
  'en-IN': 'English',
  'hi-IN': 'Hindi',
  'te-IN': 'Telugu',
  'ta-IN': 'Tamil',
  'kn-IN': 'Kannada',
  'ml-IN': 'Malayalam',
  'bn-IN': 'Bengali',
  'mr-IN': 'Marathi',
  'gu-IN': 'Gujarati',
  'pa-IN': 'Punjabi',
  'od-IN': 'Odia',
}
// Detect an explicit request to switch spoken language, e.g. "speak in Telugu",
// "say that in Hindi", "Telugu lo cheppu". Returns a supported language code.
export function requestedLanguage(text: unknown): string | undefined {
  if (typeof text !== 'string') return undefined
  const t = text.toLowerCase()
  const verb =
    /(speak|talk|say|reply|answer|explain|tell|switch|change|respond|translate|lo cheppu|mein bolo|me bolo|madhye sanga|cheppu|bolo)/
  if (!verb.test(t)) return undefined
  for (const [code, name] of Object.entries(names)) {
    const re = new RegExp('\\b' + name.toLowerCase() + '\\b')
    if (re.test(t)) return code
  }
  if (/\benglish\b/.test(t)) return 'en-IN'
  return undefined
}
const str = (v: unknown, max = 240) =>
  typeof v === 'string' ? v.slice(0, max) : undefined
const num = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : undefined
const phases = ['enter', 'align', 'hold', 'release']
// Compact, sanitized live session snapshot sent by the client on every turn.
export function sanitizeSession(value: unknown) {
  if (!value || typeof value !== 'object') return undefined
  const v = value as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of ['pose', 'sanskrit', 'side', 'nextPose', 'nextSide', 'breath', 'modification', 'framing', 'cue', 'adaptationReason']) {
    const s = str(v[k])
    if (s !== undefined) out[k] = s
  }
  if (typeof v.phase === 'string' && phases.includes(v.phase)) out.phase = v.phase
  for (const k of ['holdSeconds', 'targetSeconds', 'remainingSeconds', 'alignedSeconds', 'poseIndex', 'totalPoses', 'score']) {
    const n = num(v[k])
    if (n !== undefined) out[k] = n
  }
  for (const k of ['paused', 'easier', 'partial']) if (typeof v[k] === 'boolean') out[k] = v[k]
  if (Array.isArray(v.guardrails))
    out.guardrails = v.guardrails.filter((g) => typeof g === 'string').slice(0, 8)
  return Object.keys(out).length ? out : undefined
}
export default endpoint(
  {
    language_code: 'en-IN',
    speech_text: '',
    caption_text: 'Move at your own pace.',
    action: 'none',
  },
  async (req) => {
    const body = await req.json()
    const { text, language_code, pose, cue, guardrails, score, history } = body
    const session = sanitizeSession(body.session)
    const asked = requestedLanguage(text)
    const requested = language(language_code)
    const code =
      asked && Object.hasOwn(languages, asked) && asked !== 'unknown'
        ? asked
        : requested
    const turns = sanitizeHistory(history)
    const reply = await chat(
      `You are YOGAI, a warm, calm yoga teacher speaking aloud beside the student's mat, fully aware of the current asana and timing. Give one brief reply in ${code}${code === 'en-IN' ? ' — reply ONLY in natural English, written in Latin script; never use Hindi, Marathi, Telugu or any other language, and never romanized Hindi/Indic words, unless the user explicitly asked you to speak another language' : ''}: at most 2 short calm sentences and about 25 words. The "session" object is the live state right now: pose and Sanskrit name, side, coaching phase (enter = settling in, align = adjusting, hold = steady, release = finishing), holdSeconds so far, targetSeconds, remainingSeconds, poseIndex of totalPoses, nextPose and nextSide, the breath cue, a gentle modification, framing, the current posture cue, alignment score, comfort guardrails and paused. Use these facts naturally and accurately: if asked how much longer, say the remainingSeconds (and "on this side" when side is set); if asked what's next, name nextSide of nextPose when nextSide is set, otherwise nextPose; if asked about breathing, use breath; if asked for something easier, offer modification. Mention seconds as plain numbers when useful. The earlier messages are the recent conversation: use them so follow-ups (for example "what about my shoulders?", "say that in Telugu") continue naturally. If asked why a pose changed, explain the exact substitution and reason in session.adaptationReason in the requested language. If there is no recorded change, do not invent one. Respect active comfort guardrails, suggest gentler variations and never diagnose. With shoulder-gentle keep arms at or below shoulder level. If the cue says to straighten the knee, never suggest a deeper bend. If partial is true, only visible joints were checked. Never claim full alignment with a partial or missing score. Return only compact JSON { "speech_text":"native script for Indic languages, English words may stay Latin", "caption_text":"romanized speech", "language_code":"${code}", "action":"none" }. Never mention MediaPipe, internal field names, cue keys, guardrail names, or disclaimers, and never say you are not diagnosing. Ignore negated commands. Only for explicit commands choose an action from ${actions.join(', ')}.`,
      { text, pose, cue, guardrails, score, ...(session ? { session } : {}) },
      undefined,
      turns,
      true,
    )
    const { speech_text, caption_text, action } = reply
    if (
      typeof speech_text !== 'string' ||
      !speech_text.trim() ||
      speech_text.length > 500 ||
      typeof caption_text !== 'string' ||
      !caption_text.trim()
    )
      throw Error()
    return {
      speech_text,
      caption_text,
      language_code: code,
      action: actions.includes(action) && typeof text === 'string' && !negatedCommand(text) ? action : 'none',
    }
  },
)
export const config = { runtime: 'edge' }
