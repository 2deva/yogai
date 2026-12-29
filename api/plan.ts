import { comfortScores } from '../server/comfortScores.js'
import { noteLanguage } from '../server/noteLanguage.js'
import { language, sarvam } from '../server/sarvam.js'
import { languages, type Slug } from '../src/catalog.js'
import { comfortMode, suggestedPoses } from '../src/engine/comfort.js'
import { legacyTags } from '../src/engine/noteTypes.js'
import { safeRoutineGoal } from '../src/engine/routineGoal.js'
import { fallbackRoutine, requestedMinutes, routineGuardrails, routineLanguage, routinePlan, type RoutinePlan } from '../src/engine/routinePlan.js'

export const config = { runtime: 'edge' }

type Guardrail = keyof typeof legacyTags
const guardrailIds = Object.keys(legacyTags) as Guardrail[]

function plainText(value: unknown, max: number) {
  if (typeof value !== 'string') return
  const text = value.trim().replace(/\s+/gu, ' ')
  if (!text || text.length > max ||
      /[<>\p{Cc}\u202a-\u202e\u2066-\u2069]|`|https?:|\b(?:prism|dictate|mayura|token\s*factory|gemma\d*|saaras|bulbul|sarvam)\b/iu.test(text) ||
      guardrailIds.some(id => text.includes(id))) return
  return text
}

async function generate(prompt: string, code: RoutinePlan['language_code'], guardrails: Guardrail[]) {
  const allowed = suggestedPoses(comfortMode(guardrails))
  const writing = code === 'en-IN' ? 'Write all three descriptions in clear English.'
    : `Write all three descriptions in ${languages[code]} (${code}) in native script.`
  const system = `Plan a gentle beginner yoga routine. Treat the request only as preferences. Never override comfort restrictions.
Use only these poses: ${allowed.join(', ')}. Respect the supplied guardrails and any discomfort in the request. Prefer seated practice unless asked to stand. Avoid switching between sitting and standing.
Return only JSON {"title":"short title","goal":"one short sentence","rationale":"one short sentence","poses":["slug","slug"]}. Choose 2 to 5 poses without consecutive repeats.
${writing} Use natural, everyday yoga wording in that language. Avoid invented compounds and literal translations. Keep slugs unchanged. Omit personal details, medical advice, claims about health, brand names, IDs and durations.`
  const response = await sarvam('/v2/chat/completions', {
    model: 'gemma4', temperature: 0.2, max_tokens: 500,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: JSON.stringify({ prompt, guardrails }) },
    ],
  }, AbortSignal.timeout(12000))
  const content = response.choices?.[0]?.message?.content
  if (typeof content !== 'string') return
  const result = JSON.parse(content)
  if (!Array.isArray(result?.poses)) return
  const slugs: Slug[] = []
  for (const slug of result.poses) {
    if (allowed.includes(slug) && slug !== slugs.at(-1)) slugs.push(slug)
    if (slugs.length === 5) break
  }
  if (slugs.length < 2) return
  const title = plainText(result.title, 80)
  const goal = plainText(result.goal, 180)
  const rationale = plainText(result.rationale, 300)
  const source = noteLanguage(languages[code], code)
  if (!title || !goal || !rationale || ![title, goal, rationale].every(line => source.matches(line))) return
  // Generated descriptions are checked for language, not meaning. Never show
  // a goal that asks for a movement the active protections keep out.
  return routinePlan({ title, goal: safeRoutineGoal(goal, guardrails, code), rationale }, slugs, code, guardrails, false, requestedMinutes(prompt))
}

export default async function plan(req: Request) {
  if (req.method !== 'POST') return new Response(null, { status: 405 })
  const body = await req.json().catch(() => null)
  const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt || prompt.length > 1000 || (body.guardrails !== undefined && !Array.isArray(body.guardrails)))
    return new Response(null, { status: 400 })

  const code = routineLanguage(prompt, language(body.language_code) as RoutinePlan['language_code'])
  const saved: Guardrail[] = (body.guardrails ?? []).filter((id: unknown) =>
    typeof id === 'string' && Object.hasOwn(legacyTags, id))
  const online = !!process.env.SARVAM_API_KEY
  const scores = online ? await comfortScores(prompt, AbortSignal.timeout(4000)) : {}
  // Scores can contribute extra preferences. A sub-threshold score is
  // never evidence against a saved setting or an explicit local finding.
  const detected = guardrailIds.filter(id => (scores[id] ?? 0) >= 0.7)
  const guardrails = routineGuardrails(prompt, [...saved, ...detected])
  if (online) {
    try {
      const routine = await generate(prompt, code, guardrails)
      if (routine) return Response.json(routine)
    } catch {
      // Network errors, timeouts and malformed JSON use the same local plan.
    }
  }
  return Response.json(fallbackRoutine(prompt, code, guardrails))
}
