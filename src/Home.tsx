import { useStore } from 'zustand'
import { preferences, removePreference, savePreferences } from './engine/guardrails'
import { Badges } from './Badges'
import { noteScan, readNote, readSpokenNote } from './engine/healthNote'
import { SpeakButton, useDictation } from './Dictation'
import { CustomRoutine } from './CustomRoutine'
import { documentLanguages } from './engine/noteTypes'
import { formatElapsed, formatMinutes } from './duration'
import { recentSessions } from './practiceHistory'
import { adaptedSeatedIds, comfortMode, practicePlan, swapLabel } from './engine/comfort'
import { flowLabel } from './engine/scripts/flows'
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
  { name: 'Seated', ids: poseIds.filter(isSeated) },
  { name: 'Standing', ids: poseIds.filter(id => !isSeated(id)) },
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

export function Home({ start, language = 'unknown', exit }: {
  start: (request: PracticeRequest) => void; language?: Language; exit?: AbortSignal
}) {
  const saved = useStore(preferences)
  const { reading, status } = useStore(noteScan)
  const mic = useDictation(exit)
  const speaking = mic.capture?.purpose === 'comfort' ? mic.capture.phase : undefined
  const busy = reading || !!speaking
  const comfort = comfortMode(saved.guardrails)
  const { swaps } = comfort
  const code = language === 'unknown' ? 'en-IN' : language
  const firstExample = exampleOrder.indexOf(code)
  const recent = recentSessions().slice(0, 3)
  return (
    <>
      <HomeHero onStart={() => start(trial)}>
        {exampleOrder.map((_, index) => {
          const lang = exampleOrder[(firstExample + index) % exampleOrder.length]
          // Start every animation on the same loop, with only the first quote exposed to readers.
          return (
            <q key={lang} lang={lang} aria-hidden={index > 0 || undefined}
              style={{ animationDelay: `${index * 3 - 0.45}s` }}>
              {saved.guardrails.length
                ? adaptationQuestion(lang, !comfort.shoulders && !comfort.back)
                : voiceExample[lang]}
            </q>
          )
        })}
      </HomeHero>
      <section className="health" aria-label="Comfort note">
        <ShieldPlus aria-hidden="true" />
        <div>
          <h2>Adapt yoga to your comfort</h2>
          <p>We’ll adjust poses around pain or injury. Share what to avoid in a PDF, photo or voice note.</p>
          <details className="note-languages">
            <summary>22 Indian languages + English</summary>
            {Object.entries(documentLanguages).map(([code, name]) =>
              <bdi key={code} lang={code}>{name}</bdi>)}
          </details>
          <div role="status">
            {speaking && <p>{speaking === 'opening' ? 'Waiting for microphone…' : speaking === 'sending'
              ? 'Writing your note…' : 'Listening for up to 15 seconds. Tap to stop.'}</p>}
            {status && <p dir="auto">{status}</p>}
            <Badges explain disabled={reading} remove={id => {
              removePreference(id)
              noteScan.setState({ status: '' })
            }} />
            {swaps.length > 0 && <p className="swap-note">{swaps.map(swapLabel).join(' · ')}</p>}
            {(saved.summary || saved.guardrails.length > 0) && (
              <p>
                <bdi>{saved.summary}</bdi> {saved.disclaimer}{' '}
                <button
                  className="clear-note"
                  disabled={reading}
                  onClick={() => {
                    savePreferences()
                    noteScan.setState({ status: '' })
                  }}
                >
                  Clear note
                </button>
              </p>
            )}
          </div>
          {!!saved.guardrails.length && (
            <button className="start-adapted" onClick={() => start(adaptedSeatedIds(comfort))}>
              Start adapted seated practice <ArrowUpRight size={16} />
            </button>
          )}
        </div>
        <div className="note-actions">
          <label className="pill scan-note">
            <Upload /> Upload a note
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
          <SpeakButton mic={mic} purpose="comfort" disabled={reading}
            status={status => noteScan.setState({ status })}
            receive={({ text, language_code }) => void readSpokenNote(text, language_code)} />
          <button className="pill sample-note" disabled={busy} onClick={() => void readNote()}>
            <FileText /> Try a sample
          </button>
        </div>
      </section>
      <CustomRoutine start={start} guardrails={saved.guardrails} language={language} mic={mic} />
      <section className="guided">
        <h2>Guided flows</h2>
        <div className="flows">
          {flows.map(({ id, motif }) => {
            const { ids: queue, estimatedSeconds } = practicePlan(id, saved.guardrails)
            const { name, description } = homeFlowCopy(id, language)
            const { Icon, tone } = artwork[motif]
            return (
              <button
                className={'flow tone' + tone}
                key={id}
                onClick={() => start(id)}
              >
                <Branch n={tone} />
                <h3 lang={code}>{name}</h3>
                <span className="meta">
                  <span className="flow-posture">
                    <Icon /> {queue.every(isSeated) ? 'Seated' : 'Standing'}
                  </span>
                  <Clock3 />
                  {formatMinutes(estimatedSeconds)} <i />
                  <Layers />
                  {queue.length} poses
                </span>
                <span className="flow-badge" lang={code}>{description}</span>
                <span className="bottom">
                  {queue.some(id => isStandingPlaceholder(poses[id].slug)) ? (
                    <span className="voice-note">
                      <Headphones size={18} />
                      Follow the seated cues.<br />Clips show standing poses.
                    </span>
                  ) : (
                    <span className="strip">
                      {queue.slice(0, 5).map((id, index) => (
                        <PosePoster key={index} pose={poses[id]} comfort={comfort} />
                      ))}
                      {queue.length > 5 && <b>+{queue.length - 5}</b>}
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
          <summary><History /> Recent sessions <ChevronDown /></summary>
          <ul>
            {recent.map(({ date, flow, duration, correctionsFixed }, i) => (
              <li key={date + i}>
                <time dateTime={date}>{new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</time>
                <strong>{flowLabel(flow, language)}</strong>
                <span>{formatElapsed(duration)} · {correctionsFixed} {correctionsFixed === 1 ? 'correction' : 'corrections'} fixed</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <section className="quick">
        <h2>
          Quick practice <small>Single poses</small>
        </h2>
        {poseGroups.map(({ name, ids }) => (
          <div className="pose-group" key={name}>
            <h3>{name}</h3>
            <div className="poses">
              {ids.map(id => {
                const p = poses[id]
                return (
                  <button key={p.slug} onClick={() => start([id])}>
                    <div className="poster">
                      <PosePoster pose={p} comfort={comfort} />
                      {isStandingPlaceholder(p.slug) && <small>Standing clip</small>}
                    </div>
                    <div className="details">
                      <strong>{p.name}</strong>
                      <p>{p.sanskrit}</p>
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
