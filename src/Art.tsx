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
export function Landscape() {
  const ridges = [
    'M0 195 Q100 186 163 151 T273 124 Q328 133 387 94 T497 73 Q530 88 600 52 T760 21',
    'M0 202 Q135 193 209 158 T365 144 Q442 156 527 109 T640 89 Q693 95 760 49',
    'M0 211 Q123 202 223 188 T395 169 Q491 176 576 137 T760 104',
    'M0 220 Q160 215 320 198 T543 181 Q635 183 760 132',
  ]
  return (
    <svg className="landscape" viewBox="0 0 760 225" aria-hidden="true">
      <defs>
        <linearGradient id="sun" x2="0" y2="1">
          <stop stopColor="#e99361" />
          <stop offset="1" stopColor="#f9d5aa" />
        </linearGradient>
        <linearGradient id="fade">
          <stop stopColor="white" stopOpacity="0" />
          <stop offset=".45" stopColor="white" />
          <stop offset="1" stopColor="white" />
        </linearGradient>
        <mask id="f">
          <rect width="760" height="225" fill="url(#fade)" />
        </mask>
      </defs>
      <g mask="url(#f)">
        <circle cx="460" cy="94" r="68" fill="url(#sun)" />
        {[78, 85].map((r) => (
          <circle
            key={r}
            cx="460"
            cy="94"
            r={r}
            fill="none"
            stroke="#d38a5c"
            strokeOpacity=".3"
          />
        ))}
        {ridges.map((d, i) => (
          <g key={i}>
            <path
              d={d + 'V230H0Z'}
              fill={['#f5e3cd', '#efd5b9', '#e9c4a6', '#dfae90'][i]}
            />
            {Array.from({ length: 22 }, (_, j) => (
              <path
                key={j}
                d={d}
                transform={'translate(0 ' + j * 3.3 + ')'}
                fill="none"
                stroke="#b87350"
                strokeWidth=".7"
                opacity=".36"
              />
            ))}
          </g>
        ))}
        {[
          [294, 67, 1],
          [330, 47, 0.72],
          [356, 68, 0.55],
          [601, 37, 0.6],
        ].map(([x, y, s]) => (
          <path
            key={x}
            transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'}
            d="M-14 -5Q-4 -5 0 2Q4 -6 16 -7Q5 -3 0 5Z"
            fill="#976950"
          />
        ))}
      </g>
    </svg>
  )
}
export function Branch({ n }: { n: number }) {
  return (
    <svg
      className="branch"
      viewBox="0 0 145 170"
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
        <g transform="translate(45 170) rotate(-8)">
          <path d="M0 0Q30 -88 126 -155" />
          {Array.from({ length: 10 }, (_, i) => (
            <g
              key={i}
              transform={
                'translate(' +
                (i * 7 + i * i * 0.35) +
                ' ' +
                -i * 13 +
                ') rotate(' +
                (i % 2 ? 65 : -30) +
                ')'
              }
            >
              <path
                d="M0 0Q-20 -29 0 -60Q16 -23 0 0Z"
                fill="currentColor"
                fillOpacity=".2"
              />
              <path d="M0 0V-58" />
            </g>
          ))}
        </g>
      ) : (
        <g transform="translate(144 98)">
          {Array.from({ length: 24 }, (_, i) => (
            <g key={i} transform={'rotate(' + i * 15 + ')'}>
              <path d="M0 0Q-26 -55 0 -96Q26 -55 0 0ZM0 0Q-16 -47 0 -83Q16 -47 0 0Z" />
            </g>
          ))}
        </g>
      )}
    </svg>
  )
}
