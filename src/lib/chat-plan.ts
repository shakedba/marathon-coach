/**
 * Plan changes proposed in the coach chat: the same safety checks as a change made by hand (checkEdit, choiceError),
 * applied to every week a proposal touches. Pure: the caller loads the weeks and, once the athlete approves in the
 * app, saves `writes` as overrides. Nothing is saved while the chat is talking.
 */
import { addDays, weekStart } from "./dates";
import { buildDay, choiceError, DAY_KINDS, isRaceDay, type DayChoice, type DayKind } from "./plan";
import { checkEdit, rest, weekKm } from "./rebalance";
import type { Text, Workout } from "./types";

const t = (en: string, he: string): Text => ({ en, he });
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const KINDS = new Set<string>(DAY_KINDS.map((k) => k.kind));

/** How far ahead the chat may change the plan, and how many days one proposal may touch. */
export const CHAT_HORIZON_DAYS = 56;
export const CHAT_MAX_CHANGES = 10;

/** `set`: the day becomes a workout of that kind. `swap`: two days trade workouts (any weeks, both today or later). */
export type ChatChange =
  | { action: "set"; date: string; kind: DayKind; km: number; x?: number }
  | { action: "swap"; date: string; with: string };

export interface ChatLine {
  date: string;
  before: Text;
  after: Text;
}

export interface ChatCheck {
  block: Text | null;
  warnings: Text[];
  writes: { w: Workout; reason: string }[];
  lines: ChatLine[];
  /** km per touched week, before -> after. */
  weeks: { weekStart: string; before: number; after: number }[];
}

/**
 * The card the athlete approves still says what would be saved: the same days, before and after, and the same warnings.
 * Week totals may differ (another proposal approved in the same week).
 */
export function sameCard(shown: Pick<ChatCheck, "lines" | "warnings">, now: Pick<ChatCheck, "lines" | "warnings">): boolean {
  const key = (c: Pick<ChatCheck, "lines" | "warnings">) => JSON.stringify([c.lines.map((l) => [l.date, l.before.he, l.after.he]), c.warnings.map((w) => w.he)]);
  return key(shown) === key(now);
}

const isDate = (v: unknown): v is string => typeof v === "string" && ISO.test(v) && !Number.isNaN(Date.parse(v));

/** Read changes from untrusted input (the model's tool call, or the approve button). Null if any entry is malformed. */
export function parseChanges(input: unknown): ChatChange[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > CHAT_MAX_CHANGES) return null;
  const out: ChatChange[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== "object") return null;
    const o = raw as Record<string, unknown>;
    if (!isDate(o.date)) return null;
    if (o.action === "swap") {
      if (!isDate(o.with)) return null;
      out.push({ action: "swap", date: o.date, with: o.with });
    } else if (o.action === "set") {
      if (typeof o.kind !== "string" || !KINDS.has(o.kind)) return null;
      const km = o.kind === "rest" ? 0 : Number(o.km);
      const x = o.x == null || o.x === "" ? undefined : Number(o.x);
      if (!Number.isFinite(km) || (x !== undefined && !Number.isFinite(x))) return null;
      out.push({ action: "set", date: o.date, kind: o.kind as DayKind, km, ...(x !== undefined ? { x } : {}) });
    } else return null;
  }
  return out;
}

/** Monday of every week a list of changes touches (to load them before checking). */
export function weeksTouched(changes: ChatChange[]): string[] {
  const s = new Set<string>();
  for (const c of changes) {
    s.add(weekStart(c.date));
    if (c.action === "swap") s.add(weekStart(c.with));
  }
  return [...s].sort();
}

const NOTE = t("Changed in the coach chat", "שונה בצ'אט המאמן");

/**
 * Check a proposal against the planned weeks (`weeks`: Monday -> 7 workouts with overrides applied).
 * Blocks: malformed or repeated days, past days, beyond the horizon, race day, race week (via checkEdit), invalid workouts.
 */
