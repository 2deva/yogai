import { createStore } from 'zustand/vanilla'
import { useStore } from 'zustand'
import { Mic, Square, X } from 'lucide-react'
import { dictateClip, recordClip, type ClipPurpose, type Dictation } from './voice/dictateClient'

type Capture = { controller: AbortController; purpose: ClipPurpose; phase: 'opening' | 'recording' | 'sending'; stop?: () => void }

// Both Home controls share a single recording, including the permission prompt.
const activeClip = createStore<{ capture?: Capture }>(() => ({}))

function cancel() {
  activeClip.getState().capture?.controller.abort()
}

export function useDictation(exit?: AbortSignal) {
  const { capture } = useStore(activeClip)
  async function speak(purpose: ClipPurpose, receive: (result: Dictation) => void, status: (message: string) => void) {
    if (activeClip.getState().capture || exit?.aborted) return
    const controller = new AbortController()
    const signal = exit ? AbortSignal.any([controller.signal, exit]) : controller.signal
    const update = (phase: Capture['phase'], stop?: () => void) =>
      activeClip.setState({ capture: { controller, purpose, phase, stop } })
    function clear() {
      if (activeClip.getState().capture?.controller === controller) activeClip.setState({ capture: undefined })
    }
    signal.addEventListener('abort', clear, { once: true })
    window.addEventListener('pagehide', cancel, { once: true, signal })
    update('opening')
    status('')
    let recorded = false
    try {
      const clip = await recordClip(signal, stop => update('recording', stop))
      signal.throwIfAborted()
      recorded = true
      update('sending')
      const result = await dictateClip(clip, purpose, signal)
      if (!signal.aborted) receive(result)
    } catch {
      if (!signal.aborted) status(recorded ? 'Couldn’t hear that clearly. Please try again.'
        : purpose === 'routine' ? 'Microphone unavailable. You can type your request.'
        : 'Microphone unavailable. You can still upload a note.')
    } finally {
      controller.abort()
    }
  }
  return { capture, speak, cancel }
}

export type HomeMic = ReturnType<typeof useDictation>

export function SpeakButton({ mic, purpose, disabled, receive, status }: {
  mic: HomeMic
  purpose: ClipPurpose
  disabled?: boolean
  receive: (result: Dictation) => void
  status: (message: string) => void
}) {
  const active = mic.capture?.purpose === purpose ? mic.capture : undefined
  const label = active?.phase === 'opening' ? 'Cancel' : active?.phase === 'recording' ? 'Stop recording'
    : active?.phase === 'sending' ? 'Writing…' : purpose === 'comfort' ? 'Speak a note' : 'Speak your request'
  const Icon = active?.phase === 'recording' ? Square : active?.phase === 'opening' ? X : Mic
  return (
    <button type="button" className="pill speak-clip" aria-label={label} title={label}
      aria-pressed={active?.phase === 'recording'}
      disabled={active ? active.phase === 'sending' : disabled || !!mic.capture}
      onClick={() => active ? (active.stop ?? mic.cancel)() : void mic.speak(purpose, receive, status)}>
      <Icon aria-hidden="true" />
      <span className={purpose === 'routine' ? 'sr-only' : undefined}>{label}</span>
    </button>
  )
}
