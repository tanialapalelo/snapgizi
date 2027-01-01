# Recorded AI responses

Real replies from the Claude API, saved as returned. Tests replay them through the fake Claude client, so CI never calls the paid API. They hold names and numbers only: no photos, no keys.

Recorded 2026-12-20 with `claude-sonnet-5-5` by `scripts/model-test` (T1, the model comparison). Each file is one full response body (`content[0]` is the `report_meal` tool call).

| File | The meal (photos stay local, not in git) | What it covers |
|---|---|---|
| `single-photo-whole-pack-uncertain.json` | one photo of a 200 g bag of tempeh chips | one item, `uncertain: true`, an amount-eaten question that scales the numbers down (whole / half / quarter pack) |
| `two-photos-readable-label.json` | front and back of a packaged snack bar, label readable | printed label numbers, `uncertain: false`, a "how many bars" question with scaling options |
| `single-photo-drink.json` | one photo of an iced black coffee | a low-calorie item with `uncertain: true` and a question about sugar and milk |

**Not recorded yet:** an unreadable-label photo, and the failure path (non-food photo, API error). Record them with the model-test script and add them here after review.

To add one: run the script on the photo, read `scripts/model-test/results/raw/<model>/<meal>-runN.json`, check it holds no personal data, copy it here with a descriptive name and add a row above.

## A meal described in words

| File | Input | What it covers |
|---|---|---|
| `text-meal-handwritten.json` | a plate of nasi goreng with a fried egg, iced orange | three items that add up to one meal |

**Not a recording:** this one was written by hand in the shape of a real reply. Replace it with a real reply when one has been recorded and checked.

## Workout estimates

Recorded 2026-12-22 with `claude-sonnet-5-5` by `scripts/workout-test` (each reply's tool call is `report_workout`).

| File | Input | What it covers |
|---|---|---|
| `workout-video-oembed.json` | YouTube oEmbed reply for a public 30 minute calisthenics video | the faked title lookup |
| `workout-video-claude.json` | that video's title and channel | "Calisthenics workout", MET 8.0 |
| `workout-swimming-claude.json` | `swimming` | "Swimming", MET 6.0 |
| `workout-indonesian-claude.json` | `lari pagi 5 km` | "Lari pagi", MET 9.8: an Indonesian name stays Indonesian |
| `workout-not-exercise-claude.json` | the literal text `YOUTUBE_LINK` | the fallback for text that is not exercise: "Activity", MET 3.0 |
