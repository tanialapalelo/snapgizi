// Numbers for the nutrient ring and cards. Past the target the ring stays full
// and a thin outer arc shows the overflow; the words say "over", plainly.
// Never red, never "failed" (docs/design.md).

/** How far past the target the outer arc goes, as a share of the target. */
const OVERFLOW = 0.25

export type Progress = {
  /** Share of the target eaten, 0 to 1. */
  share: number
  /** Share of the target eaten beyond it, 0 to 0.25. */
  over: number
}

export function progress(eaten: number, target: number): Progress {
  if (target <= 0) return { share: 0, over: 0 }
  const s = eaten / target
  return { share: round3(Math.min(s, 1)), over: round3(Math.min(Math.max(s - 1, 0), OVERFLOW)) }
}

/** "250 kcal left", "33.8 g over". */
export function leftOrOver(eaten: number, target: number, unit: 'kcal' | 'g'): string {
  return eaten <= target
    ? `${formatAmount(target - eaten)} ${unit} left`
    : `${formatAmount(eaten - target)} ${unit} over`
}

/** kcal and grams as people read them: "2040", "243.8", "126". */
export function formatAmount(n: number): string {
  return String(Math.round(n * 10) / 10)
}

/**
 * A number typed by a person, with a decimal point or a decimal comma (phones
 * set to Indonesian type "62,5"). null when it is not one plain number.
 */
export function parseAmount(text: string): number | null {
  const t = text.trim()
  if (!/^\d+([.,]\d+)?$/.test(t)) return null
  return Number(t.replace(',', '.'))
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000
}
