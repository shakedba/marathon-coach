# marathon-coach

- Next.js 16 App Router + TypeScript, Postgres via `postgres` (porsager). No ORM.
- Plan data: `src/lib/plan.ts` (approved weeks in code) plus the `plan_weeks` table (weeks the user writes and approves in the app at `/plan-week`; checks in `src/lib/week-plan.ts`, tested in `week-plan.test.ts`). Day edits (`overrides`) sit on top of both. Don't change approved workouts without the user's approval; approving in the app counts.
- Next week's draft: from Friday (`draftMonday`) the next unwritten week is offered on the home page, `/week` and `/plan-week`, fitted to how this week is going (`adaptWeek` in `week-plan.ts`: km, effort ratings, skip reasons, the last three weeks; not pace; only ever lowers the outline, and lightens that week's TRX with it). Computed on every open (`loadWeekDraft`), never stored or sent to the watch before the athlete approves. Every rule change needs a test.
- Rebalance rules: `src/lib/rebalance.ts`. Every rule change needs a test in `rebalance.test.ts`.
- A niggle in the 3 days before a day (`hasNiggle` in `extras.ts`, loaded by `loadNiggles` in `data.ts`) turns that day's TRX into upper body + core without legs or hops, in the app and on the watch alike (`asTrx(x, legless)`). Days already marked don't change. `pushWorkouts` holds a "push" lock; if the niggles can't be read, the strength on the watch is left as it is.
- Never store GPS tracks or raw provider payloads. Tokens only via `encrypt()`.
- Coach read access: `GET /api/coach/export?from=&to=` (summaries: plan, day status, activities with laps, wellness; max 120 days) with `Authorization: Bearer $COACH_READ_TOKEN` (Vercel env, ≥24 chars; unset = off). Read-only — keep it that way.
- Coach chat: a bubble on every signed-in page (`CoachBubble` in the root layout; `/coach` only redirects home), hidden while typing in a form and during a running TRX workout. `GET`/`POST /api/coach/chat` (signed-in only; off until `ANTHROPIC_API_KEY` is set; model `COACH_CHAT_MODEL`, default `claude-opus-5-5`). Claude only proposes (`propose_changes`, checked in `src/lib/chat-plan.ts`, tested in `chat-plan.test.ts`); nothing is saved until the athlete taps Approve (`answerChatProposal`, which applies the proposal as stored in the chat, and refuses if the days or warnings on the card are no longer true: `sameCard`), which counts as approval. Sends plan, statuses, run summaries and any screenshots the athlete attaches. Chats are stored in `coach_chats` (`src/lib/chat-store.ts`, tested in `chat-store.test.ts`): text, proposals and answers only — screenshots are never stored, only their count.
- Every server action starts with `requireSession()`: the layout's actions are also reachable from the public `/login` (`actions-auth.test.ts` calls them all).
- Integration tests only run against `TEST_DATABASE_URL` on localhost (they delete all rows).
- Before pushing: `npm run typecheck && npm test && npm run check:modern-web && npx next build`.
- UI work (pages, components, CSS): look the pattern up with the Modern Web Guidance skill first (`npx -y modern-web-guidance@latest search "<pattern>"` → `retrieve "<id>"`). `check:modern-web` catches part of it; a false positive goes in `scripts/modern-web-allowlist.json` with a reason.

## Iron rule: expert review of all development (set by the owner, 23 Dec 2026)

Applies to every code change, whatever its size, and is never skipped or bypassed:

1. **Plan first, with the experts.** Before writing code, take the plan to all five experts, at the most senior level, each as a separate reviewer: **technology**, **UX design**, **product**, **running coach** and **TRX coach** (set by the owner, 1 Jan 2027: always all five, in every development). Add security/privacy, data or others as the change needs. Each one must explicitly approve; fix what they find and go back to whoever didn't approve. No code before all five approve.
2. **Review the finished code with them again** before asking to merge. Verify their findings, fix the real ones, and tell the owner what was not adopted and why.
3. **The code must be efficient, minimal and clean**: no more than the change needs, reusing what exists.
4. **No regressions and no conflicts**: tests and checks pass, and the change is checked against `main` and the other open PRs.
