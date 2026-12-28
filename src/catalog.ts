import poseManifest from '../public/poses/manifest.json'

// activeScreenSide is the movement in the unflipped instructor hold frame.
export const poses = [
  {
    slug: 'mountain',
    name: 'Mountain',
    sanskrit: 'Tadasana',
    activeScreenSide: null,
    holdSeconds: 20,
    setup: 'Stand tall, feet together, arms relaxed by your sides.',
    breath: 'Breathe slowly and evenly, growing taller with each inhale.',
    release: 'Soften your shoulders and gently release.',
    modification: 'Step your feet hip-width apart and rest a hand on a wall.',
  },
  {
    slug: 'raised-arms',
    name: 'Raised Arms',
    sanskrit: 'Urdhva Hastasana',
    activeScreenSide: null,
    holdSeconds: 20,
    setup: 'Inhale and sweep both arms up overhead, palms facing in.',
    breath: 'Keep breathing slowly, lifting gently through your fingertips.',
    release: 'Exhale and lower your arms slowly down.',
    modification: 'Keep your arms at shoulder height, or raise them one at a time.',
  },
  {
    slug: 'five-pointed-star',
    name: 'Five-Pointed Star',
    sanskrit: 'Utthita Tadasana',
    activeScreenSide: null,
    holdSeconds: 20,
    setup: 'Step your feet wide and reach both arms out like a star.',
    breath: 'Breathe steadily and spread wide through your arms and legs.',
    release: 'Exhale, bring your feet together and relax your arms.',
    modification: 'Stand with your feet comfortably apart and rest your hands on your hips.',
  },
  {
    slug: 'warrior-ii',
    name: 'Warrior II',
    sanskrit: 'Virabhadrasana II',
    activeScreenSide: 'LEFT',
    holdSeconds: 25,
    setup: 'Step wide, bend your right knee and open both arms at shoulder height.',
    breath: 'Breathe slowly and reach gently through both arms.',
    release: 'Inhale, straighten your front leg and release.',
    modification: 'Shorten your stance and keep the front knee bend small.',
  },
  {
    slug: 'goddess',
    name: 'Goddess',
    sanskrit: 'Utkata Konasana',
    activeScreenSide: null,
    holdSeconds: 20,
    setup: 'Step wide, turn your toes out and bend both knees.',
    breath: 'Breathe steadily, staying strong and grounded through your feet.',
    release: 'Inhale, straighten your legs and step your feet together.',
    modification: 'Bend your knees only a little, or hold a chair for support.',
  },
  {
    slug: 'standing-side-bend',
    name: 'Standing Side Bend',
    sanskrit: 'Parsva Tadasana',
    activeScreenSide: 'RIGHT',
    holdSeconds: 20,
    setup: 'Stand tall, reach up and lean gently to the side.',
    breath: 'Breathe into the long side of your waist, staying smooth.',
    release: 'Inhale back to centre and lower your arms.',
    modification: 'Keep one hand on your hip and lean only a little.',
  },
  {
    slug: 'tree',
    name: 'Tree',
    sanskrit: 'Vrikshasana',
    activeScreenSide: 'LEFT',
    holdSeconds: 20,
    setup: 'Find a steady gaze, then place one foot on your standing leg.',
    breath: 'Breathe slowly and keep your gaze on one still point.',
    release: 'Exhale and lower your foot gently back down.',
    modification: 'Rest your toes on the floor or hold a wall for balance.',
  },
  {
    slug: 'triangle',
    name: 'Triangle',
    sanskrit: 'Utthita Trikonasana',
    activeScreenSide: 'LEFT',
    holdSeconds: 25,
    setup: 'Step wide, reach forward, then tip sideways into a triangle.',
    breath: 'Breathe slowly, lengthening through both sides of your waist.',
    release: 'Inhale to rise and bring your feet together.',
    modification: 'Rest your lower hand on a block or on your shin.',
  },
  {
    slug: 'chair',
    name: 'Chair',
    sanskrit: 'Utkatasana',
    activeScreenSide: null,
    holdSeconds: 15,
    setup: 'Bend your knees, sit back and reach your arms up.',
    breath: 'Breathe steadily and keep your weight in your heels.',
    release: 'Inhale, straighten your legs and lower your arms.',
    modification: 'Sit back onto a chair, or bend your knees only slightly.',
  },
  {
    slug: 'warrior-i',
    name: 'Warrior I',
    sanskrit: 'Virabhadrasana I',
    activeScreenSide: 'LEFT',
    holdSeconds: 25,
    setup: 'Step back, bend your front knee and lift your arms up.',
    breath: 'Breathe slowly, lifting your chest and grounding your feet.',
    release: 'Exhale, straighten your front leg and step forward.',
    modification: 'Shorten your stance and keep your hands on your hips.',
  },
  {
    slug: 'seated-namaste',
    name: 'Seated Calm Breath',
    sanskrit: 'Pranamasana',
    activeScreenSide: null,
    holdSeconds: 20,
    setup: 'Sit tall. Join your palms at your chest in Namaste, shoulders relaxed.',
    breath: 'Breathe slowly and feel your rib cage expand.',
    release: 'Soften your fingers and lower your hands to your lap.',
    modification: 'Rest your hands on your thighs and sit against the chair back.',
  },
  {
    slug: 'seated-side-stretch',
    name: 'Seated Side Stretch',
    sanskrit: 'Parsva Sukhasana',
    activeScreenSide: 'RIGHT',
    holdSeconds: 20,
    setup: 'Sit tall. Raise your left arm and lean gently to your right.',
    breath: 'Breathe into your side, keeping both hips on the chair.',
    release: 'Inhale back to centre and rest your hand on your thigh.',
    modification: 'Keep both hands on your thighs and lean just a little.',
  },
  {
    slug: 'seated-cactus',
    name: 'Seated Chest Opener',
    sanskrit: 'Cactus Arms',
    activeScreenSide: null,
    holdSeconds: 20,
    setup: 'Sit tall. Lift your elbows to shoulder height, forearms pointing up.',
    breath: 'Breathe in gently, keeping your chest open and shoulders relaxed.',
    release: 'Breathe out and lower your arms to your sides.',
    modification: 'Keep elbows by your sides, forearms low and chest gently open.',
  },
] as const
export type Slug = (typeof poses)[number]['slug']
// Replacing a clip and removing its placeholderSource also retires the notice.
export const isStandingPlaceholder = (slug: Slug) =>
  poseManifest.poses.some(p => p.slug === slug && 'placeholderSource' in p)

