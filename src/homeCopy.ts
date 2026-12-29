import { flows, languages, poses, type Language } from './catalog'
import { noteCopy } from './engine/healthNote'
import type { DocumentLanguage, legacyTags } from './engine/noteTypes'
import { poseName } from './engine/guidedLines'
import { homeFlowCopy } from './engine/scripts/homeFlows'
import { dictationCopy, routineCopy } from './routineCopy'

export type HomeText = (source: string) => string
export const originalText: HomeText = source => source

export const homeCopy = {
  screen: 'Screen language',
  scope: 'Translates this page · Your coach detects the language you speak.',
  loading: 'Translating this page…',
  unavailable: 'Translation unavailable. Please try again.',
  demo: 'Try demo',
  kicker: 'Your live AI yoga coach',
  title: 'Find your flow.',
  camera: 'Your camera checks your posture in real time.',
  guide: 'A live pose guide shows you what to adjust.',
  coaching: 'Get hands-free voice coaching in 11 languages.',
  instructor: 'Yoga instructor seated with palms together',
  start: 'Try seated coaching',
  access: 'Stay seated. We’ll ask for camera and microphone access.',
  ask: 'In practice, ask',
  answers: 'Your coach answers in the language you speak.',
  comfort: 'Comfort note',
  adapt: 'Adapt yoga to your comfort',
  adjust: 'We’ll adjust poses around pain or injury. Share what to avoid in a PDF, photo or voice note.',
  supported: '22 Indian languages + English',
  upload: 'Upload a note',
  sample: 'Try a sample',
  disclaimer: 'Comfort preferences only, not a medical assessment.',
  clear: 'Clear note',
  adapted: 'Start adapted seated practice',
  guided: 'Guided flows',
  seated: 'Seated',
  standing: 'Standing',
  clips: 'Follow the seated cues. Clips show standing poses.',
  recent: 'Recent sessions',
  custom: 'Custom practice',
  quick: 'Quick practice',
  single: 'Single poses',
  clip: 'Standing clip',
  cactus: 'Cactus Arms',
  minute: 'minute',
  minutes: 'minutes',
  second: 'second',
  seconds: 'seconds',
  pose: 'yoga pose',
  poses: 'yoga poses',
  correction: 'correction fixed',
  corrections: 'corrections fixed',
}

export const protections = {
  'shoulder-gentle': {
    label: 'Adapted for shoulder comfort', effect: 'Arms at or below shoulder height', remove: 'Remove shoulder protection',
  },
  'balance-support': {
    label: 'No balance holds', effect: 'No balance holds', remove: 'Remove balance support',
  },
  'knee-gentle': {
    label: 'Gentle knees', effect: 'Shallower knee bends', remove: 'Remove knee protection',
  },
  'back-gentle': {
    label: 'Gentle back', effect: 'Gentler torso bends', remove: 'Remove back protection',
  },
} satisfies Record<keyof typeof legacyTags, { label: string; effect: string; remove: string }>

// Only fixed interface text belongs in the translation payload. Notes, prompts,
// custom names and practice history never become part of the dictionary.
const interfaceText = [
  ...Object.values(homeCopy), ...Object.values(noteCopy),
  ...Object.values(dictationCopy), ...Object.values(routineCopy),
  ...Object.values(protections).flatMap(copy => Object.values(copy)),
]

function catalogText(code: Exclude<Language, 'unknown'>) {
  return [
    ...flows.flatMap(({ id }) => {
      const { name, description } = homeFlowCopy(id, code)
      return [name, description]
    }),
    ...poses.map(pose => poseName(pose.slug, code)),
  ]
}

const catalog = catalogText('en-IN')
const allText = [...interfaceText, ...catalog]

export function hasVoiceCopy(code: DocumentLanguage): code is Exclude<Language, 'unknown'> {
  return Object.hasOwn(languages, code)
}

export function homeSources(code: DocumentLanguage) {
  return hasVoiceCopy(code) ? interfaceText : allText
}

// Reuse the names and descriptions the coach already uses when available.
export function homeText(code: DocumentLanguage, lines?: ReadonlyMap<string, string>): HomeText {
  if (code === 'en-IN') return originalText
  const text = new Map(lines)
  if (hasVoiceCopy(code)) catalogText(code).forEach((value, index) => text.set(catalog[index], value))
  return source => text.get(source) ?? source
}

function quantity(count: number, unit: string, short: string, t: HomeText) {
  const translated = t(unit)
  return count + ' ' + (translated === unit ? short : translated)
}

export function homePoses(count: number, t: HomeText) {
  return count === 1 ? quantity(count, homeCopy.pose, 'pose', t) : quantity(count, homeCopy.poses, 'poses', t)
}

export function homeSeconds(seconds: number, t: HomeText) {
  return quantity(seconds, seconds === 1 ? homeCopy.second : homeCopy.seconds, 's', t)
}

export function homeMinutes(minutes: number, t: HomeText) {
  return quantity(minutes, minutes === 1 ? homeCopy.minute : homeCopy.minutes, 'min', t)
}

export function homeDuration(seconds: number, t: HomeText) {
  const minutes = Math.floor(seconds / 60)
  if (!minutes) return homeSeconds(seconds, t)
  const label = homeMinutes(minutes, t)
  return seconds % 60 ? label + ' ' + homeSeconds(seconds % 60, t) : label
}
