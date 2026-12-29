import { memo } from 'react'
// The lake illustration is static. A deterministic seed keeps the ridgelines stable between renders.
export const Landscape = memo(function Landscape() {
  let seed = 3021
  const rnd = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)
  function ridge(points: number[], fill: string, jitter: number, pines = 0) {
    const at = (x: number) => {
      const z = Math.min(0.999999, x / 880) * (points.length - 1)
      const i = Math.floor(z)
      return points[i] + (points[i + 1] - points[i]) * (z - i)
    }
    const coords = range(221).map((i) => [i * 4, at(i * 4) + rnd() * jitter])
    return (
      <g fill={fill}>
        <path d={'M0 1150L' + coords.map((p) => p.join(' ')).join('L') + 'L880 1150Z'} />
        {pines > 0 &&
          range(155).map((i) => {
            const x = i * 5.7,
              h = (0.2 + rnd() * 0.9) * pines
            return (
              <use
                href="#pine"
                key={i}
                transform={'translate(' + x + ' ' + (at(x) + jitter + 5) + ') scale(' + h / 100 + ')'}
              />
            )
          })}
      </g>
    )
  }
  return (
    <svg viewBox="0 0 880 1100" preserveAspectRatio="xMidYMid slice" className="landscape" aria-hidden>
      <defs>
        <linearGradient id="sky" x2="0" y2="1">
          <stop stopColor="#0b112a" />
          <stop offset=".32" stopColor="#223d73" />
          <stop offset=".56" stopColor="#598fd0" />
          <stop offset=".72" stopColor="#ffd4c1" />
          <stop offset="1" stopColor="#243059" />
        </linearGradient>
        <linearGradient id="lake" x2="0" y2="1">
          <stop stopColor="#8faeda" />
          <stop offset=".35" stopColor="#3c649d" />
          <stop offset="1" stopColor="#132342" />
        </linearGradient>
        <linearGradient id="tail">
          <stop stopColor="#deefff" stopOpacity="0" />
          <stop offset="1" stopColor="#eff8ff" />
        </linearGradient>
        <linearGradient id="cloud">
          <stop stopColor="#e6ebff" stopOpacity=".06" />
          <stop offset="1" stopColor="#ffdbc6" stopOpacity=".52" />
        </linearGradient>
        <path
          id="pine"
          d="M0 -100 L-6 -72 -3 -74 -11 -53 -6 -55 -14 -38 -9 -40 -18 -18 -12 -20 -21 -5 0 -9 20 -5 12 -21 18 -18 9 -40 14 -38 6 -55 10 -53 3 -74 6 -72Z M-2 -18H2V0H-2Z"
        />
      </defs>
      <path fill="url(#sky)" d="M0 0H880V1100H0Z" />
      {range(230).map((i) => (
        <circle
          key={i}
          cx={rnd() * 880}
          cy={rnd() * 690}
          r={0.42 + rnd() ** 4 * 1.8}
          fill="#f2f6ff"
          opacity={0.25 + rnd() * 0.7}
        />
      ))}
      {[
        [160, 322],
        [603, 211],
        [290, 150],
        [649, 432],
        [263, 530],
        [527, 580],
        [728, 292],
        [425, 255],
        [93, 475],
        [755, 574],
      ].map(([x, y], i) => (
        <path
          key={i}
          d="M0 -11 Q.6 -1 8 0 Q.6 1 0 11 Q-.6 1 -8 0 Q-.6 -1 0 -11"
          fill="#e4f4ff"
          transform={'translate(' + x + ' ' + y + ') scale(' + (0.55 + rnd() * 0.7) + ')'}
        />
      ))}
      {[
        [550, 88, 177],
        [245, 200, 130],
        [785, 319, 105],
        [85, 170, 74],
      ].map(([x, y, w], i) => (
        <g key={i} transform={'translate(' + x + ' ' + y + ') rotate(146)'}>
          <path d={'M0 0L' + w + ' -1.6V1Z'} fill="url(#tail)" />
          <circle cx={w} r={2.3} fill="#fff" />
        </g>
      ))}
      <g fill="url(#cloud)">
        <path d="M0 560Q180 550 293 587L112 583 255 598 0 590ZM880 511L652 535 810 530 595 568 880 552Z" />
        <path d="M0 630 Q270 668 460 643 Q654 615 880 614 V629 Q699 626 498 653 L776 637 Q350 693 0 648Z" />
      </g>
      {ridge([625, 665, 641, 699, 712, 677, 726, 689, 629, 654, 576, 629, 604], '#627eaf', 9)}
      {ridge([670, 701, 690, 727, 746, 769, 749, 704, 726, 681, 647, 615], '#3e5f96', 7, 17)}
      {ridge([670, 711, 744, 773, 788, 799, 798, 783, 765, 729, 739, 659], '#233e71', 6, 37)}
      <path fill="url(#lake)" d="M0 806H880V1100H0Z" />
      {range(180).map((i) => {
        const y = rnd() ** 1.5
        return (
          <rect
            key={i}
            x={rnd() * 880}
            width={10 + rnd() * 105}
            height={0.5 + 2 * y}
            y={808 + y * 292}
            rx="1"
            fill={i % 3 ? '#aecffb' : '#182b52'}
            opacity={0.1 + rnd() * 0.36}
          />
        )
      })}
      {range(65).map((i) => (
        <rect
          key={i}
          x={390 + rnd() * 134}
          y={810 + rnd() ** 2 * 160}
          width={rnd() * 46}
          height={1 + rnd() * 1.4}
          fill="#ffdcc7"
          opacity={rnd() * 0.7}
        />
      ))}
      <path fill="#13294f" d="M0 768L380 821 0 835ZM880 719L575 826 880 843Z" />
      {ridge(
        [748, 798, 842, 904, 1022, 1106, 1130, 1091, 1054, 984, 909, 869, 829, 791],
        '#12274c',
        6,
        68,
      )}
      {ridge(
        [752, 840, 910, 996, 1044, 1038, 1102, 1140, 1094, 1047, 1006, 951, 901, 814],
        '#0b1833',
        5,
        119,
      )}
      {ridge([891, 961, 989, 1042, 1071, 1095, 1120, 1091, 1067, 1014, 996, 928], '#080f24', 5, 80)}
      {range(44).map((i) => (
        <circle
          key={i}
          cx={rnd() * 880}
          cy={850 + rnd() * 250}
          r={rnd() * 2.6}
          fill="#c4dcff"
          opacity={rnd() * 0.7}
        />
      ))}
    </svg>
  )
})