export type FlowId = 'desk' | 'surya' | 'morning' | 'balance-strength' | 'strength-mobility' |
  'full' | 'desk-reset' | 'evening-unwind' | 'balance-basics'
export type CustomPractice = {
  title: string
  poseIndices: readonly number[]
  holdSeconds?: readonly number[]
  guardrails: readonly string[]
  language_code: Exclude<Language, 'unknown'>
}
export type PracticeRequest = FlowId | readonly number[] | CustomPractice
export function isCustomRoutine(request: PracticeRequest): request is CustomPractice {
  return typeof request === 'object' && 'poseIndices' in request
}
type Flow = {
  id: FlowId
  name: string
  ids: number[]
  motif: 'leaf' | 'sun' | 'lotus'
  badge?: string
  goal?: string
  // Per side, in sequence order. A repeated pose can have a different hold.
  holdSeconds?: number[]
  releasePauseSeconds?: number
  guidanceSeconds?: number
}

export const flows: Flow[] = [
  {
    id: 'desk',
    name: 'Desk & Seated Calm',
    ids: [10, 11, 12],
    motif: 'leaf',
    guidanceSeconds: 5,
    badge: 'Try right at your laptop - no standing needed',
  },
  {
    id: 'surya',
    name: 'Beginner Standing Surya',
    ids: [0, 1, 5, 8, 0],
    motif: 'sun',
    guidanceSeconds: 5,
    badge: 'A gentle start to standing yoga',
  },
  { id: 'morning', name: 'Morning Energizer', ids: [0, 1, 5, 2, 3], motif: 'sun' },
  { id: 'balance-strength', name: 'Balance & Strength', ids: [6, 3, 4, 8, 9], motif: 'leaf' },
  { id: 'strength-mobility', name: 'Strength & Mobility', ids: [8, 4, 9, 3], motif: 'lotus' },
  { id: 'full', name: 'Full 10-Asana Flow', ids: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], motif: 'lotus' },
  {
    id: 'desk-reset',
    name: 'One-Minute Desk Reset',
    goal: 'Take a seated break to breathe and open your chest.',
    ids: [10, 12],
    holdSeconds: [25, 25],
    guidanceSeconds: 5,
    motif: 'leaf',
  },
  {
    id: 'evening-unwind',
    name: 'Gentle Evening Unwind',
    goal: 'Wind down with slow breaths and gentle seated stretches.',
    ids: [10, 12, 11, 10],
    holdSeconds: [35, 25, 25, 40],
    releasePauseSeconds: 3,
    guidanceSeconds: 5,
    motif: 'lotus',
  },
  {
    id: 'balance-basics',
    name: 'Standing Balance Basics',
    goal: 'Build steadiness with simple standing poses.',
    ids: [0, 2, 6],
    holdSeconds: [25, 20, 15],
    guidanceSeconds: 5,
    motif: 'sun',
  },
]

