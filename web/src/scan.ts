// The Check meal numbers: the AI's items, changed by the answers to its
// questions. Every option carries its own adjustments, so answering never
// needs a second AI call.
import type { Nutrition } from './api'

export type ScanItem = {
  name: string
  portion: string
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  uncertain: boolean
}

export type ScanAdjustment = {
  item_index: number
  kcal_delta: number
  protein_g_delta: number
  carbs_g_delta: number
  fat_g_delta: number
}

export type ScanOption = { label: string; adjustments: ScanAdjustment[] }
export type ScanQuestion = { text: string; options: ScanOption[] }

/** What POST /api/scan returns. `thumbnail` is a base64 JPEG to send back on save. */
export type ScanReply = { items: ScanItem[]; questions: ScanQuestion[]; note: string; thumbnail: string }

/** Grams to one decimal, so sums of tenths never show float noise. */
function tenth(n: number): number {
  return Math.round(n * 10) / 10
}

/**
 * The items after the chosen option of each question. `answers[i]` is the
 * option index picked for question i, or null for none yet. Nothing goes below zero.
 */
export function applyAnswers(items: ScanItem[], questions: ScanQuestion[], answers: (number | null)[]): ScanItem[] {
  const out = items.map((it) => ({ ...it }))
  questions.forEach((q, qi) => {
    const picked = answers[qi]
    const option = picked == null ? undefined : q.options[picked]
    for (const a of option?.adjustments ?? []) {
      const item = out[a.item_index]
      if (!item) continue
      item.kcal += a.kcal_delta
      item.protein_g += a.protein_g_delta
      item.carbs_g += a.carbs_g_delta
      item.fat_g += a.fat_g_delta
    }
  })
  return out.map((it) => ({
    ...it,
    kcal: Math.max(0, Math.round(it.kcal)),
    protein_g: Math.max(0, tenth(it.protein_g)),
    carbs_g: Math.max(0, tenth(it.carbs_g)),
    fat_g: Math.max(0, tenth(it.fat_g)),
  }))
}

export function mealTotals(items: ScanItem[]): Nutrition {
  const sum = (pick: (it: ScanItem) => number) => items.reduce((total, it) => total + pick(it), 0)
  return {
    kcal: sum((it) => it.kcal),
    protein_g: tenth(sum((it) => it.protein_g)),
    carbs_g: tenth(sum((it) => it.carbs_g)),
    fat_g: tenth(sum((it) => it.fat_g)),
  }
}
