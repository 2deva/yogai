import { expect, it } from 'vitest'
import manifest from '../public/audio/cues/manifest.json'
import { languages, type Language } from '../src/catalog'
import { beat, commandReply, guidedLines, localIntent, snapshot } from '../src/engine/coaching'
import { coachLanguage } from '../src/engine/coachLanguage'
import { poseName } from '../src/engine/guidedLines'
import { feedbackLines } from '../src/engine/scripts/feedback'
import { negatedCommand } from '../src/engine/commands'
import { initial } from '../src/engine/sessionMachine'
import { cueText } from '../src/voice/cues'
import { guideCaption, upcomingLines } from '../src/voice/sessionGuide'
import { guidanceLanguage } from '../src/voice/useVoice'

const utterances: Record<Exclude<Language, 'unknown'>, [RegExp, string, string, string, string]> = {
  'en-IN': [/[A-Za-z]/, 'How long left?', 'Make it easier', 'Resume', 'Do not stop'],
  'hi-IN': [/\p{Script=Devanagari}/u, 'कितना समय?', 'आसान करो', 'जारी रखो', 'मत रोको'],
  'te-IN': [/\p{Script=Telugu}/u, 'ఎంత సమయం?', 'సులభంగా చేయండి', 'కొనసాగించండి', 'ఆపవద్దు'],
  'ta-IN': [/\p{Script=Tamil}/u, 'எவ்வளவு நேரம்?', 'எளிதாகச் செய்யுங்கள்', 'தொடருங்கள்', 'நிறுத்த வேண்டாம்'],
  'kn-IN': [/\p{Script=Kannada}/u, 'ಎಷ್ಟು ಸಮಯ?', 'ಸುಲಭವಾಗಿ ಮಾಡಿ', 'ಮುಂದುವರಿಸಿ', 'ನಿಲ್ಲಿಸಬೇಡಿ'],
  'ml-IN': [/\p{Script=Malayalam}/u, 'എത്ര സമയം?', 'എളുപ്പമാക്കൂ', 'തുടരൂ', 'നിർത്തരുത്'],
  'bn-IN': [/\p{Script=Bengali}/u, 'আর কত সময়?', 'সহজ করে দিন', 'চালিয়ে যান', 'বন্ধ করবেন না'],
  'gu-IN': [/\p{Script=Gujarati}/u, 'કેટલો સમય?', 'સરળ કરો', 'ચાલુ રાખો', 'બંધ ના કરો'],
  'mr-IN': [/\p{Script=Devanagari}/u, 'किती वेळ?', 'सोपं करा', 'पुढे सुरू ठेवा', 'थांबू नका'],
  'pa-IN': [/\p{Script=Gurmukhi}/u, 'ਕਿੰਨਾ ਸਮਾਂ?', 'ਸੌਖਾ ਕਰੋ', 'ਜਾਰੀ ਰੱਖੋ', 'ਬੰਦ ਨਾ ਕਰੋ'],
  'od-IN': [/\p{Script=Oriya}/u, 'କେତେ ସମୟ?', 'ସହଜ କରନ୍ତୁ', 'ଚାଲୁ ରଖନ୍ତୁ', 'ବନ୍ଦ କରନ୍ତୁ ନାହିଁ'],
}
const codes = Object.keys(utterances) as (keyof typeof utterances)[]
const live = { score: 100, cue: null, steadyCue: null, cueKey: null, framing: 'upper', guardrails: [] }

it('has a complete cue dictionary in every selectable language', () => {
  expect(codes).toHaveLength(11)
  expect(Object.keys(manifest).sort()).toEqual(Object.keys(languages).filter(code => code !== 'unknown').sort())
})

it.each(codes)('uses native %s captions and spoken cues from settling through recap', language => {
  const [script] = utterances[language]
  const native = (line: string) => {
    expect(line, line).toMatch(script)
    if (language !== 'en-IN') expect(line).not.toMatch(/[a-z]/i)
  }
  const entries = manifest[language]
  for (const [key, entry] of Object.entries(entries)) {
    native(entry.text)
    expect(cueText(key, language)).toBe(entry.text)
  }
  native(entries.affirmation.text)
  const feedback = feedbackLines(language)
  for (const text of [...Object.values(feedback.encouragement), feedback.arms, feedback.legs, feedback.posture, feedback.easier])
    native(text)
  const upcoming = poseName('seated-side-stretch', language)
  native(feedback.upcoming(upcoming))
  expect(feedback.upcoming(upcoming)).toContain(upcoming)
  const state = { ...initial([0, 10, 12]), index: 2, completed: 1 } // Skipped one.
  const view = () => ({ language, guardrails: [], beat: beat(state, { ...live, language }) })
  for (const phase of ['settling', 'intro', 'active', 'completing', 'transition'] as const) {
    state.lifecycle.phase = phase
    state.practice.RIGHT = phase === 'active' ? 7900 : phase === 'settling' || phase === 'intro' ? 0 : 20000
    const caption = guideCaption(state, view())
    native(caption.pill)
    native(caption.text)
    if (phase === 'transition') {
      expect(caption.text).toContain('2')
      expect(caption.text).not.toContain('3')
      const preview = guideCaption({ ...state, simulated: true }, view())
      native(preview.text)
      expect(preview.text).toContain('2')
      expect(preview.text).not.toBe(caption.text)
    }
  }
  state.paused = true
  native(guideCaption(state, view()).text)
  native(coachLanguage(language).seated)
  native(coachLanguage(language).retry)
  native(coachLanguage(language).textOnly)
})

