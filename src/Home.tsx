import { useStore } from 'zustand'
import { preferences, savePreferences } from './engine/guardrails'
import { Badges } from './Badges'
import { noteScan, readNote } from './engine/healthNote'
import { formatElapsed, formatMinutes } from './duration'
import { recentSessions } from './practiceHistory'
import { comfortMode, swapLabel } from './engine/comfort'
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
} from 'lucide-react'
import { flows, isStandingPlaceholder, poses } from './catalog'
import { Branch, Landscape, Lotus } from './Art'
export const trial = flows[0].ids
const artwork = {
  sun: { Icon: Sun, tone: 0 },
  leaf: { Icon: Leaf, tone: 1 },
  lotus: { Icon: Lotus, tone: 2 },
}

export function Home({ start }: { start: (ids: number[]) => void }) {
  const saved = useStore(preferences)
  const { reading, status } = useStore(noteScan)
  const { swaps } = comfortMode(saved.guardrails)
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
          <h3>Sarvam Vision</h3>
          <p>Have knee or shoulder pain? Scan a note or try a sample.<br />
            Sarvam reads your PDF or image for comfort preferences only.</p>
          <div role="status">
            {status && <p>{status}</p>}
            <Badges />
            {swaps.map(swap => <p key={swap.from} className="swap-note">{swapLabel(swap)}</p>)}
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
          <button className="pill sample" disabled={reading} onClick={() => void readNote()}>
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
                if (file) void readNote(file)
              }}
            />
          </label>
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
                        <img
                          key={index}
                          src={'/poses/' + poses[id].slug + '.jpg'}
                          alt=""
                        />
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
                <img alt="" src={'/poses/' + p.slug + '.jpg'} />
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
