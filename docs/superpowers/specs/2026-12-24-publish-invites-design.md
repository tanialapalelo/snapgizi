# Publishing Snapgizi: new look, invites, landing page, analytics

Status: approved 2026-12-24. `docs/spec-v1.md` is the spec; each stage below changes it before or with its tickets. "(proposed)" marks a choice the maintainer has not made and may change.

## Why
The maintainer wants to post Snapgizi on social media. Today a visitor gets only a login box, the look reads as AI-made and like a school project, and inviting someone means editing a server setting and restarting.

## Goals
- A visitor understands what the app does and can ask for an invite.
- The maintainer approves people, sets how long each may try it and how many scans a day, and can change or end that.
- The maintainer sees how testers use the app and, only for those who agree, their meals.
- The app looks like a real product.

## Non-goals
- Open sign-up, payments, social login, email sending.
- Copying another product's art, layout or branding.
- Charts or dashboards beyond the lists described here.

## Anti-goals
- Ratings, user counts or claims that are not true.
- A surprise AI bill.
- A tester's data being seen without their knowing.
- Shaming: nothing red for over target, no streaks.

## Constraints
Go and Postgres, the React app embedded in the Go binary, one container, self-hosted. Append-only migrations. Public repo: no secrets, no real people's data in fixtures or screenshots. Meal photos are never stored beyond the thumbnail. Agents never deploy or set server settings.

## Approaches

| Managing testers | Trade-off | Verdict |
|---|---|---|
| Admin page in the app | most to build; must be locked to one account | **picked** |
| Commands on the server | little to build, no web surface; poor for reading usage and meals | not picked |
| Outside login service | quick; accounts leave the server; limits and usage still to build | not picked |

| Landing page | Trade-off | Verdict |
|---|---|---|
| Inside the app, shown when signed out | one deploy, one design | **picked** |
| Separate static site | faster, better for search; second thing to maintain | not picked |

## Order
1. New look. 2. Invites and trials. 3. Landing page. 4. Analytics and meal sharing.
Tickets #91, #92 and #93 are finished first, and the stage 1 mockups include their changes (proposed). Each stage works on its own. Social posts come after stage 4, or after stage 3 if the first testers need no analytics. A privacy page is live before any post.

## Stage 1: new look
Direction (proposed; **the maintainer approves mockups of Today, Scan and login before any ticket**):
- Calm and exact. White and warm off-white surfaces, plum as the one accent.
- Nutrient colours only on bars and dots. No tinted card or meal-slot backgrounds.
- Tighter corners; pills no longer the default shape. Lighter text weights.
- Real meal photos where pictures are needed: the maintainer's own, or CC0 / public domain photos of meals. No cartoon plate.
- Desktop: the content is centred. "Log weight" sits with the day's figures.
- Every existing screen changes; no screen gains or loses a feature. `docs/design.md` is rewritten to match.

## Stage 2: invites and trials
- **Request** (public): name, email, one line on why (all length-limited). The answer is the same whether or not the email is already known. Limited per IP, a cap on pending requests (200, proposed) and a hidden honeypot field; no third-party CAPTCHA. Until stage 3 it is a plain "Request an invite" screen reached from login.
- **Admin:** the account whose email equals the `ADMIN_EMAIL` server setting. Every admin endpoint checks this on the server; anyone else gets 404. The maintainer sets the setting at deploy.
- **Admin page:** pending requests (approve or dismiss) and testers (days left, daily scan limit, extend, end access, new link, delete with all their data, after a confirm step).
- **Approve:** choose trial length (7, 14 default, 30, or a typed number of days) and daily scan limit (default 15, proposed range 1 to 15). The limit applies to meal scans and, separately, to workout estimates (proposed).
- **Invite link:** shown to the admin to copy and send by hand. Random, stored only as a hash, single use, expires after 7 days (proposed), token in the URL fragment so server logs do not record it. It opens "set your password"; the email is fixed.
- **Forgotten password (proposed):** the admin makes a new link of the same kind; using it sets a new password and ends old sessions.
- **Trial:** counted in the tester's local days, starting the day the link is used. After the last day they can log in and read, edit and delete what they have, and add meals and weight by hand; scans and AI estimates are refused with a plain message (manual adding after expiry is proposed). Ending access stops sign-in at once and ends their sessions.
- **Existing accounts** and `ALLOWED_EMAILS` keep working as now, with no end date (proposed). The admin page lists them too, marked "no trial"; the admin can set a limit, end date or end access for them like any tester (proposed). Someone deleted but still in `ALLOWED_EMAILS` could sign up again: the maintainer removes the address there.

## Stage 3: landing page
- Shown at `/` when signed out: name, one plain sentence, a real screenshot of a scan (made-up data), three steps (snap, answer up to 2 taps, saved), the privacy line "full photos are never stored", request form, "Log in".
- A signed-in user goes straight to Today, as now.
- Title, description and a preview image in the served HTML, so shared links show a card.
- A privacy page: what is stored, that photos and typed text go to Anthropic's Claude API, that the maintainer sees usage numbers, that visits are counted with their own Umami, how to ask for deletion (contact address chosen by the maintainer).
- English, like the app (proposed).

## Stage 4: analytics and meal sharing
- **Usage, per tester:** days left, last active, days with a meal or workout, scans and workout estimates used, failed scans. Failed scans need a new count. No weight, body details, targets, meals or photos. Accounts that predate the privacy page see a one-time notice saying what the maintainer can now see (proposed).
- **Consent:** an unticked box on "set your password": "Let the maker of Snapgizi see my meals to improve estimates". Changeable in Settings at any time. Signing up works either way. Accounts that predate it are off until turned on in Settings.
- **Shared meals (only while consent is on, read only):** name, slot, time, items with kcal and macros, and the AI's original numbers beside saved ones where the tester corrected them by hand. Never thumbnails, weight, body details, targets or notes. Only meals saved since the latest time consent was switched on (proposed): turning it off hides all of them at once, and switching it on again does not bring them back.
- **Original numbers:** for scans saved from this stage on by a consenting tester, keep the AI's item list as first saved, after the tap answers. A correction is any difference from it: changed, added, removed or unticked items, before saving or later (proposed). Deleting a meal deletes this too.
- The privacy page gains the sharing paragraph.

## Deletion and backups
Deleting a tester removes their data from the app at once. Nightly backups still hold it until they expire: the privacy page says it is gone from backups within 30 days (proposed), and the maintainer sets that expiry on the backup storage before the page goes live.

## Testing
Handler tests against real Postgres for every access rule (not admin, expired trial, used or expired link, consent off). Vitest for the new screens. QA screenshots at 390px and 1440px. No real AI calls.

## Left to the builder
Table and endpoint shapes, how screens are split into tickets, the admin page layout within the new design.
