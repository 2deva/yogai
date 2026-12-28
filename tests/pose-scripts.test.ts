import { expect, it } from 'vitest'
import { languages, poses, type Language } from '../src/catalog'
import { guidedLines, poseName } from '../src/engine/guidedLines'

const scripts: Record<Exclude<Language, 'unknown'>, RegExp> = {
  'en-IN': /\p{Script=Latin}/u,
  'hi-IN': /\p{Script=Devanagari}/u,
  'te-IN': /\p{Script=Telugu}/u,
  'ta-IN': /\p{Script=Tamil}/u,
  'kn-IN': /\p{Script=Kannada}/u,
  'ml-IN': /\p{Script=Malayalam}/u,
  'bn-IN': /\p{Script=Bengali}/u,
  'gu-IN': /\p{Script=Gujarati}/u,
  'mr-IN': /\p{Script=Devanagari}/u,
  'pa-IN': /\p{Script=Gurmukhi}/u,
  'od-IN': /\p{Script=Oriya}/u,
}

it('covers every voice and defaults to English before detection', () => {
  expect(Object.keys(scripts).sort()).toEqual(Object.keys(languages).filter(k => k !== 'unknown').sort())
  expect(Object.keys(scripts)).toHaveLength(11)
  expect(poses).toHaveLength(13)
  for (const { slug } of poses)
    expect(guidedLines(slug, 'unknown')).toEqual(guidedLines(slug, 'en-IN'))
})

it.each(Object.keys(scripts) as (keyof typeof scripts)[])(
  '%s has native, pose-specific guidance for both sides and gentle shoulders',
  language => {
    const all = poses.map(({ slug, activeScreenSide }) => {
      const name = poseName(slug, language)
      const lines = guidedLines(slug, language)
      const gentle = guidedLines(slug, language, ['shoulder-gentle'])
      if (!['tree', 'seated-namaste', 'mountain'].includes(slug))
        expect(gentle.setup).not.toBe(lines.setup)
      const variants = [lines, gentle]
      if (activeScreenSide) {
        const left = guidedLines(slug, language, [], 'LEFT')
        const gentleLeft = guidedLines(slug, language, ['shoulder-gentle'], 'LEFT')
        expect(left.setup).not.toBe(lines.setup)
        expect(gentleLeft.setup).not.toBe(gentle.setup)
        variants.push(left, gentleLeft)
      }
      for (const variant of variants) {
        const replaced = variant === gentle && slug === 'raised-arms'
        expect(variant.transition).toContain(replaced ? poseName('five-pointed-star', language) : name)
        expect(variant.transition).toContain(variant.setup)
        for (const text of [name, ...Object.values(variant)]) {
          expect(text, slug).toMatch(scripts[language])
          const letters = text.match(/\p{L}/gu)!
          expect(letters.every(c => scripts[language].test(c)), text).toBe(true)
        }
      }
      return lines
    })
    for (const field of ['setup', 'breath', 'release', 'modification', 'transition'] as const)
      expect(new Set(all.map(lines => lines[field])).size, field).toBe(poses.length)
  },
)
