import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { RoutinePreview } from '../src/CustomRoutine'
import { languages, type Language } from '../src/catalog'
import { routinePlan } from '../src/engine/routinePlan'
import { goalContradictsProtection, safeRoutineGoal } from '../src/engine/routineGoal'
import { guidedLines, poseName } from '../src/engine/guidedLines'

const codes = (Object.keys(languages) as Language[]).filter(code => code !== 'unknown') as Exclude<Language, 'unknown'>[]

it('replaces the contradictory overhead goal with neutral copy', () => {
  expect(safeRoutineGoal('Lift both hands high overhead.', ['shoulder-gentle'], 'en-IN')).toBe('Move gently with your breath.')
  expect(safeRoutineGoal('Lift both hands high overhead.', [], 'en-IN')).toBe('Lift both hands high overhead.')
  expect(safeRoutineGoal('Move gently with your breath.', ['shoulder-gentle'], 'en-IN')).toBe('Move gently with your breath.')
})

it.each(codes)('recognises the %s Raised Arms setup as an overhead movement under shoulder protection', code => {
  const setup = guidedLines('raised-arms', code).setup
  expect(goalContradictsProtection(setup, ['shoulder-gentle'], code)).toBe(true)
  const safe = safeRoutineGoal(setup, ['shoulder-gentle'], code)
  expect(safe).not.toBe(setup)
  expect(safeRoutineGoal(safe, ['shoulder-gentle'], code)).toBe(safe)
})

it.each(codes)('recognises deep knee bends and one-leg balance in the %s pose instructions', code => {
  expect(goalContradictsProtection(guidedLines('chair', code).setup, ['knee-gentle'], code)).toBe(true)
  expect(goalContradictsProtection(guidedLines('tree', code).setup + ' ' + poseName('tree', code), ['balance-support'], code)).toBe(true)
})

it('shows the neutral goal in the routine preview when a protection is active', () => {
  const plan = routinePlan(
    { title: 'A seated pause', goal: 'Lift both hands high overhead.', rationale: 'Short holds.' },
    ['seated-namaste', 'seated-cactus'], 'en-IN', ['shoulder-gentle'], false,
  )
  const html = renderToStaticMarkup(createElement(RoutinePreview, { start: () => {}, plan }))
  expect(html).not.toContain('Lift both hands high overhead.')
  expect(html).toContain('Move gently with your breath.')
})
