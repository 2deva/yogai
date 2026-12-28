import { afterEach, describe, expect, it, vi } from 'vitest'
import coach from '../api/coach'
import { languages, poses, type Language } from '../src/catalog'
import { beat, commandReply, guidedLines, localIntent, snapshot } from '../src/engine/coaching'
import { inlineSideSwitch } from '../src/engine/guidedLines'
import { flip, initial } from '../src/engine/sessionMachine'

const live = { score: 100, cue: null, steadyCue: null, cueKey: null, guardrails: [], framing: 'full' }
const base = initial([3])
const snap = snapshot(base, beat(base, live), live)

describe.each([
  ['hi-IN', /\p{Script=Devanagari}/u],
  ['te-IN', /\p{Script=Telugu}/u],
] as const)('%s coaching', (language, script) => {
  it.each(poses)('guides $name on screen and aloud through the whole pose', pose => {
    const index = poses.indexOf(pose)
    const lines = guidedLines(pose.slug, language)
    for (const line of [lines.setup, lines.breath, lines.release, lines.modification, lines.transition]) {
      expect(line).toMatch(script)
      expect(line).not.toMatch(/[a-z]/i)
    }
    const input = { ...live, language, demo: true, score: null }
    const state = initial([index])
    expect(beat(state, input)).toMatchObject({ speak: 'setup', text: lines.setup })
    state.practice.RIGHT = 6000
    expect(beat(state, input)).toMatchObject({ speak: 'breath', text: lines.breath })
    expect(beat({ ...state, easier: true }, input)).toMatchObject({ speak: 'modification', text: lines.modification })
    state.practice.RIGHT = pose.holdSeconds * 1000 - 1500
    expect(beat(state, input)).toMatchObject({ speak: 'release', text: lines.release })
    expect(beat({ ...initial([0, index]), index: 1 }, input).text).toEqual(lines.transition)
    if (pose.activeScreenSide)
      expect(guidedLines(pose.slug, language, [], 'LEFT').setup).not.toEqual(lines.setup)
  })

  it('localizes the modification and timer replies even on the first detected turn', () => {
    expect(commandReply('easier', language, snap)).toMatch(script)
    expect(commandReply('hold longer', language, snap)).toMatch(script)
    const response = localIntent('How long left?', snap, language)
    expect(response?.kind === 'answer' && response.text).toMatch(script)
  })
})

it('has usable native prompts for every other supported language', () => {
  for (const code of Object.keys(languages) as Language[]) {
    if (code === 'unknown' || code === 'en-IN') continue
    const lines = guidedLines('mountain', code)
    for (const line of Object.values(lines)) expect(line).toMatch(/[^\x00-\x7F]/)
  }
})

it.each([
  ['en-IN', 'left arm', 'your right', 'right arm', 'your left'],
  ['hi-IN', 'बाईं बाँह', 'दाईं ओर', 'दाईं बाँह', 'बाईं ओर'],
  ['te-IN', 'ఎడమ చెయ్యి', 'కుడి వైపు', 'కుడి చెయ్యి', 'ఎడమ వైపు'],
] as const)('guides Side Bend with the opposite arm overhead in %s', (code, leftArm, right, rightArm, left) => {
  const setup = (side: 'LEFT' | 'RIGHT') => guidedLines('standing-side-bend', code, [], side).setup
  expect(setup('RIGHT')).toContain(leftArm)
  expect(setup('RIGHT')).toContain(right)
  expect(setup('LEFT')).toContain(rightArm)
  expect(setup('LEFT')).toContain(left)
})

it('includes the Telugu side switch in the spoken setup for each bilateral pose', () => {
  for (const [index, pose] of poses.entries()) {
    if (!pose.activeScreenSide) continue
    const state = flip(initial([index]))
    const entry = beat(state, { ...live, language: 'te-IN' })
    const side = snapshot(state, entry, live).side
    const prompt = inlineSideSwitch('te-IN', side)
    expect(prompt).toContain('మరో వైపు')
    expect(entry.speak).toBe('setup')
    expect(entry.text).toBe(guidedLines(pose.slug, 'te-IN', [], 'LEFT').setup)
    expect(entry.text.startsWith(prompt)).toBe(true)
    expect(entry.text.slice(prompt.length)).toMatch(/కుడి|ఎడమ/)
  }
  expect(inlineSideSwitch('te-IN', 'right')).toBe('')
  expect(inlineSideSwitch('hi-IN', 'left')).toBe('')
})

it('changes overhead instructions, including the spoken transition, for comfort', () => {
  for (const code of ['en-IN', 'hi-IN', 'te-IN'] as const) {
    for (const slug of ['raised-arms', 'five-pointed-star', 'standing-side-bend', 'triangle', 'chair', 'warrior-i'] as const) {
      const gentle = guidedLines(slug, code, ['shoulder-gentle'])
      expect(gentle.setup).not.toBe(guidedLines(slug, code).setup)
      expect(gentle.transition).toContain(gentle.setup)
      expect(gentle.setup).not.toMatch(/overhead|arms up|बाँह ऊपर|बाँहें उठाइए|పైకెత్తండి/)
    }
  }
})

it('replaces a stale hold cue with framing help and avoids praise on partial scores', () => {
  const s = { ...base, locked: true, practice: { LEFT: 0, RIGHT: 13000 } }
  expect(beat(s, { ...live, score: null, framing: 'none' })).toMatchObject({ speak: 'framing', pill: 'Find your frame' })
  const partial = { ...live, partial: true, framing: 'upper' }
  expect(beat(s, partial).text).not.toMatch(/Steady there/)
  expect(snapshot(s, beat(s, partial), partial)).toMatchObject({ partial: true, framing: 'upper' })
})

