import { type Slug, type poses } from './catalog'
import type { ComfortMode } from './engine/comfort'
import { instructorVariation, mirror } from './engine/instructorPlayer'
import type { Side } from './engine/mirrorMath'

type Pose = (typeof poses)[number]
type Point = [number, number]
const skin = '#ba7048'
const shadow = '#9c5236'
const shirt = '#557764'

// Joint coordinates are relative to the pelvis. Each segment tapers from
// the nearer joint to the next so the same figure works at thumbnail size.
function limb([x, y]: Point, [endX, endY]: Point, start: number, end: number, color: string) {
  const length = Math.hypot(endX - x, endY - y)
  const rotation = Math.atan2(endY - y, endX - x) * 180 / Math.PI
  return <path transform={`translate(${x} ${y}) rotate(${rotation})`} fill={color}
    d={`M0 ${-start} Q${length / 2} ${-start} ${length} ${-end}
    a${end} ${end} 0 0 1 0 ${2 * end} L0 ${start} a${start} ${start} 0 1 1 0 ${-2 * start}`} />
}

function Head({ profile }: { profile: boolean }) {
  return <g transform="translate(0 -122)">
    <path fill={shadow} d="M-10 9V30Q0 42 10 30V9Z" />
    <path fill={skin} d="M-18-3C-29-6-21 9-17 8Q-13 22 0 23Q13 22 17 8C21 9 29-6 18-3V-15H-18Z" />
    <path fill="#412d28" d="M-18 0Q-24-14-16-20C-11-29 4-22 12-28Q16-25 15-20Q25-17 18 0L14-12Q-1-8-14-12Z" />
    {profile ? <>
      <path fill="#412d28" d="M-19-8Q-20 12-10 15L-7 3Q-7-6-2-5L1 2L6-14Z" />
      <path fill={skin} d="M15-5L22 6L15 7Z" />
      <path fill="none" stroke="#482d24" strokeWidth="1.7" strokeLinecap="round" d="M8-1q4 3 7 0M9 12q3 2 6 0" />
    </> : <>
      <path fill="none" stroke="#482d24" strokeWidth="1.7" strokeLinecap="round"
        d="M-12-1q4 3 7 0M5-1q4 3 7 0M-4 12q4 3 8 0" />
      <path fill="none" stroke={shadow} strokeWidth="1.5" d="M0 0l-2 7h4" />
    </>}
  </g>
}

function Leg({ knee, ankle, far = false, reverseFoot, toesDown }: {
  knee: Point; ankle: Point; far?: boolean; reverseFoot?: boolean; toesDown?: boolean
}) {
  const color = far ? '#433b40' : '#54484b'
  return <>
    <path fill={far ? shadow : skin} transform={`translate(${ankle.join(' ')}) rotate(${toesDown ? 32 : 0}) scale(${reverseFoot ? -1 : 1} 1)`}
      d="M-7-4L-8 7Q-8 11-3 11H24Q31 8 24 5L7-2V-5Z" />
    {limb([14, 1], knee, 17, 12, color)}
    {limb(knee, ankle, 12, 7, color)}
  </>
}

function Arm({ elbow, hand }: { elbow: Point; hand: Point }) {
  const shoulder: Point = [28, -85]
  const sleeve: Point = [28 + (elbow[0] - 28) * .46, -85 + (elbow[1] + 85) * .46]
  const angle = Math.atan2(hand[1] - elbow[1], hand[0] - elbow[0]) * 180 / Math.PI
  return <>
    {limb(shoulder, elbow, 10, 7, skin)}
    {limb(shoulder, sleeve, 11, 11, shirt)}
    {limb(elbow, hand, 7.5, 5, '#c87b4e')}
    <path fill={skin} transform={`translate(${hand.join(' ')}) rotate(${angle})`}
      d="M-1-5Q5-7 14-4Q18-2 15 1L8 4Q4 6-1 5Z" />
  </>
}

