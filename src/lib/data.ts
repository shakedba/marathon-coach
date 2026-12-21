import * as db from "./db";
import { addDays, weekStart } from "./dates";
import { planWeek } from "./plan";
import { matchWeek } from "./rebalance";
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
