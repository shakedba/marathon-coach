import * as db from "./db";
import { addDays, todayLocal, weekStart } from "./dates";
import { buildDay, outlineFor, planWeek, type DayChoice } from "./plan";
import { matchWeek, weekKm } from "./rebalance";
import { adaptWeek, checkWeek, draftMonday, projectWeek, suggestWeek, weekWritable } from "./week-plan";
import { postponeTargets } from "./edit";
import type { Proposal } from "./types";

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
export async function loadPlanWeeks(mondays: string[]): Promise<Record<string, import("./types").Workout[]>> {
  const entries = await Promise.all(mondays.map(async (m) => [m, planWeek(m, await db.overridesBetween(m, addDays(m, 6)))] as const));
  return Object.fromEntries(entries);
}

/** A week to write: the draft fitted to how the week before it went, its checks, and what is stored now. */
export async function loadWeekDraft(ws: string, today: string) {
  const before = addDays(ws, -7);
  const to = addDays(ws, -1);
  const [prevOv, curOv, saved, prevSaved, acts, statuses] = await Promise.all([
    db.overridesBetween(before, to), db.overridesBetween(ws, addDays(ws, 6)), db.planWeekChoices(ws), db.planWeekChoices(before),
    db.activitiesBetween(before, to), db.statusesBetween(before, to),
  ]);
  // A week that was never written has no plan of its own: judge it against its suggestion.
  const unwritten = !prevSaved && weekWritable(before, before) && !!outlineFor(before);
  const base = unwritten ? Object.fromEntries(suggestWeek(before, []).map((c, i) => [addDays(before, i), buildDay(addDays(before, i), c)])) : {};
  const prevDays = matchWeek(planWeek(before, { ...base, ...prevOv }), acts, statuses, today);
  const projected = projectWeek(prevDays, today);
  const current = planWeek(ws, curOv);
  // No outline (after the last race): nothing to draft from, so the form starts empty.
  const outlined = !!outlineFor(ws);
  const { choices: all, reasons } = outlined
    ? adaptWeek(ws, suggestWeek(ws, projected.week), prevDays, today)
    : { choices: Array.from({ length: 7 }, (): DayChoice => ({ kind: "rest", km: 0 })), reasons: [] };
  const choices: (DayChoice | null)[] = all.map((c, i) => (addDays(ws, i) < today ? null : c));
  const check = checkWeek(ws, choices, projected.week, current, today, reasons.length > 0);
  // Approved early, then a run was missed: the draft is now lower than the approved week. Offered, never applied.
  const approved = saved ? todayLocal(new Date(saved.approvedAt)) : null;
  const lower = !!approved && ws >= today && !check.block && check.km < weekKm(current)
    && prevDays.some((d) => d.date >= approved && ["missed", "partial", "skipped"].includes(d.state));
  return { ws, outlined, saved, current, currentKm: weekKm(current), prev: projected.week, pendingKm: Math.round(projected.pendingKm), choices, reasons, check, lower };
}
export type WeekDraft = Awaited<ReturnType<typeof loadWeekDraft>>;

/** The draft offered by default (from Friday: next week), when there is something to approve. */
export async function loadDefaultDraft(today: string): Promise<WeekDraft | null> {
  const ws = draftMonday(today);
  if (!weekWritable(ws, today)) return null;
  const d = await loadWeekDraft(ws, today);
  return d.outlined && !d.check.block && (!d.saved || d.lower) ? d : null;
}
