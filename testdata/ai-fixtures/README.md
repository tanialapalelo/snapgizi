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
