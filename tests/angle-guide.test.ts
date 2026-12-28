import { describe, expect, it } from 'vitest'
import { poses, type Slug } from '../src/catalog'
import { guideTargets, guideTracker } from '../src/engine/angleGuide'
import { screenX, type Side } from '../src/engine/mirrorMath'
import { evaluatePoseFrame, type Framing, type Point } from '../src/engine/poseEvaluator'
import { fixture, position, reflectBody } from './poseFixtures'

function view(slug: Slug, p: Point[], {
  side = 'RIGHT', guardrails = [], framing = 'full', easier = false, world, w = 720, h = 720,
}: {
  side?: Side; guardrails?: string[]; framing?: Framing; easier?: boolean; world?: Point[]; w?: number; h?: number
} = {}) {
  const frame = evaluatePoseFrame(slug, p, side, world, guardrails, framing, { aspectRatio: w / h, easier })
  const points = p.map(q => ({ ...q, x: q.x * w, y: q.y * h }))
  return { frame, points, targets: guideTargets(frame, points, w, h) }
}

function lowered(slug: Slug) {
  const p = fixture(slug), down = fixture('mountain')
  for (const i of [13, 14, 15, 16]) p[i] = down[i]
  return p
}

// Baseline for the same neutral observation across the catalog. These are
// the original scores, first corrections and per-rule verdicts in order.
it('keeps scoring and correction priority independent of guide metadata', () => {
  const observed = poses.map(({ slug }) => {
    const { result } = view(slug, fixture('mountain')).frame
    expect(result.isAligned).toBe(slug === 'mountain')
    return [slug, result.score, result.primaryCueKey, result.jointFeedback.map(r => Number(r.ok)).join('')]
  })
  expect(observed).toEqual([
    ['mountain', 100, null, '11111'],
    ['raised-arms', 33, 'Reach higher', '010010'],
    ['five-pointed-star', 40, 'Reach out at shoulder height', '01010'],
    ['warrior-ii', 40, 'Bend your front knee a little more', '01001'],
    ['goddess', 25, 'Bend your left knee a little more', '0001'],
    ['standing-side-bend', 0, 'Lean toward your right', '00'],
    ['tree', 33, 'Bend your right knee a little more', '100'],
    ['triangle', 50, 'Lean toward your right', '1100'],
    ['chair', 0, 'Bend your left knee a little more', '00000'],
    ['warrior-i', 25, 'Bend your front knee a little more', '0100'],
    ['seated-namaste', 40, 'Bring your palms together at your chest', '11000'],
    ['seated-side-stretch', 33, 'Lean toward your right', '010'],
    ['seated-cactus', 20, 'Bring your elbows level with your shoulders', '1100000000'],
  ])
})

