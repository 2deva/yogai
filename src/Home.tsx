import { useStore } from 'zustand'
import { preferences, savePreferences } from './engine/guardrails'
import { Badges } from './Badges'
import { useState } from 'react'
import {
  ArrowUpRight,
  Clock3,
  Layers,
  Sun,
  Leaf,
  Play,
  Upload,
  ShieldPlus,
} from 'lucide-react'
import { flows, poses, type Language } from './catalog'
import { vision } from './voice/sarvamClient'
import { Branch, Landscape, Lotus } from './Art'
export function Home({
  start,
  language,
}: {
  start: (ids: number[]) => void
  language: Language
}) {
  const saved = useStore(preferences)
  const [note, setNote] = useState('')
  return (
    <>
      <section className="hero">
        <Landscape />
        <div>
          <h1>
            Find your <em>flow.</em>
          </h1>
          <p>Your voice-first yoga coach in 11 Indian languages.</p>
        </div>
      </section>
      <section>
        <h2>Guided flows</h2>
        <div className="flows">
          {flows.map(({ name, ids }, i) => {
            const seconds = ids.reduce(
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
                  {seconds / 60} min <i />
                  <Layers />
                  {ids.length} poses
                </span>
                <span className="bottom">
                  <span className="strip">
                    {ids.slice(0, 5).map((id) => (
                      <img
                        key={id}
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
              </div>
            </button>
          ))}
        </div>
      </section>
      <section className="health">
        <ShieldPlus size={30} />
        <div>
          <h3>Health Note Guardrail</h3>
          <p>
            Optional · Share a PDF or image with Sarvam for comfort preferences
            only, never a diagnosis.
          </p>
          <p role="status">{note}</p>
          <Badges />
          {(saved.summary || saved.guardrails.length > 0) && (
            <>
              <p>
                {saved.summary} {saved.disclaimer}
              </p>
              <button
                onClick={() => {
                  savePreferences()
                  setNote('')
                }}
              >
                Clear
              </button>
            </>
          )}
        </div>
        <label className="pill">
          <Upload size={17} /> Upload note
          <input
            className="sr-only"
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              e.target.value = ''
              if (f.size > 8 * 1024 * 1024)
                return setNote('Choose a file up to 8 MB.')
              setNote('Reading note…')
              const r = await vision(f, language)
              if (!r.offline) savePreferences(r)
              setNote(
                r.offline
                  ? 'Offline · Note analysis unavailable.'
                  : r.guardrails.length || r.summary
                    ? ''
                    : 'No comfort preferences found.',
              )
            }}
          />
        </label>
      </section>
    </>
  )
}
