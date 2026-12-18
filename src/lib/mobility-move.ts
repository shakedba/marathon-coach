/**
 * Moving a skipped mobility session to a later day (17 Dec 2026, athlete). Mobility comes after every run, so it
 * only moves to a day that has none of its own (in practice a rest day). Pure: the caller saves the writes.
 */
import { addDays, weekStart } from "./dates";
import { mobilityOn, type MobilityOverrides } from "./extras";
import type { ExtraStatus, Text, Workout } from "./types";

export interface MobilityState {
  /** Monday-Sunday planned runs (with overrides). */
  week: Workout[];
  mov: MobilityOverrides;
  /** `${date}:mobility` -> done | skipped */
  status: Record<string, ExtraStatus>;
}

const t = (en: string, he: string): Text => ({ en, he });

/** Later days this week without a mobility session of their own; `nextHasOwn`: the next day already has one. */
export function mobilityMoveTargets(from: string, today: string, s: MobilityState): { targets: string[]; nextHasOwn: boolean } {
  const run = s.week.find((w) => w.date === from);
  const none = { targets: [], nextHasOwn: false };
  if (!run || s.status[`${from}:mobility`] !== "skipped" || !mobilityOn(from, run, s.mov)) return none;
  const later = s.week.filter((w) => w.date > from && w.date >= today && w.type !== "race" && weekStart(w.date) === weekStart(from));
  return {
    targets: later.filter((w) => !mobilityOn(w.date, w, s.mov)).map((w) => w.date),
    nextHasOwn: later.some((w) => w.date === addDays(from, 1) && !!mobilityOn(w.date, w, s.mov)),
  };
}

export function applyMobilityMove(from: string, to: string, today: string, s: MobilityState): { block: Text | null; writes: { date: string; on: boolean }[] } {
  if (!mobilityMoveTargets(from, today, s).targets.includes(to)) {
    return { block: t("Mobility can't be moved to that day.", "אי אפשר להעביר את הגמישות ליום הזה."), writes: [] };
  }
  return { block: null, writes: [{ date: from, on: false }, { date: to, on: true }] };
}
