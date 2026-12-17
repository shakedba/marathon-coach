/** Manual workout edits (move / easier / shorter / rest / easy run of N km). Pure: returns the new workouts, the caller saves them. */
import { weekStart } from "./dates";
import { checkEdit, easyVersion, rest, scaleWorkout, type EditCheck } from "./rebalance";
import type { SkipReason, Text, Workout } from "./types";

/**
 * `move` swaps two days. `postpone` takes a skipped session to a later day of the same week: that day's own
 * workout gives way, and the skipped day becomes rest (if it can still change).
 */
export type EditOp =
  | { kind: "easy" }
  | { kind: "short" }
  | { kind: "rest" }
  | { kind: "add"; km: number }
  | { kind: "move"; to: string }
  | { kind: "postpone"; to: string };

const t = (en: string, he: string): Text => ({ en, he });
const BY_YOU = t("Changed by you", "שונה על ידך");

export function parseOp(s: string | undefined | null): EditOp | null {
  if (!s) return null;
  if (s === "easy" || s === "short" || s === "rest") return { kind: s };
  const add = /^add-(\d{1,2})$/.exec(s);
  if (add) {
    const km = Number(add[1]);
    return km >= 4 && km <= 12 ? { kind: "add", km } : null;
  }
  const mv = /^(move|postpone)-(\d{4}-\d{2}-\d{2})$/.exec(s);
  return mv ? { kind: mv[1] as "move" | "postpone", to: mv[2] } : null;
}
export const opKey = (op: EditOp) => (op.kind === "add" ? `add-${op.km}` : op.kind === "move" || op.kind === "postpone" ? `${op.kind}-${op.to}` : op.kind);

export interface EditResult extends EditCheck {
  /** New workouts to store as overrides, with the reason to store. */
  writes: { w: Workout; reason: string }[];
  after: Workout[];
}

/** Which ops make sense for a planned workout (UI menu). */
export function availableOps(w: Workout): EditOp["kind"][] {
  if (w.type === "race") return [];
  if (w.type === "rest") return ["add", "move"];
  const ops: EditOp["kind"][] = [];
  if (w.type !== "easy") ops.push("easy");
  if (w.km >= 6) ops.push("short");
  // "add" on a run day = an easy run of a chosen distance instead (e.g. 10 km easy after a skipped day).
  ops.push("rest", "add", "move");
  return ops;
}

export function applyEdit(week: Workout[], date: string, op: EditOp, today: string): EditResult {
  const i = week.findIndex((w) => w.date === date);
  const bad = (en: string, he: string): EditResult => ({ block: t(en, he), warnings: [], writes: [], after: week });
  if (i < 0) return bad("Day not in this week.", "היום לא בשבוע הזה.");
  const w = week[i];
  if (op.kind === "postpone") return postpone(week, w, op.to, today);
  if (!availableOps(w).includes(op.kind)) return bad("That change isn't possible for this day.", "השינוי הזה לא אפשרי ליום הזה.");
  const after = [...week];
  const writes: EditResult["writes"] = [];
  const put = (nw: Workout, reason: string) => {
    after[after.findIndex((x) => x.date === nw.date)] = nw;
    writes.push({ w: nw, reason });
  };
  let changed = [date];
  switch (op.kind) {
    case "easy": {
      put(easyVersion(w, Math.min(1, 10 / w.km), BY_YOU), "edit:easy");
      break;
    }
    case "short": {
      put({ ...scaleWorkout(w, 0.75), notes: BY_YOU }, "edit:short");
      break;
    }
    case "rest": {
      put(rest(date, BY_YOU), "edit:rest");
      break;
    }
    case "add": {
      if (w.type === "easy" && w.km === op.km) return bad("It's already that run.", "זו כבר הריצה הזו.");
      const e = easyVersion({ ...w, km: op.km }, 1, BY_YOU);
      put(e, w.type === "rest" ? "edit:add" : "edit:easy-km");
      break;
    }
    case "move": {
      if (op.to === date || weekStart(op.to) !== weekStart(date)) return bad("Moves stay inside the same week (Mon-Sun).", "הזזה רק בתוך אותו שבוע (ב'-א').");
      const other = week.find((x) => x.date === op.to)!;
      if (other.type === "race") return bad("Race day can't be changed.", "אי אפשר לשנות את יום המרוץ.");
      const movedIn = w.type === "rest" ? rest(op.to) : { ...w, date: op.to, notes: t(`Moved from ${date} by you`, `הוזז מ-${date} על ידך`) };
      const movedOut = other.type === "rest" ? rest(date) : { ...other, date, notes: t(`Moved from ${op.to} by you`, `הוזז מ-${op.to} על ידך`) };
      put(movedIn, `swap:${date}`);
      put(movedOut, `swap:${op.to}`);
      changed = [date, op.to];
      break;
    }
  }
  return { ...checkEdit(week, after, changed, today), writes, after };
}

