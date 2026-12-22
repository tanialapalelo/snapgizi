import { progress } from './nutrients'

const SIZE = 36
const STROKE = 4
const R = SIZE / 2 - STROKE / 2
const C = 2 * Math.PI * R

type Props = {
  eaten: number
  target: number
  /** the date number shown inside the ring */
  label: string
  /** 'small' is the week strip's ring, 'large' History's */
  size: 'small' | 'large'
  /** today sits on a plum pill */
  today?: boolean
}

// A day's kcal as a mini ring with its date inside. Over target the ring is
// full and lighter, never red.
export function DayRing({ eaten, target, label, size, today }: Props) {
  const { share, over } = progress(eaten, target)
  const mid = SIZE / 2
  return (
    <span className={`day-ring day-ring-${size}${today ? ' day-ring-today' : ''}`}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true" focusable="false">
        <circle className="day-ring-face" cx={mid} cy={mid} r={R} />
        <circle className="ring-track" cx={mid} cy={mid} r={R} strokeWidth={STROKE} />
        {share > 0 && (
          <circle
            className={over > 0 ? 'ring-over' : 'ring-fill'}
            cx={mid}
            cy={mid}
            r={R}
            strokeWidth={STROKE}
            strokeDasharray={`${share * C} ${C}`}
          />
        )}
      </svg>
      <span className="day-ring-label">{label}</span>
    </span>
  )
}