describe('joint targets in the unmirrored camera plane', () => {
  it.each(poses)('$slug guides only joints named by the selected failed checks', ({ slug }) => {
    // A fully visible but incorrect pose lets each failure take a turn as
    // the spoken cue, including those normally masked by higher priorities.
    const pose = fixture(slug === 'mountain' ? 'raised-arms' : 'mountain')
    const { frame, points, targets } = view(slug, pose)
    const failed = frame.checks.filter(check => check.ok === false)
    expect(frame.result.primaryCueKey).toBeTruthy()
    for (const cue of new Set(failed.map(check => check.cue))) {
      const ids = failed.filter(check => check.cue === cue).flatMap(check => check.ids)
      const hints = guideTargets(frame, points, 720, 720, cue)
      expect(hints.length, cue).toBeGreaterThan(0)
      for (const hint of hints) expect(ids, cue).toEqual(expect.arrayContaining(hint.ids))
      if (cue === frame.result.primaryCueKey) expect(hints).toEqual(targets)
    }
  })

  it.each(['warrior-ii', 'five-pointed-star'] as const)('%s draws only the low arm(s) at shoulder height', slug => {
    const p = lowered(slug)
    const { targets, points } = view(slug, p)
    expect(targets).toHaveLength(2)
    for (const [i, t] of targets.entries()) {
      const shoulder = points[11 + i]
      expect(t).toMatchObject({ kind: 'stick', from: shoulder })
      expect(t.to.y).toBeCloseTo(shoulder.y)
      expect(t.to.y).toBeLessThan(points[13 + i].y)
      // CSS reflects once. Anatomical right lands on the viewer's right.
      expect(screenX(t.to.x, 720) > screenX(shoulder.x, 720)).toBe(i === 1)
    }
    p[13] = fixture(slug)[13]
    const one = view(slug, p)
    expect(one.targets).toHaveLength(1)
    expect(one.targets[0]).toMatchObject({ from: points[12] })
  })

  it('uses the observed 3D verdict even when projection alone would fail', () => {
    const p = lowered('warrior-ii')
    const world = fixture('warrior-ii').map(q => ({ ...q, z: 0 }))
    const { frame, targets } = view('warrior-ii', p, { world })
    expect(frame.checks.find(r => r.kind === 'arm')?.angle).toMatchObject({ value: 90, min: 70, max: 110 })
    expect(targets).toEqual([])
    const depthOnly = view('warrior-ii', fixture('warrior-ii'), { world: p.map(q => ({ ...q, z: 0 })) })
    expect(depthOnly.frame.result.primaryCueKey).toBe('Reach out at shoulder height')
    expect(depthOnly.targets).toMatchObject([
      { kind: 'ring', to: depthOnly.points[13] },
      { kind: 'ring', to: depthOnly.points[14] },
    ])
  })

  it('marks the arm that extends toward the camera even if both arms look relaxed in Mountain', () => {
    const p = fixture('mountain')
    const world = p.map(q => ({ ...q, z: 0 }))
    world[14].z = -0.15
    const { frame, targets, points } = view('mountain', p, { world })
    expect(frame.result.primaryCueKey).toBe('Relax your arms')
    expect(targets).toMatchObject([{ kind: 'ring', ids: [24, 12, 14], to: points[14] }])
  })

  it('marks the cued Warrior II back knee even when it looks straight and both arms also fail', () => {
    // A 720 × 720 Warrior II frame. Landmark index, image x/y, world x/y/z.
    const p: Point[] = [], world: Point[] = []
    for (const [id, x, y, wx, wy, z] of [
      [11, 0.57112, 0.34972,  0.16079, -0.46242, -0.16749],
      [12, 0.42410, 0.35931, -0.15461, -0.43687, -0.08997],
      [13, 0.66527, 0.43092,  0.36812, -0.29926, -0.13619],
      [14, 0.34181, 0.43551, -0.33460, -0.25059, -0.04652],
      [15, 0.75328, 0.49815,  0.53096, -0.13934, -0.20710],
      [16, 0.25374, 0.50874, -0.50565, -0.11152, -0.14795],
      [23, 0.55067, 0.56632,  0.10600,  0.00637, -0.02806],
      [24, 0.45794, 0.56992, -0.10683, -0.00680,  0.02841],
      [25, 0.63557, 0.71221,  0.32286,  0.32496, -0.06099],
      [26, 0.33279, 0.68419, -0.38186,  0.21919, -0.13797],
      [27, 0.71899, 0.84868,  0.48178,  0.62595,  0.10069],
      [28, 0.30799, 0.85154, -0.43561,  0.60782, -0.01852],
    ]) {
      p[id] = { x, y }
      world[id] = { x: wx, y: wy, z }
    }
    const { frame, targets, points } = view('warrior-ii', p, { world })
    expect(frame.result).toMatchObject({ score: 40, primaryCueKey: 'Straighten your back leg' })
    expect(frame.checks[1].angle?.value).toBeCloseTo(149.07, 1)
    expect(view('warrior-ii', p).frame.checks[1].angle?.value).toBeCloseTo(178.76, 1)
    const knee = [{ kind: 'ring', ids: [23, 25, 27], to: points[25] }]
    expect(targets).toMatchObject(knee)

    // The coach may still be finishing a correction from before the knee failed.
    const spoken = 'Reach out at shoulder height'
    expect(guideTargets(frame, points, 720, 720, spoken)).toMatchObject([
      { kind: 'stick', from: points[11], to: { y: points[11].y } },
      { kind: 'stick', from: points[12], to: { y: points[12].y } },
    ])
    // Follow that cue while either arm still fails, then return to the current primary.
    world[13] = { ...world[11], x: world[11].x + 0.2 }
    const one = view('warrior-ii', p, { world })
    expect(one.targets).toMatchObject(knee)
    expect(guideTargets(one.frame, points, 720, 720, spoken)).toMatchObject([{ kind: 'stick', from: points[12] }])
    world[14] = { ...world[12], x: world[12].x - 0.2 }
    const recovered = view('warrior-ii', p, { world })
    expect(guideTargets(recovered.frame, points, 720, 720, spoken)).toMatchObject(knee)
  })

  it('marks the front knee for a depth-only bend cue even if the back knee and arms need visible corrections', () => {
    const p = lowered('warrior-ii')
    p[25] = position(4, 1.5)
    p[27] = position(4, 5)
    const world = p.map(q => ({ ...q, z: 0 }))
    for (const i of [26, 28]) world[i] = { ...fixture('mountain')[i], z: 0 }
    const { frame, targets, points } = view('warrior-ii', p, { world })
    expect(frame.result.primaryCueKey).toBe('Bend your front knee a little more')
    expect(targets).toMatchObject([{ kind: 'ring', ids: [24, 26, 28], to: points[26] }])
  })

  it('draws only the first failing knee for a shared cue, even when only the other bend is visible', () => {
    const p = fixture('five-pointed-star')
    p[26] = position(-5, 2)
    const world = p.map(q => ({ ...q, z: 0 }))
    world[25] = { ...position(5, 2), z: 0 }
    const { frame, targets } = view('five-pointed-star', p, { world })
    expect(frame.result.primaryCueKey).toBe('Straighten your leg')
    expect(targets).toMatchObject([{ kind: 'ring', ids: [23, 25, 27] }])
    p[25] = position(5, 2)
    expect(view('five-pointed-star', p, { world }).targets).toMatchObject([{ kind: 'stick', ids: [23, 25, 27] }])
  })

  it('marks the cued knee for a front-facing Chair without suggesting a lateral bend', () => {
    const { frame, targets, points } = view('chair', fixture('mountain'))
    expect(frame.result.primaryCueKey).toBe('Bend your left knee a little more')
    expect(targets).toMatchObject([{ kind: 'ring', ids: [23, 25, 27], to: points[25] }])
  })

  it.each([
    [0, 'Lean forward slightly from your hips'],
    [-0.3, 'Lift your chest a little'],
  ] as const)('marks the torso for Chair with shoulder depth %s even when the arms also fail', (z, cue) => {
    const p = lowered('chair')
    const world = p.map(q => ({ ...q, z: 0 }))
    world[11].z = world[12].z = z
    const { frame, targets, points } = view('chair', p, { world })
    expect(frame.result.primaryCueKey).toBe(cue)
    expect(frame.checks.some(r => r.kind === 'arm' && r.ok === false)).toBe(true)
    expect(targets).toMatchObject([{ kind: 'ring', ids: [11, 12, 23, 24], to: { x: 360 } }])
    expect(targets[0].to.y).toBeGreaterThanOrEqual(points[11].y)
    expect(targets[0].to.y).toBeLessThanOrEqual(points[23].y)
  })

  it('switches from overhead to level to a lower limit with the scored variation', () => {
    const p = fixture('mountain')
    const normal = view('raised-arms', p)
    expect(normal.targets).toHaveLength(2)
    for (const t of normal.targets) expect(t.to.y).toBeLessThan(normal.points[11].y)
    const easy = view('raised-arms', p, { easier: true })
    expect(easy.targets).toHaveLength(2)
    for (const t of easy.targets) expect(t.to.y).toBeCloseTo(easy.points[11].y)
    p[15].y = p[11].y
    expect(view('raised-arms', p, { easier: true }).targets).toEqual([])
    const high = fixture('raised-arms')
    high[14].visibility = 0
    const limited = view('raised-arms', high, { guardrails: ['shoulder-gentle'] })
    expect(limited.targets).toHaveLength(1)
    expect(limited.targets[0]).toMatchObject({
      kind: 'reference', from: { y: limited.points[11].y }, to: { y: limited.points[11].y },
    })
  })

  it('opens a gentle Star below shoulder height and uses hip rings for easier Star', () => {
    const p = lowered('five-pointed-star')
    const gentle = view('five-pointed-star', p, { guardrails: ['shoulder-gentle'] })
    expect(gentle.targets).toHaveLength(2)
    expect(gentle.targets.every(t => t.kind === 'stick' && t.to.y > gentle.points[11].y)).toBe(true)
    const easy = view('five-pointed-star', p, { easier: true })
    expect(easy.targets).toHaveLength(2)
    for (const [i, t] of easy.targets.entries()) {
      expect(t.kind).toBe('ring')
      expect(t.to.x).toBeCloseTo(easy.points[23 + i].x)
      expect(t.to.y).toBeLessThan(easy.points[23 + i].y)
    }
  })

  it('straightens the forearm from the elbow, not the shoulder', () => {
    const p = fixture('raised-arms')
    p[15] = position(3, -6)
    const { targets, points } = view('raised-arms', p)
    expect(targets).toHaveLength(1)
    expect(targets[0]).toMatchObject({ kind: 'stick', from: points[13] })
    expect(targets[0].to.y).toBeLessThan(points[13].y)
  })

  it('marks only the bent elbow when the arm looks straight in projection', () => {
    const p = fixture('raised-arms')
    const world = p.map(q => ({ ...q, z: 0 }))
    world[16].z = 0.15
    const { frame, targets, points } = view('raised-arms', p, { world })
    expect(frame.result.primaryCueKey).toBe('Straighten your elbows')
    expect(targets).toMatchObject([{ kind: 'ring', ids: [12, 14, 16], to: points[14] }])
  })

  it.each(['RIGHT', 'LEFT'] as const)('uses the %s front hip and removes the bend target with knee comfort', side => {
    const p = fixture('mountain')
    const normal = view('warrior-ii', p, { side })
    const gentle = view('warrior-ii', p, { side, guardrails: ['knee-gentle'] })
    const easy = view('warrior-ii', p, { side, easier: true })
    const hip = normal.points[side === 'RIGHT' ? 24 : 23]
    expect(normal.targets).toHaveLength(1)
    expect(normal.targets[0]).toMatchObject({ kind: 'stick', from: hip })
    expect(normal.targets[0].to.x < hip.x).toBe(side === 'RIGHT')
    expect(normal.targets[0].to.y).toBeLessThan(easy.targets[0].to.y)
    expect(gentle.frame.slug).toBe('five-pointed-star')
    expect(gentle.targets).toEqual(view('five-pointed-star', p, { side, guardrails: ['knee-gentle'] }).targets)
    expect(gentle.targets.flatMap(target => target.ids)).not.toContain(side === 'RIGHT' ? 26 : 25)
  })

  it('only guides the over-bent knee when the other leg needs more bend', () => {
    const p = fixture('mountain')
    p[26] = position(-4, 1.5)
    p[28] = position(-1, 3)
    const { frame, targets, points } = view('goddess', p)
    expect(frame.result.primaryCueKey).toBe('Straighten your right knee slightly')
    expect(targets).toHaveLength(1)
    expect(targets[0]).toMatchObject({ kind: 'stick', from: points[24] })
  })

  it.each(['LEFT', 'RIGHT'] as const)('places the %s Tree foot on the lower shin or floor', side => {
    const p = fixture('tree')
    p[28] = position(0, 6.4)
    const figure = side === 'LEFT' ? reflectBody(p) : p
    const normal = view('tree', figure, { side })
    const easy = view('tree', figure, { side, easier: true })
    const standing = normal.points[side === 'LEFT' ? 28 : 27]
    expect(normal.targets[0].kind).toBe('ring')
    expect(normal.targets[0].to.x < standing.x).toBe(side === 'RIGHT')
    expect(normal.targets[0].to.y).toBeLessThan(standing.y)
    expect(easy.targets[0].to.y).toBeCloseTo(standing.y)
  })

  it('uses one chest ring for both palms, and a vertical reference for sitting tall', () => {
    const p = fixture('mountain')
    const chest = view('seated-namaste', p)
    expect(chest.targets).toHaveLength(1)
    expect(chest.targets[0]).toMatchObject({ kind: 'ring', to: { x: 360 } })
    expect(chest.targets[0].to.y).toBeGreaterThan(chest.points[11].y)
    expect(chest.targets[0].to.y).toBeLessThan(chest.points[23].y)
    p[11].x -= 0.08
    p[12].x -= 0.08
    expect(view('seated-namaste', p).targets).toMatchObject([
      { kind: 'reference', from: { x: 360 }, to: { x: 360 } },
    ])
  })

  it('keeps wider stance rings inside the frame and closer for an easier stance', () => {
    const p = fixture('five-pointed-star')
    for (const i of [23, 24, 25, 26, 27, 28]) p[i] = fixture('mountain')[i]
    const regular = view('five-pointed-star', p)
    expect(regular.targets).toHaveLength(2)
    expect(regular.targets.every(t => t.kind === 'ring' && t.to.y === regular.points[27].y)).toBe(true)
    const supported = view('five-pointed-star', p, { guardrails: ['balance-support'] })
    expect(supported.targets).toHaveLength(2)
    expect(supported.targets[0].to.x).toBeLessThan(regular.targets[0].to.x)
    expect(supported.targets[1].to.x).toBeGreaterThan(regular.targets[1].to.x)
  })

  it('uses separate elbow and wrist rings in Cactus and never raises a gentle wrist above the shoulder', () => {
    const p = fixture('mountain')
    const elbows = view('seated-cactus', p)
    expect(elbows.targets).toHaveLength(2)
    expect(elbows.targets[0]).toMatchObject({ kind: 'ring', to: { y: elbows.points[11].y } })
    const easy = view('seated-cactus', p, { easier: true })
    expect(easy.targets).toHaveLength(2)
    expect(easy.targets.every(t => t.kind === 'ring' && t.to.y > easy.points[11].y)).toBe(true)
    const wrong = fixture('seated-cactus')
    wrong[15] = position(5, -4)
    const wrist = view('seated-cactus', wrong)
    expect(wrist.targets[0]).toMatchObject({ kind: 'ring', to: { x: wrist.points[13].x } })
    expect(wrist.targets[0].to.y).toBeLessThan(wrist.points[13].y)
  })

  it('keeps a cropped reach on the visible arm and masks missing placement joints', () => {
    const p = fixture('mountain').slice(0, 23)
    p[14].y = 1.1
    const { points, targets } = view('raised-arms', p, { framing: 'upper', w: 960 })
    expect(targets).toHaveLength(1)
    expect(targets[0]).toMatchObject({ kind: 'stick', from: points[11], ids: [11, 13] })
    p[14] = fixture('mountain')[14]
    p[15].visibility = 0
    const namaste = view('seated-namaste', p, { framing: 'upper' })
    const palms = 'Bring your palms together at your chest'
    expect(namaste.frame.checks.some(r => r.cue === palms && r.ok === false)).toBe(true)
    expect(namaste.targets).toEqual([])
    expect(guideTargets(namaste.frame, namaste.points, 720, 720, palms)).toEqual([])
    expect(view('raised-arms', p, { framing: 'none' }).targets).toEqual([])
  })

  it('leans in the requested direction from a visible hip, or a shoulder in a desk crop', () => {
    const p = fixture('mountain')
    const right = view('seated-side-stretch', p)
    const left = view('seated-side-stretch', p, { side: 'LEFT' })
    expect(right.targets[0].to.x).toBeLessThan(right.points[24].x)
    expect(left.targets[0].to.x).toBeGreaterThan(left.points[23].x)
    expect(left.targets[0].to.x).toBeCloseTo(screenX(right.targets[0].to.x, 720))
    const cropped = view('seated-side-stretch', p.slice(0, 23), { framing: 'upper', easier: true })
    expect(cropped.targets[0]).toMatchObject({ from: cropped.points[11] })
    expect(cropped.targets[0].to.y).toBeGreaterThan(cropped.points[12].y)
  })

  it('marks both Triangle wrists for depth-only spread and guides just the low wrist for a height error', () => {
    const triangle = fixture('triangle')
    const world = triangle.map(q => ({ ...q, z: 0 }))
    world[15].z = world[16].z = 0.5
    const spread = view('triangle', triangle, { world })
    expect(spread.frame.result.primaryCueKey).toBe('Reach one hand down and the other up')
    expect(spread.targets).toMatchObject([
      { kind: 'ring', to: spread.points[15] },
      { kind: 'ring', to: spread.points[16] },
    ])
    triangle[15].y = triangle[16].y
    const height = view('triangle', triangle, { world })
    expect(height.targets).toMatchObject([{ kind: 'stick', from: height.points[11] }])
    expect(height.targets[0].to.y).toBeLessThan(height.points[11].y)
  })

  it('marks the visible over-bent Chair knee without inferring a direction from a missing opposite hip', () => {
    const p = fixture('chair')
    delete p[23]
    p[28] = position(-1, 3)
    const { frame, targets, points } = view('chair', p, { framing: 'upper' })
    expect(frame.result.primaryCueKey).toBe('Straighten your right knee slightly')
    expect(targets).toMatchObject([{ kind: 'ring', ids: [24, 26, 28], to: points[26] }])
  })

  it('never switches to another failing cue when cover cropping hides the primary or preferred joints', () => {
    const { frame, points } = view('warrior-ii', fixture('mountain'))
    const arms = 'Reach out at shoulder height'
    const track = guideTracker()
    const at = (now: number, preferredCue?: string) => track(frame, points, 720, 720, now, 'warrior', preferredCue)
    expect(frame.result.primaryCueKey).toBe('Bend your front knee a little more')
    expect(at(0, arms)).toEqual([])
    expect(at(270, arms)).toHaveLength(2)
    // The full source frame was scored, but the camera card crops out the ankle.
    points[28].y = 721
    expect(guideTargets(frame, points, 720, 720)).toEqual([])
    expect(at(320)).toEqual([])
    expect(at(590)).toEqual([])
    points[28].y = points[27].y
    expect(at(640)).toEqual([])
    expect(at(910)).toMatchObject([{ ids: [24, 26, 28] }])
    points[13].x = 721
    points[14].x = -1
    expect(guideTargets(frame, points, 720, 720, arms)).toEqual([])
    expect(at(960, arms)).toEqual([])
    expect(at(1230, arms)).toEqual([])
  })
})

