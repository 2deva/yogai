import { useStore } from 'zustand'
import { preferences, savePreferences } from './engine/guardrails'
import { Badges } from './Badges'
import { noteScan, readNote } from './engine/healthNote'
import type { DocumentLanguage } from './engine/noteTypes'
import { formatElapsed, formatMinutes } from './duration'
import { recentSessions } from './practiceHistory'
import { comfortMode, swapLabel } from './engine/comfort'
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
  'en-IN': 'How much time is left?', 'hi-IN': 'कितना समय बचा है?', 'bn-IN': 'আর কত সময়?',
  'gu-IN': 'કેટલો સમય બાકી છે?', 'kn-IN': 'ಎಷ್ಟು ಸಮಯ ಉಳಿದಿದೆ?', 'ml-IN': 'എത്ര സമയം ബാക്കി?',
  'mr-IN': 'किती वेळ बाकी आहे?', 'od-IN': 'କେତେ ସମୟ ବାକି ଅଛି?', 'pa-IN': 'ਕਿੰਨਾ ਸਮਾਂ ਬਾਕੀ ਹੈ?',
  'ta-IN': 'எவ்வளவு நேரம் உள்ளது?', 'te-IN': 'ఇంకా ఎంత సమయం?',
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
  const adapted = comfort.balance && !comfort.shoulders ? flows[3] : flows[1]
  const recent = recentSessions().slice(0, 3)
  return (
    <>
      <section className="hero">
        <Landscape />
        <div>
          <h1>
            Find your <em>flow.</em>
          </h1>
          <p>Follow gentle voice cues in 11 Indian languages.</p>
          <div className="voice-example">
            <Mic size={15} aria-hidden="true" /> In practice, ask
            {language === 'unknown' ? <>
              <q lang="en-IN">{voiceExample['en-IN']}</q> · <q lang="te-IN">{voiceExample['te-IN']}</q>
            </> : <q lang={language}>{voiceExample[language]}</q>}
          </div>
          <div className="start-row">
            <button className="pill primary" onClick={() => start(trial)}>
              <Video /> Start live practice
            </button>
          </div>
        </div>
      </section>
      <section className="health" aria-label="Sarvam Vision">
        <ShieldPlus size={30} />
        <div>
          <h3>Scan a comfort note</h3>
          <p>Sarvam Vision reads your PDF or photo for exercise restrictions only.</p>
          <details className="note-languages">
            <summary>23 Indian languages supported</summary>
            {Object.entries(noteLanguages).filter(([code]) => code !== 'unknown').map(([code, name]) =>
              <bdi key={code} lang={code}>{name}</bdi>)}
          </details>
          <div role="status">
            {status && <p dir="auto">{status}</p>}
            <Badges explain />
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
            <button className="start-adapted" onClick={() => start(adapted.ids)}>
              Start adapted {adapted.name} <ArrowUpRight size={16} />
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
