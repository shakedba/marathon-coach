import { hasNiggle, painSkips } from "./extras";
import * as db from "./db";
import { addDays, todayLocal, weekStart } from "./dates";
import { buildDay, outlineFor, planFor, planWeek, type DayChoice } from "./plan";
import { isHard, matchWeek, weekKm, type DayMatch } from "./rebalance";
import { adaptWeek, checkWeek, draftMonday, fatigued, projectWeek, suggestWeek, weekWritable } from "./week-plan";
import { postponeTargets } from "./edit";
import type { Proposal, Workout } from "./types";

export async function loadWeek(anyDate: string, today: string) {
  const ws = weekStart(anyDate);
  const we = addDays(ws, 6);
  const [overrides, statuses, acts, strength, mobility] = await Promise.all([
    db.overridesBetween(ws, we), db.statusesBetween(ws, we), db.activitiesBetween(ws, we), db.strengthOverridesBetween(ws, we),
    db.mobilityOverridesBetween(ws, we),
  ]);
  const plan = planWeek(ws, overrides);
  return { ws, plan, days: matchWeek(plan, acts, statuses, today), overrides, strength, mobility };
}

/**
 * For each pending proposal: the later days its skipped session can still be moved to (offered next to the
 * coach's suggestion). Empty after ill / fever / niggle, or once moved.
 */
export async function proposalMoves(items: { id: number; proposal: Proposal }[], today: string): Promise<Record<number, { date: string; warn: boolean }[]>> {
  const out: Record<number, { date: string; warn: boolean }[]> = {};
  await Promise.all(items.map(async ({ id, proposal: p }) => {
    const from = p.trigger.date;
    if (from < weekStart(today) || weekStart(from) !== p.weekStart) return;
    const [ov, acts] = await Promise.all([db.overridesBetween(p.weekStart, addDays(p.weekStart, 6)), db.activitiesBetween(from, from)]);
    out[id] = postponeTargets(planWeek(p.weekStart, ov), from, p.trigger.reason, today, acts.some((a) => /run/i.test(a.sport)));
  }));
  return out;
}

export const dbConfigured = () => !!(process.env.DATABASE_URL || process.env.POSTGRES_URL);

/** Planned weeks (overrides applied) by Monday: what a chat proposal is checked against. */
export async function loadPlanWeeks(mondays: string[]): Promise<Record<string, Workout[]>> {
  const entries = await Promise.all(mondays.map(async (m) => [m, planWeek(m, await db.overridesBetween(m, addDays(m, 6)))] as const));
  return Object.fromEntries(entries);
}

/** A week that was never written has no plan of its own: its days as the outline suggests them (a written one has all its days as overrides). */
function suggested(monday: string): Record<string, Workout> {
  if (!weekWritable(monday, monday) || !outlineFor(monday)) return {};
  return Object.fromEntries(suggestWeek(monday, []).map((c, i) => [addDays(monday, i), buildDay(addDays(monday, i), c)]));
}

/**
 * What was reported in the 3 days before `from` and up to `to` (skips, and TRX stopped for pain as a niggle), and the
 * days from today on whose TRX loses its legs for it. Throws on a database error: the watch must not get the full workout then.
 */
export async function loadNiggles(from: string, to: string, today: string) {
  const since = addDays(from, -3);
  const [skips, logs, status] = await Promise.all([db.recentSkips(since, to), db.trxLogsBetween(since, to), db.extraStatusesBetween(from, to)]);
  const reported = [...skips, ...painSkips(logs)];
  const legless = new Set<string>();
  for (let d = from < today ? today : from; d <= to; d = addDays(d, 1)) if (hasNiggle(reported, d, !!status[`${d}:strength`])) legless.add(d);
  return { reported, status, legless };
}

/** A hard run on one of the two days after `date`. */
export async function hardSoon(date: string): Promise<boolean> {
  const days = [addDays(date, 1), addDays(date, 2)];
  const ov = await db.overridesBetween(days[0], days[1]).catch(() => ({}) as Record<string, Workout>);
  return days.some((d) => isHard(planFor(d, { ...suggested(weekStart(d)), ...ov })));
}

/** A week to write: the draft fitted to how the weeks before it went, its checks, and what is stored now. */
export async function loadWeekDraft(ws: string, today: string) {
  const before = addDays(ws, -7);
  const from = addDays(ws, -21);
  const to = addDays(ws, -1);
  const [prevOv, curOv, saved, acts, statuses, sov, trx] = await Promise.all([
    db.overridesBetween(from, to), db.overridesBetween(ws, addDays(ws, 6)), db.planWeekChoices(ws),
    db.activitiesBetween(from, to), db.statusesBetween(from, to), db.strengthOverridesBetween(ws, addDays(ws, 6)),
    db.trxLogsBetween(before, to),
  ]);
  const asRun = (monday: string) => matchWeek(planWeek(monday, { ...suggested(monday), ...prevOv }), acts, statuses, today);
  const prevDays = asRun(before);
  const projected = projectWeek(prevDays, today);
  const earlier = [from, addDays(ws, -14)].map((monday) => {
    const w = projectWeek(asRun(monday), today);
    return { monday, km: weekKm(w.week), longest: w.longest };
  });
  const current = planWeek(ws, curOv);
  const trxPain = painSkips(trx);
  // No outline (after the last race): nothing to draft from, so the form starts empty.
  const outlined = !!outlineFor(ws);
  const { choices: all, reasons, strength } = outlined
    ? adaptWeek(ws, suggestWeek(ws, projected.week), prevDays, today, earlier, sov, trxPain.length > 0)
    : { choices: Array.from({ length: 7 }, (): DayChoice => ({ kind: "rest", km: 0 })), reasons: [], strength: {} };
  const choices: (DayChoice | null)[] = all.map((c, i) => (addDays(ws, i) < today ? null : c));
  const peak = Math.max(weekKm(projected.week), ...earlier.map((w) => w.km));
  const check = checkWeek(ws, choices, projected.week, current, today, reasons.length > 0, peak);
  // Approved early, then the week turned out worse: the draft is now lower than the approved week. Offered, never applied.
  const approved = saved ? todayLocal(new Date(saved.approvedAt)) : null;
  const worse = (d: DayMatch) => ["missed", "partial", "skipped"].includes(d.state) || (d.actualKm > 0 && d.actualKm < d.plan.km * 0.9) || fatigued(d);
  const lower = !!approved && ws >= today && !check.block && check.km < weekKm(current) && (prevDays.some((d) => d.date >= approved && worse(d)) || trxPain.some((l) => l.date >= approved));
  return { ws, outlined, saved, current, currentKm: weekKm(current), prev: projected.week, peak, sov, pendingKm: Math.round(projected.pendingKm), choices, reasons, strength, check, lower };
}
export type WeekDraft = Awaited<ReturnType<typeof loadWeekDraft>>;

/** The draft offered by default (from Friday: next week), when there is something to approve. */
export async function loadDefaultDraft(today: string): Promise<WeekDraft | null> {
  const ws = draftMonday(today);
  if (!weekWritable(ws, today)) return null;
  const d = await loadWeekDraft(ws, today);
  return d.outlined && !d.check.block && (!d.saved || d.lower) ? d : null;
}
