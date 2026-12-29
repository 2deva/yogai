import { useStore } from 'zustand'
import { preferences, removePreference, savePreferences } from './engine/guardrails'
import { Badges } from './Badges'
import { noteScan, readNote, readSpokenNote } from './engine/healthNote'
import { dictationStatus, SpeakButton, useDictation } from './Dictation'
import { CustomRoutine } from './CustomRoutine'
import { documentLanguages, type DocumentLanguage } from './engine/noteTypes'
import { hasVoiceCopy, homeCopy as copy, protections, homeDuration, homeMinutes, homePoses, homeText, type HomeText } from './homeCopy'
import { roundedMinutes } from './duration'
import { homeDirection } from './homeTranslation'
import { recentSessions } from './practiceHistory'
import { adaptedSeatedIds, comfortMode, practicePlan, type ComfortMode } from './engine/comfort'
import { homeFlowCopy } from './engine/scripts/homeFlows'
import { PosePoster } from './ComfortPose'
import {
  ArrowUpRight,
  Clock3,
  Layers,
  Sun,
  Leaf,
  Play,
  Upload,
  ShieldPlus,
  FileText,
  Headphones,
  History,
  ChevronDown,
} from 'lucide-react'
import { flowById, flows, isStandingPlaceholder, poses, type Language, type PracticeRequest } from './catalog'
import { Branch, Lotus } from './Art'
import { HomeHero } from './HomeHero'

export const trial = flowById('desk').ids
const artwork = {
  sun: { Icon: Sun, tone: 0 },
  leaf: { Icon: Leaf, tone: 1 },
  lotus: { Icon: Lotus, tone: 2 },
}

const isSeated = (id: number) => poses[id].slug.startsWith('seated-')
// Retain catalogue indices when arranging the single-pose shortcuts.
const poseIds = poses.map((_, id) => id)
const poseGroups = [
  { name: copy.seated, ids: poseIds.filter(isSeated) },
  { name: copy.standing, ids: poseIds.filter(id => !isSeated(id)) },
]

const exampleOrder = [
  'en-IN', 'hi-IN', 'te-IN', 'ta-IN', 'kn-IN', 'ml-IN', 'bn-IN', 'gu-IN', 'mr-IN', 'pa-IN', 'od-IN',
] as const

export const voiceExample: Record<Exclude<Language, 'unknown'>, string> = {
  'en-IN': 'Am I doing the pose correctly?', 'hi-IN': 'क्या मेरा आसन सही है?',
  'bn-IN': 'আমি কি আসনটা ঠিক করছি?', 'gu-IN': 'મારું આસન બરાબર છે?',
  'kn-IN': 'ಈ ಆಸನವನ್ನು ಸರಿಯಾಗಿ ಮಾಡುತ್ತಿದ್ದೇನಾ?', 'ml-IN': 'എന്റെ ആസനം ശരിയാണോ?',
  'mr-IN': 'माझं आसन बरोबर आहे का?', 'od-IN': 'ମୁଁ ଏହି ଆସନ ଠିକ୍ କରୁଛି କି?',
  'pa-IN': 'ਕੀ ਮੈਂ ਇਹ ਆਸਣ ਸਹੀ ਕਰ ਰਿਹਾ ਹਾਂ?', 'ta-IN': 'சரியாகச் செய்கிறேனா?',
  'te-IN': 'ఈ ఆసనం సరిగ్గా చేస్తున్నానా?',
}
const changeQuestion: Record<Exclude<Language, 'unknown'>, [string, string]> = {
  'en-IN': ['Why did the pose change?', 'Why are we staying seated?'],
  'hi-IN': ['आसन क्यों बदला?', 'हम बैठकर अभ्यास क्यों कर रहे हैं?'],
  'bn-IN': ['আসনটি কেন বদলালেন?', 'আমরা বসে অনুশীলন করছি কেন?'],
  'gu-IN': ['આસન કેમ બદલ્યું?', 'આપણે બેસીને અભ્યાસ કેમ કરીએ છીએ?'],
  'kn-IN': ['ಈ ಆಸನವನ್ನು ಏಕೆ ಬದಲಾಯಿಸಿದಿರಿ?', 'ನಾವು ಕುಳಿತೇ ಅಭ್ಯಾಸ ಮಾಡುತ್ತಿರುವುದೇಕೆ?'],
  'ml-IN': ['ഈ ആസനം എന്തിനാണ് മാറ്റിയത്?', 'നമ്മൾ ഇരുന്ന് പരിശീലിക്കുന്നത് എന്തിനാണ്?'],
  'mr-IN': ['आसन का बदलले?', 'आपण बसून सराव का करत आहोत?'],
  'od-IN': ['ଆସନ କାହିଁକି ବଦଳାଇଲେ?', 'ଆମେ ବସିକି କାହିଁକି ଅଭ୍ୟାସ କରୁଛୁ?'],
  'pa-IN': ['ਆਸਣ ਕਿਉਂ ਬਦਲਿਆ?', 'ਅਸੀਂ ਬੈਠ ਕੇ ਅਭਿਆਸ ਕਿਉਂ ਕਰ ਰਹੇ ਹਾਂ?'],
  'ta-IN': ['இந்த ஆசனத்தை ஏன் மாற்றினீர்கள்?', 'நாம் ஏன் அமர்ந்து பயிற்சி செய்கிறோம்?'],
  'te-IN': ['ఈ ఆసనం ఎందుకు మార్చారు?', 'మనం కూర్చుని ఎందుకు సాధన చేస్తున్నాం?'],
}

