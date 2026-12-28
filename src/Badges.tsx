import { useStore } from 'zustand'
import { X } from 'lucide-react'
import { preferences } from './engine/guardrails'
import type { legacyTags } from './engine/noteTypes'

const protections = {
  'shoulder-gentle': {
    label: 'Adapted for shoulder comfort', effect: 'Arms at or below shoulder height', remove: 'Remove shoulder protection',
  },
  'balance-support': {
    label: 'No balance holds', effect: 'No balance holds', remove: 'Remove balance support',
  },
  'knee-gentle': {
    label: 'Gentle knees', effect: 'Shallower knee bends', remove: 'Remove knee protection',
  },
  'back-gentle': {
    label: 'Gentle back', effect: 'Gentler torso bends', remove: 'Remove back protection',
  },
} satisfies Record<keyof typeof legacyTags, { label: string; effect: string; remove: string }>

export function Badges({ explain = false, remove, disabled, guardrails }: {
  explain?: boolean
  remove?: (id: string) => void
  disabled?: boolean
  guardrails?: readonly string[]
}) {
  const saved = useStore(preferences)
  return (guardrails ?? saved.guardrails).map(id => {
    const copy = protections[id as keyof typeof protections]
    const label = copy?.remove ?? 'Remove ' + id
    return (
      <small className="comfort" key={id}>
        {(explain ? copy?.effect : copy?.label) ?? id}
        {remove && (
          <button type="button" disabled={disabled} onClick={() => remove(id)} aria-label={label} title={label}>
            <X size={14} aria-hidden="true" />
          </button>
        )}
      </small>
    )
  })
}
