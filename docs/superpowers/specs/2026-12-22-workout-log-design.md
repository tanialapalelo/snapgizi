# Workout log: design

Status: approved 2026-12-22; "a link plus an optional note" was added the same day and is described in the spec. `docs/spec-v1.md` is the spec; this file records why it looks that way.

## Why
The maintainer works out (YouTube videos, swimming, other things), sometimes a whole video and sometimes a few minutes. They want a record of it and a rough idea of the calories burned.

## Goals
- Log a workout by pasting a YouTube link or typing what it was, plus how many minutes.
- See an estimate of kcal burned per workout and a total for the day.
- Edit and delete a workout.

## Non-goals
- Burned calories never change targets or "kcal left" (decided by the maintainer).
- No step counting, watch sync, charts, workout plans, or sets and reps.
- The AI does not watch videos or read transcripts.
- No Google API key; video length is not looked up.
- Links from sites other than YouTube are not looked up.
- No adding workouts to past days (meals can't be added to past days either).

## Anti-goals
- Logging feels like a chore.
- Shaming: no streaks, no "you missed a day", nothing red. A day without workouts shows only "+ Add workout".
- An estimate that looks precise. It is always worded "about".
- A surprise API bill.

## Approaches
| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | The AI reads the typed words or the video title and picks the activity and intensity | handles any activity; one small AI call; the length of a whole video is typed | **picked by the maintainer** |
| B | Pick from a fixed list, set intensity and minutes | free and instant; cannot check a link; the list never covers everything | not picked |
| C | A, plus the YouTube Data API | fills in video length; needs a Google API key on the server | not picked; can be added later |

## Flow
1. Today has a "Workouts" section under the meals, with "+ Add workout". The nav does not change.
2. One field: "Paste a YouTube link or say what you did" (at most 200 characters). One field: minutes.
3. A YouTube link with a start time (`t=90`, `t=90s`, `t=1m30s`) fills minutes with that time rounded to the nearest minute (at least 1), labelled "from your link". It means "I stopped here". It stays editable. A link without it leaves minutes empty.
4. "Estimate" shows: name, minutes, "about N kcal". Name and minutes can be changed; kcal follows the minutes with no new AI call.
5. "Save". The section lists today's workouts with "about N kcal burned" as the total.
6. Tap a workout to change its name or minutes, or delete it (with a confirm step). A hand-typed workout also has an editable kcal field, and its kcal does not change on its own when minutes change (design call).
7. History's day view shows that day's workouts and total, with the same edit and delete.
8. A day with workouts but no meals is still listed in History, saying "no meals logged", so it can be opened. It does not count in the kcal average or the target percentage. Rows of days with meals do not change (design call).

```
Workouts                      about 340 kcal burned
  Swimming · 30 min                 about 220 kcal
  20 min full body HIIT · 12 min    about 120 kcal
  + Add workout
```

## The estimate
- The AI returns a short activity name and a MET value (how hard the activity is). Nothing else decides the number.
- The server computes `kcal = MET × body weight (kg) × minutes / 60` in integers (MET stored in tenths), rounded to the nearest 10. MET is limited to 1.0–18.0 and minutes to 1–600.
- Weight is the latest logged weight up to today. With none logged, the app asks for it first, in place, and saves it as today's weight. (Onboarding does not store weight.)
- The stored kcal is not recalculated when the weight changes later. Changing minutes on a saved workout recalculates from its stored MET and the weight it was first computed with.
- A video that was logged before reuses its saved name and MET: same answer every time, no AI call.

## YouTube
- The server takes only the video ID from `youtube.com/watch`, `youtube.com/shorts`, `youtube.com/live`, `m.youtube.com` and `youtu.be` links, then builds the request to YouTube's oEmbed address itself. It never fetches a user-supplied URL.
- oEmbed gives title and channel name, not length (checked 2026-12-22).
- Title and channel go to the AI in a block marked as untrusted text, like the scan note.
- If the lookup fails (private, removed, offline), the app says so and asks the user to type what they did.

## Cost, privacy, failure
- A separate cap of 15 AI estimates per user per local day. It does not use up meal scans.
- The AI gets only the typed text or the title and channel: no weight, age or account data. YouTube gets only the video ID. Typed text and titles are never logged.
- This adds two cases to the spec's anti-goal about data leaving the server: one AI call per new workout, and one YouTube lookup per link.
- If the AI call fails or the cap is reached, the user types name, minutes and kcal by hand. Logging is never blocked.

## Data and API
- New migration: `workouts` (client UUID, user, done_at, name, youtube video ID or null, minutes, MET tenths or null for a hand-typed entry, weight tenths or null, kcal integer) and the per-day estimate count.
- New package `internal/workouts` (service and repository), wired into `httpapi`.
- Endpoints: estimate (saves nothing), save (idempotent by client UUID), edit, delete. `/api/today` and `/api/days/{date}` also return the day's workouts and their total. Meal totals are unchanged.
- A day is the user's local day.

## Testing and the one human step
- Handler tests through HTTP against real Postgres. Claude **and the YouTube lookup** are faked with recorded responses (today the rule says only Claude is faked; `CLAUDE.md` and the spec change with this).
- Recorded Claude responses must be real and approved by the maintainer. So, as with the model test: the first ticket writes the prompt and a small script, the maintainer runs it with their API key on a few inputs (a video title, "swimming", an Indonesian description) and commits the replies. The API ticket is blocked on that.
- QA runs with the fixtures, so it needs no key and no network access to YouTube.

## Tickets (rough order)
1. Spec update (a docs PR, not a factory ticket).
2. Prompt, response schema and the recording script.
3. Human: run the script, check the answers, commit the fixtures.
4. API: table, link parsing, estimate, save, edit, delete, day totals.
5. Screens: Today section and History day view.

## Left to the builder
Response schema and prompt wording, package layout, endpoint names and JSON shapes, layout within `docs/design.md`.
