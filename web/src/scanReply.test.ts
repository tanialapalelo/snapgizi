import { applyAnswers, mealTotals, type ScanItem, type ScanQuestion } from './scanReply'

const bar: ScanItem = { name: 'Fitbar', portion: '1 bar (20 g)', kcal: 90, protein_g: 2, carbs_g: 15, fat_g: 3.5, uncertain: false }

const howMany: ScanQuestion = {
  text: 'How many bars did you eat?',
  options: [
    { label: '1 bar', adjustments: [] },
    { label: '2 bars', adjustments: [{ item_index: 0, kcal_delta: 90, protein_g_delta: 2, carbs_g_delta: 15, fat_g_delta: 3.5 }] },
    { label: 'Half a bar', adjustments: [{ item_index: 0, kcal_delta: -45, protein_g_delta: -1, carbs_g_delta: -7.5, fat_g_delta: -1.75 }] },
  ],
}

test('the first option, or no answer, leaves the numbers as the AI gave them', () => {
  expect(applyAnswers([bar], [howMany], [0])).toEqual([bar])
  expect(applyAnswers([bar], [howMany], [null])).toEqual([bar])
})

test('an answer adds its deltas to the item', () => {
  const [two] = applyAnswers([bar], [howMany], [1])
  expect(two).toMatchObject({ kcal: 180, protein_g: 4, carbs_g: 30, fat_g: 7 })
})

test('grams stay at one decimal and nothing goes below zero', () => {
  const [half] = applyAnswers([bar], [howMany], [2])
  expect(half).toMatchObject({ kcal: 45, protein_g: 1, carbs_g: 7.5, fat_g: 1.8 })
  const tiny: ScanItem = { ...bar, kcal: 10, protein_g: 0.5, carbs_g: 0.1, fat_g: 0 }
  const [floored] = applyAnswers([tiny], [howMany], [2])
  expect(floored).toMatchObject({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 })
})

test('two questions both apply, and an index outside the items is ignored', () => {
  const sambal: ScanQuestion = {
    text: 'Sambal?',
    options: [
      { label: 'No', adjustments: [] },
      { label: 'Yes', adjustments: [{ item_index: 0, kcal_delta: 25, protein_g_delta: 0, carbs_g_delta: 2, fat_g_delta: 1 }, { item_index: 7, kcal_delta: 999, protein_g_delta: 0, carbs_g_delta: 0, fat_g_delta: 0 }] },
    ],
  }
  const [item] = applyAnswers([bar], [howMany, sambal], [1, 1])
  expect(item?.kcal).toBe(205)
})

test('totals add up every item', () => {
  const rice: ScanItem = { ...bar, name: 'Nasi', kcal: 200, protein_g: 4.1, carbs_g: 44.2, fat_g: 0.4 }
  expect(mealTotals([bar, rice])).toEqual({ kcal: 290, protein_g: 6.1, carbs_g: 59.2, fat_g: 3.9 })
})
