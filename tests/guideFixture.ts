import { expect, vi } from 'vitest'
import { createStore } from 'zustand/vanilla'
import type { Language } from '../src/catalog'
import { beat, snapshot } from '../src/engine/coaching'
import { control } from '../src/engine/conductor'
import type { RuleFeedback } from '../src/engine/reinforcement'
import type { SessionState } from '../src/engine/sessionMachine'
import { cueKeyFor } from '../src/voice/cues'
import { cues } from '../src/voice/cueLibrary'
import { Playback } from '../src/voice/playback'
import { connectGuide } from '../src/voice/sessionGuide'

// Drive the same Zustand subscription and audio adapter used by the UI.
// Sources only end when the test explicitly signals onended, independently
// of the hold clock. Their buffers remember which text/MP3 was requested.
export function studio(state: SessionState, language: Language = 'en-IN') {
  vi.useFakeTimers()
  const store = createStore(() => state)
  const player = new Playback()
  const options = { enabled: true, micOn: false, framed: true, steady: true, language, issue: null as string | null, rules: undefined as RuleFeedback[] | undefined }
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    if (url !== '/api/tts') {
      const [, , , code, file] = url.split('/')
      const bytes = cues[code]?.[file?.replace(/\.mp3$/, '')]?.bytes
      return new Response(url.padEnd(bytes ?? 0))
    }
    return Response.json({ audios: [Buffer.from(JSON.parse(String(init.body)).text).toString('base64')] })
  })
  vi.stubGlobal('fetch', fetcher)
  const heard: string[] = []
  let active = 0
  let end!: () => void
  const context = {
    state: 'running',
    decodeAudioData: async (data: ArrayBuffer) => {
      const label = new TextDecoder().decode(data).trimEnd()
      const short = ['lower_arms', 'release_gently'].some(key => {
        const entry = cues[options.language]?.[key]
        return label === entry?.text || label === entry?.url
      })
      // Round up the longest bundled shoulder instruction (Telugu).
      return { label, duration: short ? 1.8 : label.endsWith('/limit_shoulders.mp3') ? 5.3 : 4 }
    },
    createBufferSource() {
      const source = {
        buffer: { label: '' },
        onended: null as (() => void) | null,
        connect() {},
        start() {
          heard.push(source.buffer.label)
          expect(++active).toBe(1)
          end = () => { source.stop(); source.onended?.() }
        },
        stop() { expect(--active).toBe(0) },
      }
      return source
    },
  } as unknown as AudioContext
  const view = () => {
    const live = {
      cue: options.issue, steadyCue: options.steady ? options.issue : null,
      cueKey: options.issue ? cueKeyFor(options.issue, 60) : null,
      score: options.framed ? options.issue ? 60 : 100 : null,
      language: options.language, demo: state.simulated,
    }
    const current = beat(store.getState(), live)
    return {
      enabled: options.enabled, micOn: options.micOn, context, language: options.language, guardrails: store.getState().comfort.guardrails, rules: options.rules,
      steadyCue: live.steadyCue, beat: current,
      snapshot: (language: Language) => snapshot(store.getState(), current, {
        ...live, language, framing: options.framed ? 'full' : 'none', guardrails: store.getState().comfort.guardrails,
      }),
    }
  }
  let spokenCue: string | null | undefined
  const guide = connectGuide(store, player, {
    view, unavailable: vi.fn(),
    started: (_, cue) => { spokenCue = cue },
    ended: () => { spokenCue = undefined },
  })
  const step = async (ms = 0) => {
    vi.advanceTimersByTime(ms)
    guide.step()
    await vi.advanceTimersByTimeAsync(0)
    expect(active).toBe(player.activeAudioCount)
  }
  const command = (action: string) => {
    guide.interrupt()
    store.setState(s => control(s, action, performance.now()))
  }
  return {
    store, state: store.getState, guide, player, context, step, command, options,
    get spokenCue() { return spokenCue },
    end: () => end(), heard, fetcher, view,
  }
}
