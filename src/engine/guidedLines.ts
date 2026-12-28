import { poses, type FlowId, type Language, type Slug } from '../catalog'
import { flowCopy } from './scripts/flows'
import type { Side } from './mirrorMath'
import { armVariation, comfortMode, type ComfortMode } from './comfort'
import { bn } from './scripts/bn'
import { gu } from './scripts/gu'
import { hi } from './scripts/hi'
import { kn } from './scripts/kn'
import { ml } from './scripts/ml'
import { mr } from './scripts/mr'
import { od } from './scripts/od'
import { pa } from './scripts/pa'
import { ta } from './scripts/ta'
import { te } from './scripts/te'

type Code = Exclude<Language, 'unknown'>
type Setup = string | ((right: boolean) => string)
type Script = {
  name: string
  setup: Setup
  gentle?: Setup
  breath: string
  release: string
  modification: string
}
type ShoulderPose = Exclude<Slug, 'mountain' | 'tree' | 'seated-namaste'>
export type PoseScripts = Record<Slug, Script> & Record<ShoulderPose, { gentle: Setup }>
type Lines = Omit<Script, 'setup' | 'name' | 'gentle'> & { setup: string; transition: string }

const scripts: Record<Exclude<Code, 'en-IN'>, PoseScripts> = {
  'hi-IN': hi, 'te-IN': te, 'ta-IN': ta, 'kn-IN': kn, 'ml-IN': ml, 'bn-IN': bn,
  'gu-IN': gu, 'mr-IN': mr, 'pa-IN': pa, 'od-IN': od,
}
const introduce: Record<Code, (name: string) => string> = {
  'en-IN': name => `Next, ${name}.`,
  'hi-IN': name => `अब ${name}।`,
  'te-IN': name => `ఇప్పుడు ${name}.`,
  'ta-IN': name => `அடுத்து, ${name}.`,
  'kn-IN': name => `ಮುಂದೆ, ${name}.`,
  'ml-IN': name => `ഇനി ${name}.`,
  'bn-IN': name => `এবার ${name}।`,
  'gu-IN': name => `હવે ${name}.`,
  'mr-IN': name => `आता ${name}.`,
  'pa-IN': name => `ਹੁਣ ${name}।`,
  'od-IN': name => `ଏବେ ${name}।`,
}

// The catalog doubles as the English script. Only bilateral entries need a
// direction in addition to the text shown on the pose card.
const sideBend = (right: boolean) => right
  ? 'Raise your left arm and lean gently to your right.'
  : 'Raise your right arm and lean gently to your left.'
const englishSides: Partial<Record<Slug, Setup>> = {
  'warrior-ii': right => `Step wide, bend your ${right ? 'right' : 'left'} knee and open both arms at shoulder height.`,
  'warrior-i': right => `Step your ${right ? 'left' : 'right'} foot back, bend your front knee and lift your arms.`,
  'standing-side-bend': sideBend,
  tree: right => `Steady your gaze. Rest your ${right ? 'right foot against your left' : 'left foot against your right'} calf.`,
  triangle: right => `Step wide. Reach to your ${right ? 'right' : 'left'} and tip sideways into a triangle.`,
  'seated-side-stretch': right => 'Sit tall. ' + sideBend(right),
}
const englishGentle: Partial<Record<Slug, Setup>> = {
  'raised-arms': 'Keep your hands at or below shoulder height.',
  'five-pointed-star': 'Step wide. Open your arms no higher than your shoulders.',
  'warrior-ii': right => `Step wide, bend your ${right ? 'right' : 'left'} knee and keep arms below shoulder height.`,
  goddess: 'Toes out, hands on hips. Bend both knees gently.',
  'standing-side-bend': right => `Hands on hips, lean gently to your ${right ? 'right' : 'left'}.`,
  triangle: right => `Lean to your ${right ? 'right' : 'left'}. Rest your top hand on your hip.`,
  chair: 'Rest your hands on your hips and sit back gently.',
  'warrior-i': right => `Hands on hips, step your ${right ? 'left' : 'right'} foot back and bend your front knee.`,
  'seated-side-stretch': right => `Keep your hands on your thighs and lean gently to your ${right ? 'right' : 'left'}.`,
  'seated-cactus': 'Keep your elbows by your sides and hands low. Gently open your chest.',
} satisfies Record<ShoulderPose, Setup>
const english = new Map<Slug, Script>(poses.map(pose => [pose.slug, {
  ...pose,
  setup: englishSides[pose.slug] ?? pose.setup,
  gentle: englishGentle[pose.slug],
}]))

function script(slug: Slug, code: Code): Script {
  return code === 'en-IN' ? english.get(slug)! : scripts[code][slug]
}

const resolve = (line: Setup, side: Side) => typeof line === 'string' ? line : line(side === 'RIGHT')

// During a hold, repeat the low-arm placement with the lean direction,
// without replaying the side-switch announcement from the introduction.
export function gentleLean(
  slug: Slug, language: Language, guardrails: readonly string[], side: Side, easier = false,
) {
  if (slug !== 'seated-side-stretch' && slug !== 'standing-side-bend' && slug !== 'triangle') return
  if (!armVariation(slug, comfortMode(guardrails), easier)) return
  const pose = script(slug, language === 'unknown' ? 'en-IN' : language)
  return resolve(pose.gentle ?? pose.modification, side)
}

export function poseName(slug: Slug, language: Language) {
  return script(slug, language === 'unknown' ? 'en-IN' : language).name
}

// Use the same line for prefetch, captions and speech. Keep the actual
// setup (including any comfort variation) and measured or preview counts.
export function guidedFlowLine(
  id: FlowId | undefined, language: Language, moment: 'intro' | 'recap', line: string,
) {
  const copy = id && flowCopy(id, language)
  if (!copy?.announcement) return line
  if (moment === 'intro') return copy.announcement + ' ' + line
  const stop = ['hi-IN', 'bn-IN', 'mr-IN', 'pa-IN', 'od-IN'].includes(language) ? '।' : '.'
  return copy.name + stop + ' ' + line
}

// The standalone Telugu switch announcement is longer than the entire
// entry phase. Say the switch and the new side's setup as a single line.
export function inlineSideSwitch(language: Language, side: string | null) {
  return language === 'te-IN' && side?.toLowerCase() === 'left' ? 'మరో వైపు మారండి. ' : ''
}

export function guidedLines(
  slug: Slug,
  language: Language,
  guardrails: readonly string[] | ComfortMode = [],
  side: Side = 'RIGHT',
  easier = false,
): Lines {
  const code = language === 'unknown' ? 'en-IN' : language
  const variation = armVariation(slug, comfortMode(guardrails), easier)
  const pose = script(slug, code)
  const lowArms = resolve(pose.gentle ?? pose.modification, side)
  const instruction = easier && (!variation || variation === 'hips') ? pose.modification
    : variation ? lowArms : resolve(pose.setup, side)
  const setup = inlineSideSwitch(code, side) + instruction
  const relaxedArms = ((variation || easier) && slug === 'raised-arms') ||
    (variation === 'hips' && slug === 'five-pointed-star')
  return {
    setup,
    transition: `${introduce[code](pose.name)} ${setup}`,
    breath: relaxedArms ? script('mountain', code).breath : pose.breath,
    release: pose.release,
    // The command reply is prepared from the snapshot before "easier" takes
    // effect. Include the correct lean direction even on that first reply.
    modification: slug.startsWith('seated-') || (variation && slug === 'raised-arms')
      ? lowArms : pose.modification,
  }
}
