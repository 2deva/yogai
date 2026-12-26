import { useStore } from 'zustand'
import { preferences } from './engine/guardrails'
const effects: Record<string, string> = {
  'shoulder-gentle': 'Arms at or below shoulder height',
  'balance-support': 'No balance holds',
  'knee-gentle': 'Shallower knee bends',
  'back-gentle': 'Gentler torso bends',
}

export function Badges({ explain = false }: { explain?: boolean }) {
  return useStore(preferences).guardrails.map((k) => (
    <small className="comfort" key={k}>
      {explain ? effects[k] ?? k : k === 'shoulder-gentle'
        ? 'Adapted for shoulder comfort'
        : k === 'balance-support' ? 'No balance holds'
        : k === 'knee-gentle' ? 'Gentle knees'
        : k === 'back-gentle' ? 'Gentle back' : k}
    </small>
  ))
}