export function adaptationQuestion(language: Language, seatedOnly: boolean) {
  return changeQuestion[language === 'unknown' ? 'en-IN' : language][seatedOnly ? 1 : 0]
}

function recentTitle(value: string, t: HomeText) {
  const known = value === copy.custom || flows.some(flow => flow.name === value) || poses.some(pose => pose.name === value)
  return known ? t(value) : value
}

export function Home({ start, language = 'en-IN', voiceLanguage = 'unknown', exit, t = homeText(language) }: {
  start: (request: PracticeRequest) => void; language?: DocumentLanguage; voiceLanguage?: Language
  exit?: AbortSignal; t?: HomeText
}) {
  const saved = useStore(preferences)
  const { reading, status, summary } = useStore(noteScan)
  const mic = useDictation(exit)
  const speaking = mic.capture?.purpose === 'comfort' ? mic.capture.phase : undefined
  const busy = reading || !!speaking
  const comfort = comfortMode(saved.guardrails)
  const { swaps } = comfort
  const direction = homeDirection(language)
  function swapLabel({ from, to }: ComfortMode['swaps'][number]) {
    return [from, to].map(slug => t(poses.find(pose => pose.slug === slug)!.name)).join(
      direction === 'rtl' ? ' ← ' : ' → ')
  }
  const firstExample = hasVoiceCopy(language) ? exampleOrder.indexOf(language) : 0
  const recent = recentSessions().slice(0, 3)
  const dateLocale = language === 'od-IN' ? 'or-IN' : language === 'sd-IN' ? 'sd-Arab-IN' : language
  return (
    <>
      <HomeHero t={t} onStart={() => start(trial)}>
        {exampleOrder.map((_, index) => {
          const lang = exampleOrder[(firstExample + index) % exampleOrder.length]
          // Start every animation on the same loop, with only the first quote exposed to readers.
          return (
            <q key={language + lang} lang={lang} dir="auto" aria-hidden={index > 0 || undefined}
              style={{ animationDelay: `${index * 3 - 0.45}s` }}>
              {saved.guardrails.length
                ? adaptationQuestion(lang, !comfort.shoulders && !comfort.back)
                : voiceExample[lang]}
            </q>
          )
        })}
      </HomeHero>
      <section className="health" aria-label={t(copy.comfort)}>
        <ShieldPlus aria-hidden="true" />
        <div>
          <h2>{t(copy.adapt)}</h2>
          <p>{t(copy.adjust)}</p>
          <details className="note-languages">
            <summary>{t(copy.supported)}</summary>
            {Object.entries(documentLanguages).map(([code, name]) =>
              <bdi key={code} lang={code}>{name}</bdi>)}
          </details>
          <div role="status">
            {speaking && <p>{t(dictationStatus(speaking, 'comfort'))}</p>}
            {status && <p>{summary && <><bdi>{summary}</bdi> </>}{t(status)}</p>}
            <Badges t={t} explain disabled={reading} remove={id => {
              removePreference(id)
              noteScan.setState({ status: '', summary: undefined })
            }} />
            {swaps.length > 0 && <p className="swap-note">{swaps.map(swapLabel).join(' · ')}</p>}
            {(saved.summary || saved.guardrails.length > 0) && (
              <p>
                <bdi>{saved.summary}</bdi> <bdi>{t(saved.disclaimer)}</bdi>{' '}
                <button
                  className="clear-note"
                  disabled={reading}
                  onClick={() => {
                    savePreferences()
                    noteScan.setState({ status: '', summary: undefined })
                  }}
                >
                  {t(copy.clear)}
                </button>
              </p>
            )}
          </div>
          {!!saved.guardrails.length && (
            <button className="start-adapted" onClick={() => start(adaptedSeatedIds(comfort))}>
              {t(copy.adapted)} <ArrowUpRight size={16} />
            </button>
          )}
        </div>
        <div className="note-actions">
          <label className="pill scan-note">
            <Upload /> {t(copy.upload)}
            <input
              className="sr-only"
              type="file"
              disabled={busy}
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void readNote(file)
              }}
            />
          </label>
          <SpeakButton t={t} mic={mic} purpose="comfort" disabled={reading}
            status={status => noteScan.setState({ status, summary: undefined })}
            receive={({ text, language_code }) => void readSpokenNote(text, language_code)} />
          <button className="pill sample-note" disabled={busy} onClick={() => void readNote()}>
            <FileText /> {t(copy.sample)}
          </button>
        </div>
      </section>
      <CustomRoutine start={start} guardrails={saved.guardrails} t={t} language={voiceLanguage} mic={mic} />
      <section className="guided">
        <h2>{t(copy.guided)}</h2>
        <div className="flows">
          {flows.map(({ id, motif }) => {
            const { ids: queue, estimatedSeconds, swaps: adapted } = practicePlan(id, saved.guardrails)
            const { name, description: original } = homeFlowCopy(id, 'en-IN')
            // After a comfort swap the original description can name movements
            // that were replaced. Describe the adjustment with reviewed copy.
            const effects = adapted.length ? [...new Set(saved.guardrails
              .filter(tag => Object.hasOwn(protections, tag))
              .map(tag => protections[tag as keyof typeof protections].effect))] : []
            const description = effects.length ? effects.join(' · ') : original
            const { Icon, tone } = artwork[motif]
            return (
              <button
                className={'flow tone' + tone}
                key={id}
                onClick={() => start(id)}
              >
                <Branch n={tone} />
                <h3 lang={language}>{t(name)}</h3>
                <span className="meta">
                  <span className="flow-posture">
                    <Icon /> {t(queue.every(isSeated) ? copy.seated : copy.standing)}
                  </span>
                  <span><Clock3 />{homeMinutes(roundedMinutes(estimatedSeconds), t)}</span>
                  <i />
                  <span><Layers />{homePoses(queue.length, t)}</span>
                </span>
                <span className="flow-badge" lang={language}>{t(description)}</span>
                <span className="bottom">
                  {queue.some(id => isStandingPlaceholder(poses[id].slug)) ? (
                    <span className="voice-note">
                      <Headphones size={18} />
                      {t(copy.clips)}
                    </span>
                  ) : (
                    <span className="strip">
                      {queue.slice(0, 5).map((id, index) => (
                        <PosePoster key={index} pose={poses[id]} comfort={comfort} />
                      ))}
                      {queue.length > 5 && <b dir="ltr">+{queue.length - 5}</b>}
                    </span>
                  )}
                  <span className="play">
                    <Play size={16} fill="currentColor" />
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </section>
      {recent.length > 0 && (
        <details className="recent">
          <summary><History /> {t(copy.recent)} <ChevronDown /></summary>
          <ul>
            {recent.map(({ date, flow, custom, duration, correctionsFixed }, i) => (
              <li key={date + i}>
                <time dateTime={date}>
                  {new Date(date).toLocaleDateString(dateLocale, { day: 'numeric', month: 'short', numberingSystem: 'latn' })}
                </time>
                <strong dir="auto">{custom ? flow : recentTitle(flow, t)}</strong>
                <span>
                  {homeDuration(Math.floor(duration / 1000), t)} · {correctionsFixed}{' '}
                  {t(correctionsFixed === 1 ? copy.correction : copy.corrections)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <section className="quick">
        <h2>
          {t(copy.quick)} <small>{t(copy.single)}</small>
        </h2>
        {poseGroups.map(({ name, ids }) => (
          <div className="pose-group" key={name}>
            <h3>{t(name)}</h3>
            <div className="poses">
              {ids.map(id => {
                const p = poses[id]
                return (
                  <button key={p.slug} onClick={() => start([id])}>
                    <div className="poster">
                      <PosePoster pose={p} comfort={comfort} />
                      {isStandingPlaceholder(p.slug) && <small>{t(copy.clip)}</small>}
                    </div>
                    <div className="details">
                      <strong>{t(p.name)}</strong>
                      <p>{p.sanskrit === copy.cactus ? t(copy.cactus) : <bdi lang="sa-Latn">{p.sanskrit}</bdi>}</p>
                      {swaps.filter(swap => swap.from === p.slug).map(swap => (
                        <p className="swap-note" key={swap.from}>{swapLabel(swap)}</p>
                      ))}
                    </div>
                    <span className="pose-arrow"><ArrowUpRight aria-hidden="true" /></span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </section>
    </>
  )
}
