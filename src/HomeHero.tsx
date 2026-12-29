import type { ReactNode } from 'react'
import { Mic, Video } from 'lucide-react'
import { Landscape } from './Art'
import { homeCopy as copy, originalText, type HomeText } from './homeCopy'

// React 19 runs the ref cleanup when Home unmounts. Without an observer,
// leave the sun and voice example at rest. Reduced motion is handled in CSS.
function observeHero(hero: HTMLElement | null) {
  if (!hero || typeof IntersectionObserver === 'undefined') return
  let inView = false
  const sync = () => hero.toggleAttribute('data-breathing', inView && !document.hidden)
  const observer = new IntersectionObserver(entries => {
    inView = entries[entries.length - 1].isIntersecting
    sync()
  })
  observer.observe(hero)
  document.addEventListener('visibilitychange', sync)
  return () => {
    observer.disconnect()
    document.removeEventListener('visibilitychange', sync)
  }
}

export function HomeHero({ children, onStart, t = originalText }: {
  children: ReactNode; onStart: () => void; t?: HomeText
}) {
  // Translate the title as a sentence so the accent can follow local word order.
  const title = t(copy.title)
  const accent = title.lastIndexOf(' ') + 1
  return (
    <section className="hero" ref={observeHero}>
      <div className="hero-intro">
        <span className="hero-kicker">
          <svg viewBox="0 0 44 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
            <path d="M2 11v2m5-5v8m5-12v16m5-12v8m5-14v20m5-16v12m5-9v6m5-8v10m5-6v2" />
          </svg>
          {t(copy.kicker)}
        </span>
        <h1>{title.slice(0, accent)}<em>{title.slice(accent)}</em></h1>
        <p>
          {t(copy.camera)}{' '}
          <span>{t(copy.guide)}</span>{' '}
          {t(copy.coaching)}
        </p>
      </div>
      <div className="hero-scene">
        <div className="hero-sun" />
        <Landscape />
        <img className="hero-instructor" src="/poses/seated-namaste.jpg" alt={t(copy.instructor)}
          width="720" height="720" fetchPriority="high" />
      </div>
      <div className="start-row">
        <button className="pill primary" onClick={onStart} aria-describedby="access-note">
          <Video /> {t(copy.start)}
        </button>
        <small id="access-note" className="access-note">
          {t(copy.access)}
        </small>
        <div className="voice-example">
          <Mic aria-hidden="true" />
          <span>{t(copy.ask)}</span>
          <div>{children}</div>
          <small>{t(copy.answers)}</small>
        </div>
      </div>
    </section>
  )
}
