import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { noteScan, readNote } from '../src/engine/healthNote'
import { preferences, removePreference, savePreferences } from '../src/engine/guardrails'
import { initial, updatePlan } from '../src/engine/sessionMachine'
import { flows, poses } from '../src/catalog'

const standing = flows[1].ids

afterEach(() => {
  vi.unstubAllGlobals()
  savePreferences()
  noteScan.setState({ reading: false, status: '' })
})

it.each([[], ['shoulder-gentle'], ['knee-gentle']].map(guardrails => ({ guardrails })))(
  'uploads the actual sample and uses only the returned preference $guardrails',
  async ({ guardrails }) => {
    const sample = readFileSync('public/samples/hindi-physio-note.png')
    const network = vi.fn(async (url: string, request?: RequestInit) => {
      if (url === '/samples/hindi-physio-note.png')
        return new Response(sample, { headers: { 'content-type': 'image/png' } })
      if (url === '/api/vision' && request?.method === 'POST')
        return Response.json({ guardrails, summary: '', disclaimer: '' })
      throw Error('Unexpected request')
    })
    vi.stubGlobal('fetch', network)
    const start = initial(standing)
    const reading = readNote()
    expect(noteScan.getState().reading).toBe(true)
    expect(preferences.getState().guardrails).toEqual([])
    await reading
    expect(network).toHaveBeenCalledTimes(2)
    const body = network.mock.calls[1][1]?.body as FormData
    const upload = body.get('file') as File
    expect(upload.name).toBe('hindi-physio-note.png')
    expect(upload.type).toBe('image/png')
    expect(Buffer.from(await upload.arrayBuffer()).equals(sample)).toBe(true)
    expect(body.get('language_code')).toBe('hi-IN')
    expect(preferences.getState().guardrails).toEqual(guardrails)
    const plan = updatePlan(start, preferences.getState().guardrails)
    expect(poses[plan.ids[1]].slug).toBe(guardrails.includes('shoulder-gentle')
      ? 'five-pointed-star' : 'raised-arms')
  },
)

it('retains existing preferences when Vision is unavailable', async () => {
  savePreferences({ guardrails: ['knee-gentle'], summary: '', disclaimer: '' })
  const network = vi.fn(async () => Response.json({ offline: true }))
  vi.stubGlobal('fetch', network)
  await readNote(new File(['image'], 'note.png'))
  expect(preferences.getState().guardrails).toEqual(['knee-gentle'])
  expect(noteScan.getState().status).toContain('unavailable')
})

it('resets the current hold if Vision changes that pose during practice', () => {
  const s = { ...initial(standing), index: 1, practice: { LEFT: 0, RIGHT: 18000 } }
  const adapted = updatePlan(s, ['shoulder-gentle'])
  expect(adapted.practice.RIGHT).toBe(0)
  expect(adapted.index).toBe(1)
  expect(poses[adapted.ids[1]].name).toBe('Five-Pointed Star')
})

it('uploads the same Hindi image as an ordinary document with automatic language detection', async () => {
  const bytes = readFileSync('public/samples/hindi-physio-note.png')
  const file = new File([bytes], 'my-note.png', { type: 'image/png' })
  const network = vi.fn(async (_url: string, _request: RequestInit) => Response.json({
    guardrails: ['shoulder-gentle'], summary: 'कंधे को आराम दें।', disclaimer: '',
  }))
  vi.stubGlobal('fetch', network)
  await readNote(file)
  expect(network).toHaveBeenCalledOnce()
  const body = network.mock.calls[0][1].body as FormData
  expect(body.get('language_code')).toBe('unknown')
  expect((body.get('file') as File).name).toBe('my-note.png')
  expect(preferences.getState().summary).toBe('कंधे को आराम दें।')
  expect(initial(standing, false, preferences.getState().guardrails).ids[1]).toBe(2)
})

it.each([
  { outcome: 'uncertain', guardrails: ['knee-gentle'] },
  { outcome: 'unrelated', guardrails: [] },
  { outcome: 'none', guardrails: [] },
  { outcome: 'restrictions', guardrails: [] },
  { outcome: 'restrictions', guardrails: ['invented'] },
  { guardrails: [] },
])('preserves saved protections for an inconclusive scan %j', async result => {
  const saved = { guardrails: ['balance-support'], summary: 'Use support.', disclaimer: '' }
  savePreferences(saved)
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ...result, summary: '', disclaimer: '' })))
  await readNote(new File(['image'], 'note.png'))
  expect(preferences.getState()).toEqual(saved)
  expect(noteScan.getState().status).toContain('Preferences unchanged')
})

it('keeps balance support when a new note covers only knees, until explicitly removed', async () => {
  const tree = poses.findIndex(p => p.slug === 'tree')
  const standingPose = () => poses[initial([tree], false, preferences.getState().guardrails).ids[0]].slug
  savePreferences({ guardrails: ['balance-support'], summary: 'Use support.', disclaimer: '' })
  const result = {
    outcome: 'restrictions', guardrails: ['knee-gentle'],
    summary: 'முழங்காலை அதிகம் வளைக்க வேண்டாம்.', disclaimer: '',
  }
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(result)))
  await readNote(new File(['image'], 'note.png'))
  expect(preferences.getState()).toMatchObject({
    guardrails: ['balance-support', 'knee-gentle'], summary: result.summary,
  })
  expect(standingPose()).toBe('mountain')
  expect(noteScan.getState().status).toBe('')
  removePreference('balance-support')
  expect(standingPose()).toBe('mountain')
  expect(preferences.getState()).toMatchObject({ guardrails: ['knee-gentle'], summary: '' })
  removePreference('knee-gentle')
  expect(standingPose()).toBe('tree')
  expect(preferences.getState()).toEqual({ guardrails: [], summary: '', disclaimer: '' })
})

it('merges two confirmed protections with the latest preferences and stores each once', async () => {
  const storage = { setItem: vi.fn(), removeItem: vi.fn() }
  vi.stubGlobal('localStorage', storage)
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({
    outcome: 'restrictions', guardrails: ['shoulder-gentle', 'knee-gentle', 'knee-gentle'],
    summary: 'Protect shoulders and knees.', disclaimer: 'For comfort.',
  })))
  const reading = readNote(new File(['image'], 'note.png'))
  savePreferences({ guardrails: ['back-gentle', 'shoulder-gentle'], summary: '', disclaimer: '' })
  await reading
  expect(preferences.getState().guardrails).toEqual(['back-gentle', 'shoulder-gentle', 'knee-gentle'])
  expect(initial(standing, false, preferences.getState().guardrails).comfort)
    .toMatchObject({ back: true, shoulders: true, knees: true })
  removePreference('shoulder-gentle')
  expect(JSON.parse(storage.setItem.mock.lastCall![1])).toEqual({
    guardrails: ['back-gentle', 'knee-gentle'], summary: '', disclaimer: 'For comfort.',
  })
})
