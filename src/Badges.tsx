import { useStore } from 'zustand'
import { X } from 'lucide-react'
import { preferences } from './engine/guardrails'
import { originalText, protections, type HomeText } from './homeCopy'

export function Badges({ explain = false, remove, disabled, guardrails, t = originalText }: {
  t?: HomeText
  explain?: boolean
  remove?: (id: string) => void
  disabled?: boolean
  guardrails?: readonly string[]
}) {
  const saved = useStore(preferences)
  return (guardrails ?? saved.guardrails).map(id => {
    const copy = protections[id as keyof typeof protections]
    const label = copy ? t(copy.remove) : 'Remove ' + id
    return (
      <small className="comfort" key={id}>
        {copy ? t(explain ? copy.effect : copy.label) : id}
        {remove && (
          <button type="button" disabled={disabled} onClick={() => remove(id)} aria-label={label} title={label}>
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </small>
    )
  })
}
