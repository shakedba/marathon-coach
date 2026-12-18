/** Manual strength edits (add / remove / bring a missed session to today). Pure: the caller saves the writes. */
import { addDays, weekStart } from "./dates";
import { nearRace, STRENGTH_IDS, strengthOn, strengthSession, type Extra, type StrengthOverrides } from "./extras";
import { isHard } from "./rebalance";
import type { ExtraStatus, Text, Workout } from "./types";

export type StrengthOp = { kind: "add"; id: string } | { kind: "remove" } | { kind: "bring"; from: string };

const t = (en: string, he: string): Text => ({ en, he });

export function parseStrengthOp(s: string | undefined | null): StrengthOp | null {
  if (!s) return null;
  if (s === "remove") return { kind: "remove" };
  const add = /^add-([A-Z+1]{1,3})$/.exec(s);
  if (add) return (STRENGTH_IDS as readonly string[]).includes(add[1]) ? { kind: "add", id: add[1] } : null;
  const br = /^bring-(\d{4}-\d{2}-\d{2})$/.exec(s);
  return br ? { kind: "bring", from: br[1] } : null;
}
export const strengthOpKey = (op: StrengthOp) => (op.kind === "add" ? `add-${op.id}` : op.kind === "bring" ? `bring-${op.from}` : "remove");

export interface StrengthState {
  /** Monday-Sunday planned runs (with overrides). */
  week: Workout[];
  sov: StrengthOverrides;
  /** `${date}:strength` -> done | skipped | partial */
  status: Record<string, ExtraStatus>;
}

export interface StrengthEdit {
  block: Text | null;
  warnings: Text[];
  /** date -> session id (null = none) to store. */
  writes: { date: string; id: string | null }[];
  /** The session the day gets (add / bring). */
  session: Extra | null;
}

const days = (ws: string) => Array.from({ length: 7 }, (_, i) => addDays(ws, i));

/**
 * Earlier days this week whose strength session was neither done nor already moved (today's counts once skipped).
 * A partly done session counts as done: the rest isn't made up.
 */
export function missedStrength(date: string, today: string, s: StrengthState): string[] {
  const st = (d: string) => s.status[`${d}:strength`];
  return days(weekStart(date)).filter((d) => d < date && (d < today || st(d) === "skipped") && !!strengthOn(d, s.sov) && st(d) !== "done" && st(d) !== "partial");
}

/**
 * Later days this week a skipped strength session can be moved to (offered right after the skip; 17 Dec 2026,
 * athlete), each with whether its preview carries a warning.
 */
export function strengthMoveTargets(from: string, today: string, s: StrengthState): { date: string; warn: boolean }[] {
  if (s.status[`${from}:strength`] !== "skipped" || !strengthOn(from, s.sov)) return [];
  return days(weekStart(from))
    .filter((d) => d > from && d >= today)
    .map((d) => ({ date: d, r: applyStrengthEdit(d, { kind: "bring", from }, today, s) }))
    .filter((x) => !x.r.block)
    .map((x) => ({ date: x.date, warn: x.r.warnings.length > 0 }));
}

/** Sessions offered for a day without strength: this week's own sessions, else the phase default (A). */
export function addChoices(date: string, s: StrengthState): string[] {
  const ids = days(weekStart(date)).map((d) => strengthOn(d, {})?.id).filter((x): x is string => !!x);
  return ids.length ? [...new Set(ids)] : ["A"];
}

export function applyStrengthEdit(date: string, op: StrengthOp, today: string, s: StrengthState): StrengthEdit {
  const bad = (en: string, he: string): StrengthEdit => ({ block: t(en, he), warnings: [], writes: [], session: null });
  if (date < today) return bad("Past days can't be changed.", "אי אפשר לשנות ימים שעברו.");
  const current = strengthOn(date, s.sov);
  if (op.kind === "remove") {
    if (!current) return bad("No strength session on this day.", "אין אימון כוח ביום הזה.");
    return { block: null, warnings: [], writes: [{ date, id: null }], session: null };
  }
  if (current) return bad("This day already has a strength session.", "ביום הזה כבר יש אימון כוח.");
  if (nearRace(date)) return bad("No strength in the last 10 days before a race.", "אין כוח ב-10 הימים שלפני מרוץ.");

  let id: string;
  const writes: StrengthEdit["writes"] = [];
  if (op.kind === "bring") {
    if (!missedStrength(date, today, s).includes(op.from)) return bad("That session can't be moved here.", "את האימון הזה אי אפשר להעביר לכאן.");
    id = strengthOn(op.from, s.sov)!.id;
    writes.push({ date: op.from, id: null });
  } else {
    id = op.id;
  }
  const session = strengthSession(date, id)!;
  writes.push({ date, id });

  const warnings: Text[] = [];
  const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
  const after: StrengthOverrides = { ...s.sov, ...Object.fromEntries(writes.map((w) => [w.date, w.id])) };
  const near = [addDays(date, -1), addDays(date, 1)].filter((d) => !!strengthOn(d, after));
  if (near.length) warnings.push(t(`Strength two days in a row (${near.map(dm).join(", ")}). Leave a day between sessions.`, `כוח יומיים ברצף (${near.map(dm).join(", ")}). כדאי יום הפסקה בין אימוני כוח.`));
  const next = s.week.find((w) => w.date === addDays(date, 1)) ?? null;
  const heavy = id.startsWith("B") || id === "A";
  if (heavy && next && (isHard(next) || next.type === "long")) {
    warnings.push(t(`Tomorrow is ${next.title.en}: leg strength today can take the edge off it.`, `מחר ${next.title.he}: כוח רגליים היום עלול לפגוע בו.`));
  }
  const today_ = s.week.find((w) => w.date === date);
  if (today_ && isHard(today_)) warnings.push(t("Today's run is a quality session: do strength after it, not before.", "הריצה היום היא אימון איכות: כוח אחריה, לא לפניה."));
  return { block: null, warnings, writes, session };
}
