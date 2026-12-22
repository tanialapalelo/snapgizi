import type { CSSProperties } from 'react'
import { useCountUp } from './useCountUp'
import { formatAmount, leftOrOver, progress } from './nutrients'

// Drawn in a 248 box: the ring sits inside, leaving room for the thin outer
// arc that shows how far past the target the day went.
const SIZE = 248
const STROKE = 22
const R = SIZE / 2 - STROKE / 2 - 10
const R_OVER = R + STROKE / 2 + 5
const C = 2 * Math.PI * R
const C_OVER = 2 * Math.PI * R_OVER

type Props = { eaten: number; target: number }

// Today's calories: a lavender card with the big figure, what is left or over,
// and a small lilac ring. The ring fills and the figure counts up once.
export function KcalRing({ eaten, target }: Props) {
  const { share, over } = progress(eaten, target)
  const figure = useCountUp(Math.round(eaten))
  const mid = SIZE / 2
  return (
    <div role="group" aria-label="Calories" className="ring hero">
      <div className="ring-mid">
        <span className="ring-number">{figure}</span>
        <span className="ring-of">of {formatAmount(target)} kcal</span>
        <span className="pill">{leftOrOver(eaten, target, 'kcal')}</span>
      </div>
      <div className="ring-art">
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" focusable="false">
          <circle className="ring-face" cx={mid} cy={mid} r={R} />
          <circle className="ring-track" cx={mid} cy={mid} r={R} strokeWidth={STROKE} />
          {share > 0 && (
            <circle
              className="ring-fill ring-draw"
              cx={mid}
              cy={mid}
              r={R}
              strokeWidth={STROKE}
              strokeDasharray={`${share * C} ${C}`}
              // The arc draws itself in from nothing: the keyframes start from this offset.
              style={{ '--arc': share * C } as CSSProperties}
            />
          )}
          {over > 0 && (
            <circle className="ring-over" cx={mid} cy={mid} r={R_OVER} strokeWidth={5} strokeDasharray={`${over * C_OVER} ${C_OVER}`} />
          )}
        </svg>
      </div>
    </div>
  )
}
