import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { AudioLines, Check, ChevronDown, Globe2, LoaderCircle } from 'lucide-react'
import { Lotus } from './Art'
import { Home, trial } from './Home'
import type { Language, PracticeRequest } from './catalog'
import { documentLanguages, type DocumentLanguage } from './engine/noteTypes'
import { homeCopy as copy, homeSources, homeText, type HomeText } from './homeCopy'
import {
  cachedHomeTranslation, homeDirection, readHomeLanguage, saveHomeLanguage, translateHome,
} from './homeTranslation'

const codes = Object.keys(documentLanguages) as DocumentLanguage[]
const names = new Intl.DisplayNames('en', { type: 'language' })

function ScreenLanguage({ language, t, loading, choose }: {
  language: DocumentLanguage; t: HomeText; loading: boolean; choose: (code: DocumentLanguage) => void
}) {
  const picker = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const options = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<number | null>(null)
  const open = active !== null
  const name = language === 'en-IN' ? 'English' : documentLanguages[language]
  const label = t(copy.screen) + ': ' + name

  useLayoutEffect(() => {
    if (active !== null) options.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
  }, [active])

  useEffect(() => {
    if (!open) return
    function outside(event: Event) {
      if (!picker.current?.contains(event.target as Node)) setActive(null)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  function close() {
    setActive(null)
    trigger.current?.focus()
  }

  return (
    <div className="screen-picker" dir={homeDirection(language)} ref={picker} onKeyDown={event => {
      if (event.key === 'Escape' && open) {
        event.preventDefault()
        close()
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const step = event.key === 'ArrowDown' ? 1 : -1
        setActive(active === null ? codes.indexOf(language) : (active + step + codes.length) % codes.length)
      } else if (open && (event.key === 'Home' || event.key === 'End')) {
        event.preventDefault()
        setActive(event.key === 'Home' ? 0 : codes.length - 1)
      }
    }}>
      <button ref={trigger} className="pill screen-language" title={label} aria-label={label}
        aria-haspopup="listbox" aria-expanded={open} aria-controls="screen-options"
        onClick={() => setActive(open ? null : codes.indexOf(language))}>
        {loading ? <LoaderCircle className="translating" /> : <Globe2 />}
        <bdi>{name}</bdi>
        <ChevronDown />
      </button>
      <div className="language-popover" hidden={!open}>
        <h2 id="screen-heading">{t(copy.screen)}</h2>
        <p id="screen-scope">{t(copy.scope)}</p>
        <div ref={options} role="listbox" id="screen-options" aria-labelledby="screen-heading" aria-describedby="screen-scope">
          {codes.map((code, index) => (
            <button key={code} type="button" role="option" aria-selected={code === language}
              tabIndex={active === index ? 0 : -1} onClick={() => { close(); choose(code) }}>
              <bdi lang={code}>{documentLanguages[code]}</bdi>
              {code !== 'en-IN' && <small lang="en">{names.of(code === 'od-IN' ? 'or' : code.split('-')[0])}</small>}
              {code === language && <Check size={16} />}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function initialScreen() {
  const saved = readHomeLanguage()
  const cached = cachedHomeTranslation(homeSources(saved), saved)
  const language = cached ? saved : 'en-IN'
  return { language, t: homeText(language, cached), pending: cached ? undefined : saved }
}

export function HomePage({ start, home, voiceLanguage, exit }: {
  start: (request: PracticeRequest, demo?: boolean) => void
  home: () => void; voiceLanguage: Language; exit: AbortSignal
}) {
  const [screen, setScreen] = useState(initialScreen)
  const { language, t, pending } = screen
  const [failed, setFailed] = useState(false)
  const direction = homeDirection(language)

  useEffect(() => {
    if (!pending) return
    const controller = new AbortController()
    const signal = AbortSignal.any([controller.signal, exit])
    const display = (lines: ReadonlyMap<string, string>) => {
      if (signal.aborted) return
      saveHomeLanguage(pending)
      setScreen({ language: pending, t: homeText(pending, lines), pending: undefined })
    }
    translateHome(homeSources(pending), pending, signal).then(lines => {
      if (signal.aborted) return
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        document.startViewTransition(() => flushSync(() => display(lines)))
      else display(lines)
    }).catch(() => {
      if (signal.aborted) return
      setScreen(current => ({ ...current, pending: undefined }))
      setFailed(true)
    })
    return () => controller.abort()
  }, [pending, exit])

  useEffect(() => {
    if (!failed) return
    const timer = window.setTimeout(() => setFailed(false), 5000)
    return () => window.clearTimeout(timer)
  }, [failed])

  return (
    <>
      <header>
        <nav className="home-shell">
          <button className="brand" onClick={home}>
            <Lotus />
            <span>YOGAI<small aria-hidden="true">Powered by Sarvam AI</small></span>
          </button>
          <div className="actions" lang={language}>
            <ScreenLanguage language={language} t={t} loading={!!pending} choose={target => {
              setFailed(false)
              setScreen(current => ({ ...current, pending: target }))
            }} />
            <button className="pill try-demo" dir={direction} onClick={() => start(trial, true)}>
              <AudioLines /> {t(copy.demo)}
            </button>
            <div role="status" dir={direction} className={failed ? 'language-notice' : 'sr-only'}>
              {failed ? t(copy.unavailable) : pending ? t(copy.loading) : ''}
            </div>
          </div>
        </nav>
      </header>
      <main className="home-shell" lang={language} dir={direction}>
        <Home start={start} exit={exit} language={language} t={t} voiceLanguage={voiceLanguage} />
      </main>
    </>
  )
}
