# Marathon Coach · מאמן מרתון

Personal coaching app for the Haifa Marathon (20 Nov 2026) and Tel Aviv Marathon (26 Feb 2027).
Hebrew + English, phone-first (installable to the home screen).

## What it does
- **Today**: the day's workout (distance, pace, HR cap, steps), Done / Skipped + reason, low-recovery warning.
- **Week**: plan vs. actual per day; missed, partial and moved sessions.
- **Rebalance**: a skip (no time / tired / ill / fever / niggle) produces a **suggested** change you accept or reject. Rules are in `src/lib/rebalance.ts` and covered by tests.
- **Move after a skip**: right after you skip a run, strength or mobility session, the app offers to move it to the next day (highlighted) or another later day that week. Runs and strength open a preview with safety warnings first (⚠️ marks days that have one); mobility moves in one tap to a day without its own session. No offer after ill / fever / niggle: those rules decide the week.
- **Garmin (unofficial)**: full activity history with laps, recovery data (HRV, sleep, Body Battery, training readiness, resting HR), and the next 7 days of workouts pushed to the Garmin calendar so they appear on the watch.
- **Strava (official API)**: backup source; copies of Garmin runs are de-duplicated.
- **Progress**: weekly volume vs. plan, HR at marathon pace over time, Riegel prediction, recovery table.
- **Races**: countdowns, Haifa race plan, fueling, race-morning schedule, Tel Aviv outline.
- **TRX** (`/trx`, More → TRX workout): a separate full-screen mini app with an animated figure for each suspension exercise, three sessions (full body / light / upper body + core), a work/rest interval timer (beeps, voice cue, screen stays on) and the suggested dose for the current Tel Aviv phase. Add it to the home screen from `/trx` for its own icon. Since 18 Dec 2026 TRX is the default for every planned strength day (A → light, B → full body A/B by week, C → upper body + core, 1 round; B+P keeps ~5 min of plyometrics before it): the day card, the week and the Garmin calendar show the TRX workout, with the classic session one tap away. The finish screen marks that day's strength as done. **Stopping early:** "⏹ End" (or the end button while paused) asks to end and save, continue, or leave without saving; a saved stop marks the day "partly done" (◐ on home and week), keeps where it stopped in `trx_log.stopped` (percent, round, planned minutes, optional reason: time / tired / pain), sends the actual minutes to Garmin / Strava, never counts as easy for the work-time step-up, and a pain stop shows the no-legs caution on strength days in the next 3 days. The day card also has "Partly done" for a session logged outside the app. Also: build your own workout from the library (saved in the account), a round-done screen, a quiet night mode, resume after an interruption, session RPE saved to `trx_log`, and a work-time suggestion from recent ratings (up only in build weeks).

## Security and privacy
- Single-user login (password, httpOnly + Secure + SameSite cookie). 5 failed logins lock the login for 15 min.
- Garmin password is used once to log in and is **never stored**. Garmin and Strava tokens are stored **encrypted** (AES-256-GCM, key from `ENCRYPTION_KEY`).
- Only run summaries (distance, time, HR, laps) and daily recovery numbers are stored. **No GPS tracks, no raw payloads.**
- Strava OAuth uses a `state` check. Server actions validate their inputs. Strict security headers (CSP, frame-ancestors none, HSTS, noindex).
- Settings → "Delete all data" wipes every table.
- Sync is guarded by a DB lock (cron / button / login can't double-push workouts) and finishes within the 60 s function limit; history imports resume where they stopped.

## Unofficial Garmin access: know the trade-off
Garmin has no public API for personal apps. This uses the same login flow as the maintained open-source `python-garminconnect` library (0.3.20): mobile SSO login, then a DI OAuth2 token. (The older OAuth1 flow used by `garth` stopped working in March 2026.)
It can break when Garmin changes things, and it's against Garmin's terms of use. If Garmin's login blocks the server, runs keep arriving through Strava. To revoke access at any time, change your Garmin password.

## Deploy (Vercel + Neon)
1. Import this repo in Vercel.
2. Storage → create a **Neon Postgres** database and connect it to the project (sets `DATABASE_URL`).
3. Add env vars from `.env.example` (`APP_PASSWORD`, `ENCRYPTION_KEY`, `CRON_SECRET`, `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET`).
4. Strava app (https://www.strava.com/settings/api): set **Authorization Callback Domain** to your Vercel domain.
5. Deploy, log in, Settings → connect Garmin (code from email/app if 2-step is on), then connect Strava.
6. Tap "Sync now" a few times to finish the full-history import (or let the daily cron do it at 03:45 Israel time).

The schema is created automatically on first use.

## Develop
```bash
npm install
npm run typecheck && npm test
# integration tests (LOCAL Postgres only; they wipe the test DB):
TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/mc_test npm test
```