it('smooths motion, tolerates a brief recovery, fades per arm and drops lost joints immediately', () => {
  const track = guideTracker()
  const p = lowered('warrior-ii')
  const at = (now: number) => {
    const { frame, points } = view('warrior-ii', p)
    return track(frame, points, 720, 720, now, 'entry')
  }
  expect(at(0)).toEqual([])
  const initial = at(270)
  expect(initial).toHaveLength(2)
  p[15].y += 0.05
  const next = at(330)
  expect(next[0].to.x).toBeGreaterThan(initial[0].to.x)
  expect(next[0].to.x).toBeLessThan(view('warrior-ii', p).targets[0].to.x)
  p[13] = fixture('warrior-ii')[13]
  expect(at(410)).toHaveLength(2)
  p[13] = fixture('mountain')[13]
  expect(at(480)[0].opacity).toBe(1)
  p[13] = fixture('warrior-ii')[13]
  expect(at(730).some(t => t.opacity > 0 && t.opacity < 1)).toBe(true)
  expect(at(900)).toHaveLength(1)
  p[14].visibility = 0
  expect(at(950)).toEqual([])
  p[14].visibility = 1
  expect(at(1000)).toEqual([])
  expect(at(1300)).toHaveLength(1)
  expect(track(undefined, [], 720, 720, 1350, 'entry')).toEqual([])
  expect(at(1400)).toEqual([])
})