/** A skipped session to a later day: the session replaces that day's workout; the skipped day turns to rest. */
function postpone(week: Workout[], w: Workout, to: string, today: string): EditResult {
  const from = w.date;
  const bad = (en: string, he: string): EditResult => ({ block: t(en, he), warnings: [], writes: [], after: week });
  if (w.type === "rest" || w.type === "race") return bad("Nothing to move on this day.", "אין מה להעביר ביום הזה.");
  if (to <= from || weekStart(to) !== weekStart(from)) {
    return bad("A skipped session moves to a later day in the same week (Mon-Sun).", "אימון שדילגת עליו עובר ליום מאוחר יותר באותו שבוע (ב'-א').");
  }
  if (week.find((x) => x.date === to)?.type === "race") return bad("Race day can't be changed.", "אי אפשר לשנות את יום המרוץ.");
  const keep = (n: Text | undefined, lang: keyof Text) => (n ? ` ${n[lang]}` : "");
  const moved: Workout = {
    ...w,
    date: to,
    // "Moved from <date>" first: the rebalance rules read it to see that a session was already moved once.
    notes: t(`Moved from ${from} by you.${keep(w.notes, "en")}`, `הוזז מ-${from} על ידך.${keep(w.notes, "he")}`),
  };
  const emptied = rest(from, t(`Moved to ${to}`, `הועבר ל-${to}`));
  const after = week.map((x) => (x.date === to ? moved : x.date === from ? emptied : x));
  // A past day keeps what it was (it can't change); the checks still see it empty, since the session left it.
  const writes: EditResult["writes"] = from >= today ? [{ w: emptied, reason: `postpone:${to}` }] : [];
  writes.push({ w: moved, reason: `postpone:${from}` });
  const changed = from >= today ? [from, to] : [to];
  return { ...checkEdit(week, after, changed, today, { from, to }), writes, after };
}

/** Skip reasons after which a session is never made up: the illness and niggle rules decide the rest of the week. */
const NO_MAKE_UP: readonly SkipReason[] = ["ill", "fever", "niggle"];

/**
 * Later days this week a skipped session can be moved to (offered right after the skip), each with whether its
 * preview carries a warning. None after ill / fever / niggle, for a day that was run, or once the session was moved.
 */
export function postponeTargets(week: Workout[], from: string, reason: SkipReason | undefined, today: string, ran = false): { date: string; warn: boolean }[] {
  const w = week.find((x) => x.date === from);
  if (!w || ran || !reason || NO_MAKE_UP.includes(reason) || w.type === "rest" || w.type === "race") return [];
  if (week.some((x) => x.notes?.en.startsWith(`Moved from ${from}`))) return [];
  return week
    .filter((x) => x.date > from && x.date >= today && x.type !== "race")
    .map((x) => ({ date: x.date, r: applyEdit(week, from, { kind: "postpone", to: x.date }, today) }))
    .filter((x) => !x.r.block)
    .map((x) => ({ date: x.date, warn: x.r.warnings.length > 0 }));
}

/** Days a workout can move to: same week, today or later, not the day itself, not race day. */
export function moveTargets(week: Workout[], date: string, today: string): string[] {
  return week.filter((x) => x.date !== date && x.date >= today && x.type !== "race").map((x) => x.date);
}

