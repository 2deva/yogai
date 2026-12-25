import { it, expect } from 'vitest'
import { cueKeyFor } from '../src/voice/cues'
it('maps tracking and alignment before choosing a correction', () => {
  expect(cueKeyFor('Reach higher', null)).toBe('step_into_view')
  expect(cueKeyFor(null, 100)).toBe('aligned')
  expect(cueKeyFor('Adjust your knee bend', 70)).toBe('adjust_knee')
  expect(cueKeyFor('Lean toward your left', 50)).toBe('lean_left')
  expect(cueKeyFor('Reach one hand down and the other up', 50)).toBe(
    'triangle_arms',
  )
})
