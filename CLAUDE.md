# marathon-coach

- Next.js 16 App Router + TypeScript, Postgres via `postgres` (porsager). No ORM.
- Plan data: `src/lib/plan.ts` (approved weeks in code) plus the `plan_weeks` table (weeks the user writes and approves in the app at `/plan-week`; checks in `src/lib/week-plan.ts`, tested in `week-plan.test.ts`). Day edits (`overrides`) sit on top of both. Don't change approved workouts without the user's approval; approving in the app counts.
- Rebalance rules: `src/lib/rebalance.ts`. Every rule change needs a test in `rebalance.test.ts`.
- Never store GPS tracks or raw provider payloads. Tokens only via `encrypt()`.
- Coach read access: `GET /api/coach/export?from=&to=` (summaries: plan, day status, activities with laps, wellness; max 120 days) with `Authorization: Bearer $COACH_READ_TOKEN` (Vercel env, ≥24 chars; unset = off). Read-only — keep it that way.
- Integration tests only run against `TEST_DATABASE_URL` on localhost (they delete all rows).
- Before pushing: `npm run typecheck && npm test && npm run check:modern-web && npx next build`.
- UI work (pages, components, CSS): look the pattern up with the Modern Web Guidance skill first (`npx -y modern-web-guidance@latest search "<pattern>"` → `retrieve "<id>"`). `check:modern-web` catches part of it; a false positive goes in `scripts/modern-web-allowlist.json` with a reason.
