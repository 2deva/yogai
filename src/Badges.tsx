import { useStore } from 'zustand'
import { preferences } from './engine/guardrails'
export function Badges() {
  return useStore(preferences).guardrails.map((k) => (
    <small className="comfort" key={k}>
      {k === 'shoulder-gentle'
        ? 'Adapted for shoulder comfort'
        : k === 'balance-support' ? 'No balance holds'
        : k === 'knee-gentle' ? 'Gentle knees'
        : k === 'back-gentle' ? 'Gentle back' : k}
    </small>
  ))
}
