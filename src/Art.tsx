export function Lotus({ size = 38 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 44"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinejoin="round"
    >
      <path d="M24 36Q7 24 24 4Q41 24 24 36ZM24 36Q6 35 6 12Q15 14 17 19M24 36Q42 35 42 12Q33 14 31 19M24 37Q6 41 1 23L9 25M24 37Q42 41 47 23L39 25" />
    </svg>
  )
}

// The outline follows the 720 × 720 seated photograph down to the mat.
// Scale its coordinates to the image box, so the same crop works at any size.
function InstructorClip() {
  return (
    <clipPath id="seated-portrait" clipPathUnits="objectBoundingBox">
      <path transform={`scale(${1 / 720})`} d="
        M328 254 Q327 242 337 233 Q345 222 361 222 Q383 221 390 243
        Q393 249 389 267 Q392 269 388 283 Q387 286 383 285
        L380 296 Q379 306 383 314 L426 334 Q440 339 447 368 L455 397
        Q466 426 462 449 Q460 464 448 460 L414 450
        L415 470 Q416 486 423 495 L455 502 Q495 513 485 546
        L587 546 L639 611 H99 L149 546 H233 Q224 517 270 504
        L296 495 Q306 482 307 452 L276 462 Q264 466 262 448
        Q260 421 270 396 L280 361 Q285 343 296 336 L332 319
        Q341 316 340 296 L336 285 Q329 282 329 268 Z" />
    </clipPath>
  )
}

export function Landscape() {
  const ridges = [
    'M0 323 C140 305 178 201 285 213 S432 289 563 224 S663 203 761 181 S884 95 1010 121',
    'M0 372 C196 351 212 230 360 259 S524 316 649 259 S744 211 834 207 S937 147 1010 171',
    'M0 398 C204 376 315 271 443 305 S632 346 779 266 S914 265 1010 214',
    'M0 417 C206 390 292 363 426 358 S568 386 699 347 S871 271 1010 295',
  ]
  return (
    <>
      <svg className="landscape" viewBox="0 0 1000 450" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <InstructorClip />
          {ridges.map((d, i) => <path id={'ridge-' + i} key={i} d={d} />)}
        </defs>
        {ridges.map((d, i) => (
          <g key={i} className={'ridge-' + i}>
            <path d={d + 'V480H0Z'} fill={['#f6e4ce', '#f0cfaf', '#e7b695', '#efd8be'][i]} />
            {Array.from({ length: 12 }, (_, j) => (
              <use key={j} href={'#ridge-' + i} y={j * 5} fill="none"
                stroke={i % 2 ? '#a86141' : '#fff9ef'} strokeOpacity={i % 2 ? .3 : .65} strokeWidth=".85" />
            ))}
          </g>
        ))}
      </svg>
      <svg className="sky-birds" viewBox="0 0 124 64" fill="#996247" aria-hidden="true">
        <path d="M0 30Q10 28 17 35Q22 26 36 25Q22 30 18 41Q11 32 0 30Z" />
        <path d="M45 7Q52 6 57 11Q61 4 71 4Q62 7 58 15Q53 9 45 7Z" />
        <path d="M76 48Q82 46 87 50Q91 46 98 47Q91 48 87 54Q82 49 76 48Z" />
      </svg>
      <svg className="olive" viewBox="0 0 245 320" fill="none" stroke="currentColor" aria-hidden="true">
        <defs>
          <g id="olive-leaf">
            <path d="M0 0Q-17-40 16-81Q26-37 0 0Z" fill="currentColor" fillOpacity=".32" />
            <path d="M0 0Q9-33 14-68" />
          </g>
        </defs>
        <path d="M240 321Q152 185 54 115M195 257Q177 150 198 49M226 300Q199 242 86 239" strokeWidth="2" />
        {[
          [66, 124, -54, 1], [95, 148, -12, 1.04], [112, 163, -91, 1.07],
          [144, 195, -21, .92], [161, 215, -78, .86], [198, 52, 10, .63],
          [190, 101, -32, .93], [187, 132, 31, .99], [186, 160, -41, .88],
          [188, 203, 29, 1.12], [194, 249, 20, .84], [99, 240, -79, 1.13],
          [150, 247, -119, 1.11], [202, 271, -107, .86],
        ].map(([x, y, angle, size]) => (
          <use key={x} href="#olive-leaf" transform={`translate(${x} ${y}) rotate(${angle}) scale(${size})`} />
        ))}
      </svg>
    </>
  )
}

export function Branch({ n }: { n: number }) {
  return (
    <svg
      className="branch"
      width="145"
      height="170"
      viewBox="0 0 145 170"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth=".9"
    >
      {n === 0 ? (
        <g transform="translate(130 85)">
          {[24, 29, 34].map((r) => (
            <circle key={r} r={r} />
          ))}
          {Array.from({ length: 60 }, (_, i) => (
            <path
              key={i}
              transform={'rotate(' + i * 6 + ')'}
              d={'M39 0H' + (i % 2 ? 76 : 108)}
            />
          ))}
        </g>
      ) : n === 1 ? (
        <g>
          <path d="M42 170Q55 83 132 13" />
          {Array.from({ length: 10 }, (_, i) => {
            // Anchor each leaf on the same quadratic Bézier as the stem.
            const t = i * 0.09
            const x = 42 + 26 * t + 64 * t * t
            const y = 170 - 174 * t + 17 * t * t
            const angle = (i % 2 ? 65 : -38) + t * 23
            return (
              <g key={i} transform={`translate(${x} ${y}) rotate(${angle})`}>
                <path d="M0 0Q-18 -24 0 -54Q18 -24 0 0Z"
                  fill="currentColor" fillOpacity=".2" />
                <path d="M0 0V-53" />
              </g>
            )
          })}
        </g>
      ) : (
        <g transform="translate(135 93)">
          <circle r="12" />
          {Array.from({ length: 18 }, (_, i) => (
            <g key={i} transform={'rotate(' + i * 20 + ')'}>
              <path d="M0 -12Q-26 -55 0 -96Q26 -55 0 -12ZM0 -12Q-16 -51 0 -83Q16 -51 0 -12Z" />
            </g>
          ))}
        </g>
      )}
    </svg>
  )
}
