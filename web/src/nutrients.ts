// Drawing a nutrient bar: the track spans 0 to 125% of the target and the
// target tick sits at 80% of the track. Eating past the target runs the bar
// past the tick in a lighter shade: never red, never "failed" (docs/design.md).

/** Where the target tick sits, as % of the track width. */
export const TICK_AT = 80

/** How far past the target the track goes, as a share of the target. */
const OVERFLOW = 0.25

export type BarGeometry = {
  /** Width of the fill up to the tick, % of the track. */
  fill: number
  /** Width of the lighter part past the tick, % of the track. */
  over: number
  /** How much over the target, in the nutrient's unit (0 when under). */
  overAmount: number
}

export function barGeometry(eaten: number, target: number): BarGeometry {
  if (target <= 0) return { fill: 0, over: 0, overAmount: 0 }
  const share = eaten / target
  const fill = round1(Math.min(share, 1) * TICK_AT)
  const over = round1(Math.min(Math.max(share - 1, 0), OVERFLOW) * TICK_AT)
  const overAmount = round1(Math.max(eaten - target, 0))
  return { fill, over, overAmount }
}

/** kcal and grams as people read them: "2040", "243.8", "126". */
export function formatAmount(n: number): string {
  return String(round1(n))
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}