// The drawings face screen right. Reflect the artwork independently of
// the recording, whose original screen side varies from pose to pose.
function ComfortPose({ slug, side = 'RIGHT', variation }: {
  slug: Slug; side?: Side; variation: NonNullable<ReturnType<typeof instructorVariation>>
}) {
  const seated = slug.startsWith('seated-')
  const stretch = slug === 'seated-side-stretch'
  const triangle = slug === 'triangle'
  const warrior = slug === 'warrior-i' || slug === 'warrior-ii'
  const wide = triangle || slug === 'five-pointed-star'
  const shorter = variation === 'hips' && slug !== 'tree'
  const chair = slug === 'chair'
  const squat = slug === 'goddess'
  const lean = variation === 'one-hip' ? 10 : triangle ? 40 : stretch || slug === 'standing-side-bend' ? 17 : chair ? 25 : 0
  const depth = seated ? 96 : squat || chair ? 117 : warrior ? (shorter ? 132 : 122) : wide && !shorter ? 135 : 150

  function leg(left: boolean) {
    if (seated) return <Leg knee={[34, 22]} ankle={[34, depth]} far={left} />
    if (slug === 'tree' && !left) return <Leg knee={[43, 68]} ankle={[14, depth - 10]} toesDown />
    if (squat) return <Leg knee={[82, 44]} ankle={[85, depth]} far={left} />
    if (chair) return <Leg knee={[left ? -31 : 65, 46]} ankle={[left ? -16 : 48, depth]} far={left} reverseFoot={left} />
    if (shorter && warrior) return left
      ? <Leg knee={[46, depth / 2]} ankle={[78, depth]} far reverseFoot />
      : <Leg knee={[68, 52]} ankle={[68, depth]} />
    if (warrior && !left) return <Leg knee={[81, 48]} ankle={[81, depth]} />
    if (shorter) return <Leg knee={[36, depth / 2]} ankle={[58, depth]} far={left} />
    if (warrior || wide) return <Leg knee={[55, depth / 2]} ankle={[96, depth]} far={left} reverseFoot={slug === 'warrior-i'} />
    return <Leg knee={[15, 74]} ankle={[15, depth]} far={left} />
  }
  function arm(left: boolean) {
    if (variation === 'level') return <Arm elbow={[74, -85]} hand={[118, -85]} />
    if (variation === 'one-hip' && left) return <Arm elbow={[37, -40]} hand={[47, 4]} />
    if (variation === 'hips') return <Arm elbow={[51, -46]} hand={[30, -16]} />
    if (stretch || slug === 'seated-namaste') return left
      ? <Arm elbow={[37, -42]} hand={[31, 0]} />
      : <Arm elbow={[44, -45]} hand={[35, -10]} />
    if (seated) return <Arm elbow={[34, -40]} hand={[70, -27]} />
    if (triangle && !left) return <Arm elbow={[53, -43]} hand={[78, -3]} />
    if (slug === 'raised-arms' || slug === 'five-pointed-star' || slug === 'warrior-ii')
      return <Arm elbow={[74, -79]} hand={[118, -72]} />
    return <Arm elbow={[51, -46]} hand={[30, -16]} />
  }
  return (
    <svg className="comfort-pose" data-pose={slug} data-arms={variation} aria-hidden="true" viewBox="0 -8 340 340"
      style={{ transform: mirror({ activeScreenSide: 'RIGHT' }, side) }}>
      <circle cx="170" cy="164" r="131" fill="#f4ddc3" />
      <circle cx="170" cy="164" r="137" fill="none" stroke="#e5c8a9" />
      <path fill="#ddab89" d="M31 291H309L328 324H12Z" />
      <ellipse fill="#ad664c" opacity=".36" cx="170" cy="311" rx="123" ry="7" />
      <g transform={`translate(${chair ? 138 : 170} ${300 - depth})`}>
        {seated && <g fill="#996644">
          <rect x="-57" y="12" width="114" height="11" rx="5" />
          <path d="M-53 22H-44L-48 105H-56ZM53 22H44L48 105H56Z" />
        </g>}
        <g transform="scale(-1 1)">{leg(true)}</g>
        {leg(false)}
        <ellipse cy="2" rx="30" ry="16" fill="#54484b" />
        <g transform={`rotate(${lean})`}>
          <path fill={shirt} d="M-32-95L-10-100Q0-91 10-100L32-95Q35-78 28-56Q21-36 31-5Q0 3-31-5Q-21-36-28-56Q-35-78-32-95Z" />
          <path fill="#3c6151" d="M-25-49Q-13-21 15-25Q-5-16-25-23L-30-6Q-24-31-25-49" />
          <Head profile={chair || warrior} />
          <g transform="scale(-1 1)">{arm(true)}</g>
          {arm(false)}
        </g>
      </g>
    </svg>
  )
}

export function PosePoster({ pose, comfort, side, easier }: {
  pose: Pose; comfort: ComfortMode; side?: Side; easier?: boolean
}) {
  const variation = instructorVariation(pose.slug, comfort, easier)
  if (variation) return <ComfortPose slug={pose.slug} side={side} variation={variation} />
  return <img alt="" src={'/poses/' + pose.slug + '.jpg'} style={{ transform: mirror(pose, side) }} />
}
