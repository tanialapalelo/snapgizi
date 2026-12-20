import { fitWithin } from './photo'

test.each([
  [4000, 3000, 1600, 1200],
  [3000, 4000, 1200, 1600],
  [800, 600, 800, 600],
  [1600, 1600, 1600, 1600],
])('%i x %i fits to %i x %i', (w, h, ew, eh) => {
  expect(fitWithin(w, h, 1600)).toEqual({ width: ew, height: eh })
})