export function checkChatChanges(changes: ChatChange[], weeks: Record<string, Workout[]>, today: string): ChatCheck {
  const empty = { warnings: [], writes: [], lines: [], weeks: [] };
  const bad = (en: string, he: string): ChatCheck => ({ block: t(en, he), ...empty });
  const last = addDays(today, CHAT_HORIZON_DAYS);
  const touched = changes.flatMap((c) => (c.action === "swap" ? [c.date, c.with] : [c.date]));
  if (new Set(touched).size !== touched.length) return bad("Each day can appear only once in a proposal.", "כל יום יכול להופיע רק פעם אחת בהצעה.");
  for (const d of touched) {
    if (d < today) return bad(`${dm(d)} is in the past.`, `${dm(d)} כבר עבר.`);
    if (d > last) return bad(`${dm(d)} is more than ${CHAT_HORIZON_DAYS} days ahead.`, `${dm(d)} רחוק יותר מ-${CHAT_HORIZON_DAYS} ימים.`);
    if (isRaceDay(d)) return bad("Race day can't be changed.", "אי אפשר לשנות את יום המרוץ.");
    if (!weeks[weekStart(d)]) return bad(`Week of ${dm(weekStart(d))} not loaded.`, `השבוע של ${dm(weekStart(d))} לא נטען.`);
  }

  const before = new Map<string, Workout>();
  for (const wk of Object.values(weeks)) for (const w of wk) before.set(w.date, w);
  const after = new Map(before);
  const writes: ChatCheck["writes"] = [];
  for (const c of changes) {
    if (c.action === "set") {
      const choice: DayChoice = { kind: c.kind, km: c.km, ...(c.x !== undefined ? { x: c.x } : {}) };
      const err = choiceError(choice);
      if (err) return bad(`${dm(c.date)}: ${err.en}`, `${dm(c.date)}: ${err.he}`);
      const w = c.kind === "rest" ? rest(c.date, NOTE) : { ...buildDay(c.date, choice) };
      after.set(c.date, w);
      writes.push({ w, reason: "chat:set" });
    } else {
      if (c.date === c.with) return bad("A day can't swap with itself.", "אי אפשר להחליף יום עם עצמו.");
      const a = before.get(c.date)!;
      const b = before.get(c.with)!;
      if (a.type === "rest" && b.type === "rest") return bad(`${dm(c.date)} and ${dm(c.with)} are both rest days.`, `${dm(c.date)} ו-${dm(c.with)} שניהם ימי מנוחה.`);
      const moved = (w: Workout, from: string, to: string): Workout =>
        w.type === "rest" ? rest(to, NOTE) : { ...w, date: to, notes: t(`Moved from ${from} in the coach chat`, `הוזז מ-${from} בצ'אט המאמן`) };
      const toB = moved(a, c.date, c.with);
      const toA = moved(b, c.with, c.date);
      after.set(c.with, toB);
      after.set(c.date, toA);
      // Same reasons as a move by hand, so "back to plan" on one day reverts its partner too.
      writes.push({ w: toA, reason: `swap:${c.with}` }, { w: toB, reason: `swap:${c.date}` });
    }
  }

  const warnings: Text[] = [];
  const weekKms: ChatCheck["weeks"] = [];
  for (const ws of Object.keys(weeks).sort()) {
    const changed = touched.filter((d) => weekStart(d) === ws);
    if (!changed.length) continue;
    const b = weeks[ws];
    const a = b.map((w) => after.get(w.date)!);
    // A swap inside one week is a move (two days); across weeks each side is checked as a single-day change.
    const r = checkEdit(b, a, changed, today);
    if (r.block) return { block: r.block, ...empty };
    warnings.push(...r.warnings);
    weekKms.push({ weekStart: ws, before: weekKm(b), after: weekKm(a) });
  }
  const lines = touched
    .slice()
    .sort()
    .map((d) => ({ date: d, before: before.get(d)!.title, after: after.get(d)!.title }));
  return { block: null, warnings, writes, lines, weeks: weekKms };
}
