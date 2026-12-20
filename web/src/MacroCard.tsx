import type { CSSProperties } from 'react'
import { formatAmount, leftOrOver, progress } from './nutrients'

export type Macro = 'protein' | 'carbs' | 'fat'

type Props = { macro: Macro; label: string; eaten: number; target: number }

// One macro against its target, in its own candy tone. Over target the bar
// stays full and the words say "over": never red.
export function MacroCard({ macro, label, eaten, target }: Props) {
  const tone = { '--tone': `var(--color-${macro})` } as CSSProperties
  const { share } = progress(eaten, target)
  return (
    <div role="group" aria-label={label} className="macro" style={tone}>
      <div className="macro-label">
        <span className="dot" />
        {label}
      </div>
      <div className="macro-figure">
        {formatAmount(eaten)}
        <small> / {formatAmount(target)} g</small>
      </div>
      <div className="macro-left">{leftOrOver(eaten, target, 'g')}</div>
      <div className="bar" aria-hidden="true">
        <span style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  )
}
