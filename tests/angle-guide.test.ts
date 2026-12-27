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
    expect(depthOnly.targets).toEqual([])
  })

  it('guides only the failed arms when the Warrior II back knee looks straight in the camera', () => {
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
    expect(targets).toMatchObject([
      { kind: 'stick', from: points[11], to: { y: points[11].y } },
      { kind: 'stick', from: points[12], to: { y: points[12].y } },
    ])
    // Keep the projected arms unchanged while the observed 3D arms recover.
    world[13] = { ...world[11], x: world[11].x + 0.2 }
    expect(view('warrior-ii', p, { world }).targets).toMatchObject([{ kind: 'stick', from: points[12] }])
    world[14] = { ...world[12], x: world[12].x - 0.2 }
    expect(view('warrior-ii', p, { world }).targets).toEqual([])
  })

  it('uses the next drawable knee before either arm and never mixes corrections', () => {
    const p = lowered('warrior-ii')
    p[25] = position(4, 1.5)
    p[27] = position(4, 5)
    const world = p.map(q => ({ ...q, z: 0 }))
    for (const i of [26, 28]) world[i] = { ...fixture('mountain')[i], z: 0 }
    const { frame, targets } = view('warrior-ii', p, { world })
    expect(frame.result.primaryCueKey).toBe('Bend your front knee a little more')
    expect(targets).toMatchObject([{ kind: 'stick', ids: [23, 25, 27] }])
  })

  it('tries the other knee for a shared cue but draws only one knee at a time', () => {
    const p = fixture('five-pointed-star')
    p[26] = position(-5, 2)
    const world = p.map(q => ({ ...q, z: 0 }))
    world[25] = { ...position(5, 2), z: 0 }
    const { frame, targets } = view('five-pointed-star', p, { world })
    expect(frame.result.primaryCueKey).toBe('Straighten your leg')
    expect(targets).toMatchObject([{ kind: 'stick', ids: [24, 26, 28] }])
    p[25] = position(5, 2)
    expect(view('five-pointed-star', p, { world }).targets).toMatchObject([{ kind: 'stick', ids: [23, 25, 27] }])
  })

  it('skips a depth-only Chair hinge to guide a visible reach', () => {
    const p = lowered('chair')
    const { frame, targets } = view('chair', p, { world: p.map(q => ({ ...q, z: 0 })) })
    expect(frame.result.primaryCueKey).toBe('Lean forward slightly from your hips')
    expect(targets).toMatchObject([
      { kind: 'stick', ids: [23, 11, 13] },
      { kind: 'stick', ids: [24, 12, 14] },
    ])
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

  it.each(['RIGHT', 'LEFT'] as const)('uses the %s front hip and reduces the suggested bend with knee comfort', side => {
    const p = fixture('mountain')
    const normal = view('warrior-ii', p, { side })
    const gentle = view('warrior-ii', p, { side, guardrails: ['knee-gentle'] })
    const easy = view('warrior-ii', p, { side, easier: true })
    const hip = normal.points[side === 'RIGHT' ? 24 : 23]
    expect(normal.targets).toHaveLength(1)
    expect(normal.targets[0]).toMatchObject({ kind: 'stick', from: hip })
    expect(normal.targets[0].to.x < hip.x).toBe(side === 'RIGHT')
    expect(normal.targets[0].to.y).toBeLessThan(gentle.targets[0].to.y)
    expect(gentle.targets[0].to.y).toBeLessThan(easy.targets[0].to.y)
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
    p[15].visibility = 0
    expect(view('seated-namaste', p, { framing: 'upper' }).targets).toEqual([])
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

  it('skips a forward hinge and a depth-only Triangle correction', () => {
    const chair = fixture('chair')
    const check = view('chair', chair, { world: chair.map(q => ({ ...q, z: 0 })) })
    expect(check.frame.result.primaryCueKey).toBe('Lean forward slightly from your hips')
    expect(check.targets).toEqual([])
    const triangle = fixture('triangle')
    const world = triangle.map(q => ({ ...q, z: 0 }))
    world[15].z = world[16].z = 0.5
    const spread = view('triangle', triangle, { world })
    expect(spread.frame.result.primaryCueKey).toBe('Reach one hand down and the other up')
    expect(spread.targets).toEqual([])
  })

  it('does not infer a squat direction from a missing hip when one knee is visibly over-bent', () => {
    const p = fixture('chair')
    delete p[23]
    p[28] = position(-1, 3)
    const { frame, targets } = view('chair', p, { framing: 'upper' })
    expect(frame.result.primaryCueKey).toBe('Straighten your right knee slightly')
    expect(targets).toEqual([])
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
