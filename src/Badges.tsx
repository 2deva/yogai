import { useStore } from 'zustand'
import { preferences } from './engine/guardrails'
export function Badges() {
  return useStore(preferences).guardrails.map((k) => (
    <small className="comfort" key={k}>
      {k[0]?.toUpperCase() + k.slice(1)}
    </small>
  ))
}
