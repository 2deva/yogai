import { useStore } from 'zustand'
import { preferences, savePreferences } from './engine/guardrails'
import { Badges } from './Badges'
import { noteScan, readNote } from './engine/healthNote'
import { formatMinutes } from './duration'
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
  Video,
} from 'lucide-react'
import { flows, poses, type Language } from './catalog'
import { Branch, Landscape, Lotus } from './Art'
export const trial = [0, 1]

export function Home({
  start,
  language,
}: {
  start: (ids: number[]) => void
  language: Language
}) {
  const saved = useStore(preferences)
  const { reading, status } = useStore(noteScan)
  const plan = practicePlan(trial, saved.guardrails)
  return (
    <>
      <section className="hero">
        <Landscape />
        <div>
          <h1>
            Find your <em>flow.</em>
          </h1>
          <p>Your voice-first yoga coach in 11 Indian languages.</p>
          <div className="start-row">
            <button className="pill primary" onClick={() => start(trial)}>
              <Video /> Start live practice
            </button>
            <div>
              <strong>{plan.ids.map(id => poses[id].name).join(' → ')}</strong>
              <small>Uses camera and microphone</small>
            </div>
          </div>
        </div>
      </section>
      <section className="health" aria-label="Sarvam Vision">
        <ShieldPlus size={30} />
        <div>
          <h3>Sarvam Vision</h3>
          <p>Adapt your practice with a physio note. Sarvam reads the PDF or image for comfort preferences only.</p>
          <div role="status">
            {status && <p>{status}</p>}
            <Badges />
            {plan.adaptationReason && <p className="swap-note">Raised Arms → Five-Pointed Star</p>}
            {(saved.summary || saved.guardrails.length > 0) && (
              <p>
                {saved.summary} {saved.disclaimer}{' '}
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
        </div>
        <div className="note-actions">
          <button className="pill sample" disabled={reading} onClick={() => void readNote(language)}>
            <FileText /> Try Hindi sample
          </button>
          <label className="pill">
            <Upload /> Upload note
            <input
              className="sr-only"
              type="file"
              disabled={reading}
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (file) void readNote(language, file)
              }}
            />
          </label>
        </div>
      </section>
      <section>
        <h2>Guided flows</h2>
        <div className="flows">
          {flows.map(({ name, ids }, i) => {
            const queue = practicePlan(ids, saved.guardrails).ids
            const seconds = queue.reduce(
              (s, id) =>
                s + (poses[id].activeScreenSide ? 2 : 1) * poses[id].holdSeconds,
              0,
            )
            return (
              <button
                className={'flow tone' + i}
                key={name}
                onClick={() => start(ids)}
              >
                <Branch n={i} />
                <span className="flowIcon">
                  {i === 0 ? <Sun /> : i === 1 ? <Leaf /> : <Lotus size={27} />}
                </span>
                <h3>{name}</h3>
                <span className="meta">
                  <Clock3 />
                  {formatMinutes(seconds)} <i />
                  <Layers />
                  {ids.length} poses
                </span>
                <span className="bottom">
                  <span className="strip">
                    {queue.slice(0, 5).map((id, index) => (
                      <img
                        key={index}
                        src={'/poses/' + poses[id].slug + '.jpg'}
                        alt=""
                      />
                    ))}
                    {ids.length > 5 && <b>+5</b>}
                  </span>
                  <span className="play">
                    <Play size={16} fill="currentColor" />
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </section>
      <section className="quick">
        <h2>
          Quick practice <small>Single poses</small>
        </h2>
        <div className="poses">
          {poses.map((p, i) => (
            <button key={p.slug} onClick={() => start([i])}>
              <div className="poster">
                <img alt="" src={'/poses/' + p.slug + '.jpg'} />
                <span>
                  <ArrowUpRight size={16} />
                </span>
              </div>
              <div className="details">
                <strong>{p.name}</strong>
                <p>{p.sanskrit}</p>
                {p.slug === 'raised-arms' && plan.adaptationReason &&
                  <p className="swap-note">Replaced by Five-Pointed Star</p>}
              </div>
            </button>
          ))}
        </div>
      </section>
    </>
  )
}