export const flowById = (id: FlowId) => flows.find(flow => flow.id === id)!
// Older recaps and the conversational coach use canonical English names.
export const findFlow = (key?: string) => flows.find(flow => flow.id === key || flow.name === key)

export const languages = {
  unknown: 'Auto-detect',
  'en-IN': 'English (India)',
  'hi-IN': 'हिन्दी',
  'te-IN': 'తెలుగు',
  'ta-IN': 'தமிழ்',
  'kn-IN': 'ಕನ್ನಡ',
  'ml-IN': 'മലയാളം',
  'bn-IN': 'বাংলা',
  'mr-IN': 'मराठी',
  'gu-IN': 'ગુજરાતી',
  'pa-IN': 'ਪੰਜਾਬੀ',
  'od-IN': 'ଓଡ଼ିଆ',
}
export type Language = keyof typeof languages
// Local demo captions remain available with no voice service.
export const breath: Record<Language, [string, string]> = {
  unknown: ['Follow the guide. Breathe slowly and steadily.', ''],
  'en-IN': ['Follow the guide. Breathe slowly and steadily.', ''],
  'hi-IN': ['Dheere aur sahaj saans lein.', 'धीरे और सहज साँस लें।'],
  'te-IN': ['Nemmadhigaa shvaasa teesukondi.', 'నెమ్మదిగా శ్వాస తీసుకోండి.'],
  'ta-IN': ['Medhuvaaga moochu vidungal.', 'மெதுவாக மூச்சு விடுங்கள்.'],
  'kn-IN': ['Nidhaanavaagi usiraadi.', 'ನಿಧಾನವಾಗಿ ಉಸಿರಾಡಿ.'],
  'ml-IN': ['Pathukke shwasikkuka.', 'പതുക്കെ ശ്വസിക്കുക.'],
  'bn-IN': ['Dhire dhire shash nin.', 'ধীরে ধীরে শ্বাস নিন।'],
  'mr-IN': ['Halu halu shwaas ghya.', 'हळूहळू श्वास घ्या.'],
  'gu-IN': ['Dhime dhime shvaas lo.', 'ધીમે ધીમે શ્વાસ લો.'],
  'pa-IN': ['Hauli hauli saah lao.', 'ਹੌਲੀ ਹੌਲੀ ਸਾਹ ਲਓ।'],
  'od-IN': ['Dhire dhire swaasa niantu.', 'ଧୀରେ ଧୀରେ ଶ୍ୱାସ ନିଅନ୍ତୁ।'],
}
