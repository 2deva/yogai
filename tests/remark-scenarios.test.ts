import { afterEach, expect, it, vi } from 'vitest'
import coach from '../api/coach'
import { poses } from '../src/catalog'
import { beat, snapshot } from '../src/engine/coaching'
import { cueKeyFor } from '../src/engine/formCues'
import { feedbackLines } from '../src/engine/scripts/feedback'
import { targetMs } from '../src/engine/sessionMachine'
import { coachRemark } from '../src/voice/sarvamClient'
import { practicing } from './sessionFixture'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const leg = 'Straighten your back leg'
const scenarios = [
  ['en-IN', 'persistent_issue', 'Straighten your back leg.', 'Bend your back knee more.'],
  ['hi-IN', 'persistent_issue', 'पीछे वाले पैर को सीधा कीजिए।', 'अपनी दृष्टि आगे रखें।'],
  ['te-IN', 'improvement', feedbackLines('te-IN').legs, 'మరింత వంగండి.'],
  ['ta-IN', 'transition_preview', feedbackLines('ta-IN').upcoming('விருட்சாசனம்'), 'இடுப்பை சமமாக வையுங்கள்.'],
  ['bn-IN', 'persistent_issue', 'বসে দুই হাত উরুর ওপর রাখুন। একটু বাঁ দিকে ঝুঁকুন।', 'হাত কাঁধের উচ্চতায় রাখুন।'],
  ['ml-IN', 'improvement', feedbackLines('ml-IN').legs, 'കാൽ കൂടുതൽ വളയ്ക്കൂ.'],
] as const

// Run the real session snapshot, API validation and playback client together.
// Only the remote text completion is simulated.
it.each(scenarios)('grounds %s %s in the current plan', async (language, moment, expected, unsafe) => {
  const seated = language === 'bn-IN'
  const guardrails = seated ? ['shoulder-gentle'] : []
  const current = poses.findIndex(p => p.slug === (seated ? 'seated-side-stretch' : 'warrior-ii'))
  const state = practicing([current, poses.findIndex(p => p.slug === 'tree')], false, guardrails)
  state.side = 'LEFT'
  state.practice = { RIGHT: targetMs(state, 'RIGHT'), LEFT: 6000 }
  const correction = seated ? 'Lean toward your left' : leg
  const cue = moment === 'persistent_issue' ? correction : null
  const live = {
    cue, steadyCue: cue, cueKey: cueKeyFor(cue, 80), language, guardrails,
    score: cue ? 80 : 100, framing: seated ? 'upper' : 'full',
  }
  const session = snapshot(state, beat(state, live), live)
  const detail = moment === 'transition_preview' ? { moment, nextPose: 'Tree' } : { moment, cue: correction }
  const leads = feedbackLines(language).encouragement
  const lead = cue ? leads.support : moment === 'improvement' ? leads.effort : leads.focus
  let speech = lead
  const replies: unknown[] = []
  vi.stubEnv('SARVAM_API_KEY', 'test-only')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/coach') {
      const response = await coach(new Request('https://localhost/api/coach', init))
      replies.push(await response.clone().json())
      return response
    }
    const content = JSON.stringify({ speech_text: speech, caption_text: unsafe, language_code: language })
    return Response.json({ choices: [{ message: { content } }] })
  })
  const run = () => coachRemark(detail, language, session, new AbortController().signal)
  const line = lead + ' ' + expected
  expect(await run()).toBe(line)
  expect(replies[0]).toEqual({ speech_text: line, caption_text: line, action: 'none', language_code: language })

  speech = lead + ' ' + unsafe
  expect(await run()).toBeUndefined()
  expect(replies[1]).not.toHaveProperty('speech_text')
})