it.each(codes)('answers timing and comfort commands in %s and vetoes negation', language => {
  const [script, time, easier, resume, negative] = utterances[language]
  const state = initial([11])
  const snap = snapshot(state, beat(state, live), live)
  const answer = localIntent(time, snap, language)
  expect(answer?.kind === 'answer' && answer.text).toMatch(script)
  expect(answer).toMatchObject({ text: expect.stringContaining('20') })
  expect(localIntent(easier, snap, language)).toEqual({ kind: 'command', action: 'easier' })
  expect(localIntent(resume, snap, language)).toEqual({ kind: 'command', action: 'resume' })
  expect(negatedCommand(negative)).toBe(true)
  expect(localIntent(negative, snap, language)).toBeNull()
  expect(commandReply('easier', language, snap)).toBe(guidedLines('seated-side-stretch', language).modification)
  expect(commandReply('hold longer', language, snap)).toMatch(script)
  expect(commandReply('hold longer', language, { ...snap, remainingSec: 0 })).toMatch(script)
  const turn = localIntent('What is next?', snap, language)
  expect(turn?.kind === 'answer' && turn.text).toMatch(script)
})

it.each(codes)('keeps the %s shoulder limit ahead of supportive breathing on both sides', language => {
  const s = initial([11], false, ['shoulder-gentle'])
  s.lifecycle.phase = 'active'
  const cue = 'Keep your arms at or below shoulder height'
  const guardrails = s.comfort.guardrails
  for (const side of ['LEFT', 'RIGHT'] as const) {
    s.side = side
    s.practice[side] = 14000
    const input = { ...live, cue, language, score: 75, partial: true, guardrails }
    const before = beat(s, input)
    expect(before).toMatchObject({ speak: null, cueKey: 'limit_shoulders' })
    const steady = beat(s, { ...input, steadyCue: cue })
    const text = manifest[language].limit_shoulders.text
    expect(steady).toMatchObject({ text, speak: 'correction', cueKey: 'limit_shoulders' })
    expect(guideCaption(s, { beat: steady, language, guardrails }).text).toBe(text)
    expect(snapshot(s, steady, input).howToSteps.setup).toBe(text)
  }
})

it('keeps auto-detection across questions, preserves explicit choices and normalizes Odia', () => {
  let code: Language = 'en-IN'
  for (const detected of codes) {
    code = guidanceLanguage('unknown', code, detected)
    expect(code).toBe(detected)
    for (const pinned of codes) expect(guidanceLanguage(pinned, code, detected)).toBe(pinned)
  }
  expect(guidanceLanguage('unknown', 'ml-IN', 'or-IN')).toBe('od-IN')
  for (const invalid of [null, undefined, 'unknown', 'ur-IN', 'constructor'])
    expect(guidanceLanguage('unknown', 'ml-IN', invalid)).toBe('ml-IN')
})

it.each(codes)('plans the %s side change, opposite arm setup and next adapted intro', language => {
  const state = initial([11, 12])
  const guardrails = ['shoulder-gentle']
  const lines = upcomingLines(state, { language, guardrails, beat: beat(state, live) })
  expect(lines.map(line => line.text)).toEqual([
    // A fresh session is still settling, so its own intro is prefetched first.
    guidedLines('seated-side-stretch', language, guardrails, state.side).setup,
    language === 'te-IN' ? guidedLines('seated-side-stretch', language, guardrails).release : cueText('switch_sides', language),
    guidedLines('seated-side-stretch', language, guardrails, 'LEFT').setup,
    guidedLines('seated-cactus', language, guardrails).transition,
  ])
})

it.each(codes)('asks only for the opposite arm in a %s side-stretch correction', language => {
  for (const id of [5, 11]) {
    for (const side of ['LEFT', 'RIGHT'] as const) {
      const s = initial([id])
      s.side = side
      s.lifecycle.phase = 'active'
      s.practice[side] = 5900
      const frame = { ...live, language, cue: 'Reach higher', steadyCue: 'Reach higher', score: 70, cueKey: 'reach_higher' }
      const correction = beat(s, frame)
      const key = side === 'LEFT' ? 'lift_right_arm' : 'lift_left_arm'
      expect(correction).toMatchObject({ cueKey: key, text: cueText(key, language), speak: 'correction' })
      const snap = snapshot(s, correction, frame)
      expect(localIntent('Am I doing it right?', snap, language)).toMatchObject({ text: correction.text })
    }
  }
})