it.each([
  'stop मत करो', 'स्टॉप नहीं', 'skip नहीं करना', 'pause मत', 'अगला मत करो', 'stop mat karo',
  'नहीं, stop', 'rukna nahi', 'రిపీట్ వద్దు', 'ఆపు కాదు', 'ఆపకండి', 'skip vaddu', 'aapu kaadu',
  'please don’t stop', 'do not pause', 'ముందుకు వద్దు', 'stop मत कीजिए',
])('never treats “%s” as a local command', text => {
  expect(localIntent(text, snap)).toBeNull()
})

it.each([
  ['en-IN', 'Please pause?'], ['hi-IN', 'कृपया रुकिए?'], ['te-IN', 'దయచేసి ఆగండి?'],
  ['ta-IN', 'தயவுசெய்து நிறுத்துங்கள்?'], ['kn-IN', 'ದಯವಿಟ್ಟು ಸ್ವಲ್ಪ ನಿಲ್ಲಿಸಿ?'],
  ['ml-IN', 'ദയവായി നിർത്തൂ?'], ['bn-IN', 'দয়া করে থামুন?'], ['mr-IN', 'कृपया थांबा?'],
  ['gu-IN', 'કૃપા કરીને થોભો?'], ['pa-IN', 'ਕਿਰਪਾ ਕਰਕੇ ਰੁਕੋ?'], ['od-IN', 'ଦୟାକରି ଟିକେ ରୁହନ୍ତୁ?'],
] as const)('recognizes a polite pause request with question punctuation in %s', (language, text) => {
  expect(localIntent(text, snap, language)).toEqual({ kind: 'command', action: 'pause' })
})

it.each([
  ['pause', ['रुक जाओ', 'रुको।', 'ఆపు', 'ఆపండి', 'ruk jao', 'aapu', 'pause करो']],
  ['stop', ['अभ्यास बंद करो', 'ముగించండి', 'band karo', 'stop చేయండి']],
  ['next', ['आगे', 'अगला', 'తర్వాత', 'ముందుకు', 'aage', 'agla', 'munduku']],
  ['skip', ['छोड़ दो', 'వదిలేయండి', 'skip करो']],
  ['easier', ['आसान', 'आसान करो', 'సులభం', 'aasaan', 'sulabham']],
  ['resume', ['जारी रखो', 'కొనసాగించండి', 'jaari rakho', 'konasaginchu']],
  ['repeat', ['दोहराइए', 'फिर से', 'మళ్లీ', 'phir se', 'malli']],
  ['hold longer', ['थोड़ी देर और', 'ఇంకొంచెం సేపు', 'add 10 more seconds']],
] as const)('handles native and transliterated %s', (action, examples) => {
  for (const text of examples) expect(localIntent(text, snap), text).toEqual({ kind: 'command', action })
})

it.each(['कितना समय बचा है?', 'कितना time', 'kitna time', 'ఎంత సమయం?', 'inka entha time'])(
  'answers “%s” locally using the actual countdown', text => {
    const result = localIntent(text, snap)
    expect(result?.kind === 'answer' && result.text).toContain('25')
  },
)

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('forwards the actual swap to 105B and vetoes a model command on questions or negation', async () => {
  const s = initial([0, 1], false, ['shoulder-gentle'])
  const session = snapshot(s, beat(s, live), { ...live, guardrails: ['shoulder-gentle'] })
  expect(session.nextPose).toBe('Five-Pointed Star')
  expect(session.adaptationReason).toContain('Raised Arms')
  expect(session.adaptationReason).toContain('shoulder height')
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  const send = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json({ choices: [{ message: { content: JSON.stringify({
      speech_text: 'जी।', caption_text: 'Ji.', action: 'stop',
    }) } }] }),
  )
  vi.stubGlobal('fetch', send)
  for (const text of ['Why did the pose change?', 'Why did the next pose change?', 'आसन क्यों बदला?', 'రెండో ఆసనం ఎందుకు మార్చారు?', 'stop मत करो']) {
    expect(localIntent(text, session)).toBeNull()
    const res = await coach(new Request('https://localhost/api/coach', {
      method: 'POST', body: JSON.stringify({ session, language_code: 'hi-IN', text }),
    }))
    const chats = send.mock.calls.filter(([url]) => url.endsWith('/v2/chat/completions'))
    const messages = JSON.parse(String(chats.at(-1)![1].body)).messages
    expect(JSON.parse(messages.at(-1).content).session.adaptationReason).toBe(s.adaptationReason)
    expect(await res.json()).toMatchObject({ action: 'none' })
  }
})

it.each(['en-IN', 'hi-IN', 'te-IN'] as const)('suppresses conflicting setup and easier cues for an over-bent knee in %s', language => {
  const cue = 'Straighten your front knee slightly'
  const frame = { ...live, score: 60, cue, language }
  const early = beat(base, frame)
  expect(early).toMatchObject({ speak: null, cueKey: 'ease_front_knee' })
  expect(early.text).not.toEqual(guidedLines('warrior-ii', language).setup)
  const steady = beat({ ...base, easier: true }, { ...frame, steadyCue: cue })
  expect(steady).toMatchObject({ speak: 'correction', cueKey: 'ease_front_knee', text: early.text })
  const context = snapshot(base, steady, frame)
  expect(context.modification).toBe(early.text)
  expect(context.breath).not.toMatch(/sink/i)
  expect(commandReply('easier', language, context)).toBe(early.text)
})
