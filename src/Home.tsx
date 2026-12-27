import { useStore } from 'zustand'
import { preferences, removePreference, savePreferences } from './engine/guardrails'
import { Badges } from './Badges'
import { noteScan, readNote } from './engine/healthNote'
import type { DocumentLanguage } from './engine/noteTypes'
import { formatElapsed, formatMinutes } from './duration'
import { recentSessions } from './practiceHistory'
import { adaptedSeatedIds, comfortMode, swapLabel } from './engine/comfort'
import { PosePoster } from './ComfortPose'
import { practicePlan } from './engine/sessionMachine'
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
  Video,
  Mic,
} from 'lucide-react'
import { flows, isStandingPlaceholder, languages, poses, type Language } from './catalog'
import { Branch, Landscape, Lotus } from './Art'
export const trial = flows[0].ids
const artwork = {
  sun: { Icon: Sun, tone: 0 },
  leaf: { Icon: Leaf, tone: 1 },
  lotus: { Icon: Lotus, tone: 2 },
}

export const voiceExample: Record<Exclude<Language, 'unknown'>, string> = {
  'en-IN': 'How can I relax my shoulders?', 'hi-IN': 'कंधों को कैसे ढीला छोड़ूँ?',
  'bn-IN': 'কাঁধ কীভাবে শিথিল করব?', 'gu-IN': 'ખભા કેવી રીતે ઢીલા મૂકું?',
  'kn-IN': 'ಭುಜಗಳನ್ನು ಹೇಗೆ ಸಡಿಲಗೊಳಿಸಲಿ?', 'ml-IN': 'തോളുകൾ എങ്ങനെ അയയ്ക്കാം?',
  'mr-IN': 'खांदे सैल कसे सोडू?', 'od-IN': 'କାନ୍ଧ କେମିତି ଢିଲା କରିବି?',
  'pa-IN': 'ਮੋਢੇ ਢਿੱਲੇ ਕਿਵੇਂ ਛੱਡਾਂ?', 'ta-IN': 'தோள்களை எப்படித் தளர்த்துவது?',
  'te-IN': 'భుజాలను ఎలా సడలించాలి?',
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

const noteLanguages = {
  ...languages, 'as-IN': 'অসমীয়া', 'brx-IN': 'बड़ो', 'doi-IN': 'डोगरी', 'kok-IN': 'कोंकणी',
  'ks-IN': 'کٲشُر', 'mai-IN': 'मैथिली', 'mni-IN': 'ꯃꯤꯇꯩꯂꯣꯟ', 'ne-IN': 'नेपाली', 'sa-IN': 'संस्कृतम्',
  'sat-IN': 'ᱥᱟᱱᱛᱟᱲᱤ', 'sd-IN': 'سنڌي', 'ur-IN': 'اردو',
} satisfies Record<DocumentLanguage, string>

export function Home({ start, language = 'unknown' }: { start: (ids: number[]) => void; language?: Language }) {
  const saved = useStore(preferences)
  const { reading, status } = useStore(noteScan)
  const comfort = comfortMode(saved.guardrails)
  const { swaps } = comfort
  const examples = language === 'unknown' ? ['en-IN', 'te-IN'] as const : [language]
  const recent = recentSessions().slice(0, 3)
  return (
    <>
      <section className="hero">
        <Landscape />
        <div>
          <h1>
            Find your <em>flow.</em>
          </h1>
          <p>Follow gentle voice cues in 11 languages.</p>
          <div className="voice-example">
            <Mic size={15} aria-hidden="true" /> In practice, ask
            {examples.map(code => (
              <q key={code} lang={code}>{saved.guardrails.length
                ? adaptationQuestion(code, !comfort.shoulders && !comfort.back)
                : voiceExample[code]}</q>
            ))}
          </div>
          <div className="start-row">
            <button className="pill primary" onClick={() => start(trial)}>
              <Video /> Try seated coaching
            </button>
          </div>
          <small className="access-note">Stay seated. We’ll ask for camera and microphone access.</small>
        </div>
      </section>
      <section className="health" aria-label="Sarvam Vision">
        <ShieldPlus size={30} />
        <div>
          <h3>Scan a comfort note</h3>
          <p>Sarvam Vision reads your PDF or photo for exercise restrictions only.</p>
          <details className="note-languages">
            <summary>22 Indian languages + English</summary>
            {Object.entries(noteLanguages).filter(([code]) => code !== 'unknown').map(([code, name]) =>
              <bdi key={code} lang={code}>{name}</bdi>)}
          </details>
          <div role="status">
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
                  Clear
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
            <Upload /> Scan note
            <input
              className="sr-only"
              type="file"
              disabled={reading}
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void readNote(file)
              }}
            />
          </label>
          <button className="pill" disabled={reading} onClick={() => void readNote()}>
            <FileText /> Try a sample
          </button>
        </div>
      </section>
      <section>
        <h2>Guided flows</h2>
        <div className="flows">
          {flows.map(({ name, ids, motif, badge }) => {
            const queue = practicePlan(ids, saved.guardrails).ids
            const { Icon, tone } = artwork[motif]
            // The short beginner flows include time for a guided setup and
            // release on each side. Longer flows retain their hold estimates.
            const guidance = badge ? 5 : 0
            const seconds = queue.reduce(
              (s, id) =>
                s + (poses[id].activeScreenSide ? 2 : 1) * (poses[id].holdSeconds + guidance),
              0,
            )
            return (
              <button
                className={'flow tone' + tone + (badge ? ' featured' : '')}
                key={name}
                onClick={() => start(ids)}
              >
                <Branch n={tone} />
                <span className="flowIcon">
                  <Icon />
                  {badge && <span className="flow-badge">{badge}</span>}
                </span>
                <h3>{name}</h3>
                <span className="meta">
                  <Clock3 />
                  {formatMinutes(seconds)} <i />
                  <Layers />
                  {ids.length} poses
                </span>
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
                      {ids.length > 5 && <b>+{ids.length - 5}</b>}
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
          <summary>Recent sessions</summary>
          <ul>
            {recent.map(({ date, flow, duration, correctionsFixed }, i) => (
              <li key={date + i}>
                <time dateTime={date}>{new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</time>
                <strong>{flow}</strong>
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
        <div className="poses">
          {poses.map((p, i) => (
            <button key={p.slug} onClick={() => start([i])}>
              <div className="poster">
                <PosePoster pose={p} comfort={comfort} />
                {isStandingPlaceholder(p.slug) && <small>Standing clip</small>}
                <span>
                  <ArrowUpRight size={16} />
                </span>
              </div>
              <div className="details">
                <strong>{p.name}</strong>
                <p>{p.sanskrit}</p>
                {swaps.filter(swap => swap.from === p.slug).map(swap => (
                  <p className="swap-note" key={swap.from}>{swapLabel(swap)}</p>
                ))}
              </div>
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
