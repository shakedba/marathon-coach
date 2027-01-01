/**
 * Weeks written in the app: a suggestion from the outline, and the safety checks a week must pass
 * before it is approved. Pure: the caller loads the previous week and saves the result.
 */
import { addDays, diffDays, weekStart } from "./dates";
import { mainRun } from "./analysis";
import { buildDay, choiceError, DAY_KINDS, outlineFor, RACES, weekInCode, type DayChoice, type DayKind } from "./plan";
import { isHard, rest as restDay, weekKm, type DayMatch } from "./rebalance";
import type { Text, Workout } from "./types";

const t = (en: string, he: string): Text => ({ en, he });
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const r1 = (x: number) => Math.round(x * 10) / 10;
const KINDS = new Set(DAY_KINDS.map((k) => k.kind));

/** Read a day from form fields (kind, km, extra). Missing or bad numbers become NaN and fail choiceError. */
export function parseChoice(kind: unknown, km: unknown, x: unknown): DayChoice | null {
  if (typeof kind !== "string" || !KINDS.has(kind as DayKind)) return null;
  if (kind === "rest") return { kind: "rest", km: 0 };
  const n = (v: unknown) => (v === "" || v == null ? NaN : Number(v));
  const xv = n(x);
  return { kind: kind as DayKind, km: n(km), ...(Number.isFinite(xv) ? { x: xv } : {}) };
}

/**
 * A starting point from the outline: Mon easy, Tue quality, Wed rest, Thu easy + strides, Fri recovery 6,
 * Sat long, Sun rest (the structure approved 30 Nov 2026). The athlete edits it before approving.
 */
export function suggestWeek(monday: string, prev: Workout[]): DayChoice[] {
  const o = outlineFor(monday);
  const prevKm = weekKm(prev);
  const total = o?.km ?? Math.round(prevKm * 1.05);
  const key = o?.key.en ?? "";
  const longM = /(?<!medium-)long (\d+)/i.exec(key);
  const prevLong = Math.max(0, ...prev.map((w) => w.km));
  const longKm = longM ? Number(longM[1]) : Math.min(prevLong + 2, 32);
  const mpFinish = /last (\d+) @ MP/i.exec(key);
  const long: DayChoice = mpFinish ? { kind: "longmp", km: longKm, x: Number(mpFinish[1]) } : { kind: "long", km: longKm };
  const mpRun = /\bMP (\d+)/.exec(key);
  const cruise = /(\d+)×1 km @ threshold/.exec(key);
  const quality: DayChoice = mpRun
    ? { kind: "mp", km: Number(mpRun[1]) + 4, x: Number(mpRun[1]) }
    : cruise
      ? { kind: "cruise", km: Math.ceil(3 + Number(cruise[1]) * 1.3 + 2), x: Number(cruise[1]) }
      : /tempo/i.test(key) ? { kind: "tempo", km: 12, x: 6 } : { kind: "intervals", km: 12, x: 6 };
  const ml = /medium-long (\d+)/i.exec(key);
  if (ml) {
    // 6 runs (from 28 Dec 2026): medium-long Thursday, strides Wednesday, rest Sunday.
    const mlKm = Number(ml[1]);
    const small = total - long.km - quality.km - mlKm;
    const recovery = small >= 18 ? 6 : 4;
    const rest = Math.max(10, small - recovery);
    return [
      { kind: "easy", km: Math.floor(rest / 2) },
      quality,
      { kind: "strides", km: Math.ceil(rest / 2), x: 6 },
      { kind: "easy", km: mlKm },
      { kind: "recovery", km: recovery },
      long,
      { kind: "rest", km: 0 },
    ];
  }
  const rest = Math.max(10, total - long.km - quality.km - 6);
  return [
    { kind: "easy", km: Math.max(5, Math.floor(rest / 2)) },
    quality,
    { kind: "rest", km: 0 },
    { kind: "strides", km: Math.max(5, Math.ceil(rest / 2)), x: 6 },
    { kind: "recovery", km: 6 },
    long,
    { kind: "rest", km: 0 },
  ];
}

/** The week drafted by default: from Friday the next one, until Thursday the current one. */
export function draftMonday(today: string): string {
  const ws = weekStart(today);
  return diffDays(today, ws) >= 4 ? addDays(ws, 7) : ws;
}

/**
 * The week as it is turning out: what was run, and the plan for what is still ahead. A day marked done without a
 * recorded run counts as planned; a long run already done on an earlier day isn't counted twice.
 */
export function projectWeek(days: DayMatch[], today: string): { week: Workout[]; longest: number; pendingKm: number } {
  const runKm = (d: DayMatch) => (mainRun(d.activities)?.distanceM ?? 0) / 1000;
  let pendingKm = 0;
  const week = days.map((d) => {
    const doneEarly = d.date > today && d.plan.type === "long" && days.some((x) => runKm(x) >= d.plan.km * 0.9 && runKm(x) >= x.plan.km * 1.3);
    const ahead = d.date >= today && d.actualKm === 0 && !d.status && !doneEarly;
    if (ahead) pendingKm += d.plan.km;
    const km = d.actualKm || (ahead || d.status?.status === "done" ? d.plan.km : 0);
    return km > 0 ? { ...d.plan, km } : restDay(d.date);
  });
  return { week, longest: Math.max(...week.map((w, i) => runKm(days[i]) || w.km)), pendingKm };
}

/** Take km off the days, proportionally, until the week is at `target`. Quality is only shortened when `all`. */
function shrink(week: DayChoice[], target: number, all: boolean): DayChoice[] {
  const out = [...week];
  const canCut = (c: DayChoice) => c.km > 4 && (all || ["easy", "recovery", "strides", "long", "longmp"].includes(c.kind));
  while (out.reduce((s, c) => s + c.km, 0) > target) {
    const i = out.reduce((best, c, j) => (canCut(c) && (best < 0 || c.km / week[j].km > out[best].km / week[best].km) ? j : best), -1);
    if (i < 0) {
      // Every run is down to 4 km: drop one.
      const j = out.findIndex((c) => c.km === 4);
      if (j < 0) break;
      out[j] = { kind: "rest", km: 0 };
      continue;
    }
    const km = out[i].km - 1;
    // Reps / km at pace shrink with the distance; when none fit any more, the day becomes easy.
    const from = week[i];
    let x = from.x == null ? undefined : from.kind === "strides" ? from.x : Math.round((from.x * km) / from.km);
    while (x != null && x > 0 && choiceError({ kind: from.kind, km, x })) x--;
    out[i] = x == null ? { kind: from.kind, km } : x > 0 ? { kind: from.kind, km, x } : { kind: from.kind === "longmp" ? "long" : "easy", km };
  }
  return out;
}

/**
 * Fit the outline's week to how the week before it went (1 Jan 2027, athlete: next week ready from Friday, by this
 * week's running). Only ever lowers the outline; the lowest limit wins. Judged on km, effort ratings and skip reasons.
 * 1. Short of the outline's km: the same share of next week's outline, or 10% over what was run if that is more.
 *    Under 60%: easy running only.
 * 2. Ill: at most 75%. Fever: at most 70%, rest for 2 days after it. Niggle: at most 85%. All three: easy only.
 * 3. Two or more signs of fatigue (easy run rated 6+, hard run rated 9+, skipped as tired): at most 90%.
 * 4. No long run near the outline's (under 90%): the next one is at most 3 km over the longest run.
 * A lowered week also keeps its long run to the outline's own share of the week (35% at least).
 */
export function adaptWeek(monday: string, suggestion: DayChoice[], prev: DayMatch[], today: string): { choices: DayChoice[]; reasons: Text[] } {
  const reasons: Text[] = [];
  const p = projectWeek(prev, today);
  const km = Math.round(weekKm(p.week));
  const before = outlineFor(prev[0].date);
  const planned = Math.round(before?.km ?? weekKm(prev.map((d) => d.plan)));
  const total = suggestion.reduce((s, c) => s + c.km, 0);
  const ratio = planned > 0 ? km / planned : 1;
  const skips = prev.filter((d) => d.status?.status === "skipped");
  const skipped = (r: string) => skips.filter((d) => d.status!.reason === r);
  const fever = skipped("fever");
  const ill = skipped("ill");
  const niggle = skipped("niggle");

  let share = 1;
  let easyOnly = false;
  let longMax = Infinity;
  if (ratio < 0.97) {
    share = Math.min(1, Math.max(ratio, (km * 1.1) / total));
    reasons.push(t(`The week comes to ${km} of ${planned} km, so the next one is shorter.`, `השבוע יוצאים ${km} מתוך ${planned} ק"מ, אז השבוע שאחריו קצר יותר.`));
    if (ratio < 0.6) {
      easyOnly = true;
      reasons.push(t("Much less running than planned: easy only.", "הרבה פחות ריצה מהמתוכנן: רק קל."));
    }
  }
  if (fever.length || ill.length) {
    share = Math.min(share, fever.length ? 0.7 : 0.75);
    easyOnly = true;
    reasons.push(t("You were ill, so it's shorter and easy only.", "היית חולה, אז השבוע קצר יותר ורק קל."));
  }
  if (niggle.length) {
    share = Math.min(share, 0.85);
    easyOnly = true;
    reasons.push(t("You had pain, so it's easy only. If it's still there, don't run.", "היה לך כאב, אז רק קל. אם הוא עדיין שם, לא לרוץ."));
  }
  const tired = prev.filter((d) => d.status?.reason === "tired" || (d.actualKm > 0 && (d.status?.feel ?? 0) >= (isHard(d.plan) ? 9 : 6))).length;
  if (tired >= 2) {
    share = Math.min(share, 0.9);
    reasons.push(t(`${tired} signs of fatigue this week (effort or skips), so fewer km.`, `${tired} סימני עייפות (מאמץ או דילוגים), אז פחות ק"מ.`));
  }
  const isLong = (c: DayChoice) => c.kind === "long" || c.kind === "longmp";
  const due = before ? suggestWeek(before.weekStart, []).find(isLong)!.km : prev.find((d) => d.plan.type === "long")?.plan.km ?? 0;
  if (p.longest < due * 0.9) {
    longMax = Math.max(8, Math.min(due, Math.floor(p.longest) + 3));
    reasons.push(t(`The longest run was ${Math.round(p.longest)} km of ${due}, so the next long run is ${longMax} km at most.`, `הריצה הארוכה ביותר: ${Math.round(p.longest)} מתוך ${due} ק"מ, אז הארוכה הבאה עד ${longMax} ק"מ.`));
  }
  if (share < 1) longMax = Math.min(longMax, Math.max(8, Math.floor(share * Math.max(total * 0.35, suggestion.find(isLong)!.km))));

  const feverRest = new Set(fever.flatMap((d) => [addDays(d.date, 1), addDays(d.date, 2)]));
  const limited = suggestion.map((c, i): DayChoice => {
    if (feverRest.has(addDays(monday, i))) return { kind: "rest", km: 0 };
    if (easyOnly) return isLong(c) ? { kind: "long", km: Math.min(c.km, longMax) } : c.kind === "rest" || c.kind === "recovery" ? c : { kind: "easy", km: c.km };
    if (!isLong(c) || c.km <= longMax) return c;
    return shrink([c], longMax, true)[0];
  });
  const choices = share < 1 ? shrink(limited, Math.floor(total * share), easyOnly || share < 0.8) : limited;
  return { choices, reasons };
}

export interface WeekCheck {
  block: Text | null;
  warnings: Text[];
  week: Workout[];
  km: number;
  target: number | null;
}

/**
 * Safety checks for a week written in the app. Days before today keep what they were (their choice is ignored).
 * `prev`: the week before as it was run (projectWeek). `adapted`: a week cut on purpose isn't warned for being short.
 * Blocks: weeks in code, race weeks, finished weeks, invalid days.
 * Warnings: off the outline by >10%, volume +10% on last week, long run +3 km on last week's longest,
 * long run over 35% of the week, hard days back to back, more than 3 hard days, no rest day.
 */
export function checkWeek(monday: string, choices: (DayChoice | null)[], prev: Workout[], current: Workout[], today: string, adapted = false): WeekCheck {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const target = outlineFor(monday)?.km ?? null;
  const bad = (en: string, he: string): WeekCheck => ({ block: t(en, he), warnings: [], week: current, km: weekKm(current), target });
  if (choices.length !== 7) return bad("A week has 7 days.", "בשבוע יש 7 ימים.");
  if (weekInCode(monday)) return bad("This week is already in the approved plan: change its days one by one.", "השבוע הזה כבר בתוכנית המאושרת: משנים בו יום-יום.");
  if (RACES.some((r) => days.includes(r.date))) return bad("Race week stays as planned.", "שבוע המרוץ נשאר כמתוכנן.");
  if (days[6] < today) return bad("This week is over.", "השבוע הזה כבר עבר.");
  for (let i = 0; i < 7; i++) {
    if (days[i] < today) continue;
    const c = choices[i];
    const err = c ? choiceError(c) : t("Pick a workout.", "צריך לבחור אימון.");
    if (err) return bad(`${dm(days[i])}: ${err.en}`, `${dm(days[i])}: ${err.he}`);
  }
  const week = days.map((d, i) => (d < today ? current[i] : buildDay(d, choices[i]!)));

  const warnings: Text[] = [];
  const km = weekKm(week);
  const prevKm = weekKm(prev);
  if (target && Math.abs(km - target) > target * 0.1 && !(adapted && km < target)) {
    warnings.push(t(`${km} km vs ${target} km in the outline (more than 10% off).`, `${km} ק"מ מול ${target} ק"מ בתוכנית הכללית (פער של יותר מ-10%).`));
  }
  if (prevKm > 0 && km > prevKm * 1.1) {
    warnings.push(t(`Up ${r1(km - prevKm)} km on last week (+${Math.round((km / prevKm - 1) * 100)}%, more than 10%).`, `עלייה של ${r1(km - prevKm)} ק"מ על השבוע שעבר (+${Math.round((km / prevKm - 1) * 100)}%, יותר מ-10%).`));
  }
  const longest = Math.max(...week.map((w) => w.km));
  const prevLongest = Math.max(0, ...prev.map((w) => w.km));
  if (prevLongest > 0 && longest > prevLongest + 3) {
    warnings.push(t(`Longest run ${longest} km, ${r1(longest - prevLongest)} km more than last week's ${prevLongest}.`, `הריצה הארוכה ${longest} ק"מ, ${r1(longest - prevLongest)} ק"מ יותר מ-${prevLongest} בשבוע שעבר.`));
  }
  if (km >= 30 && longest > km * 0.35) {
    warnings.push(t(`The long run is ${Math.round((longest / km) * 100)}% of the week (over 35%).`, `הריצה הארוכה היא ${Math.round((longest / km) * 100)}% מהשבוע (מעל 35%).`));
  }
  for (let i = 1; i < 7; i++) {
    if (isHard(week[i - 1]) && isHard(week[i])) {
      warnings.push(t(`Two hard days in a row (${dm(days[i - 1])}, ${dm(days[i])}).`, `שני ימים קשים ברצף (${dm(days[i - 1])}, ${dm(days[i])}).`));
    }
  }
  const prevSun = prev[6];
  if (prevSun && isHard(prevSun) && isHard(week[0])) {
    warnings.push(t(`Two hard days in a row (${dm(prevSun.date)}, ${dm(days[0])}).`, `שני ימים קשים ברצף (${dm(prevSun.date)}, ${dm(days[0])}).`));
  }
  const hard = week.filter(isHard).length;
  if (hard > 3) warnings.push(t(`${hard} hard days (quality + long): 3 is the most in a week.`, `${hard} ימים קשים (איכות + ארוכה): 3 זה המקסימום בשבוע.`));
  if (!week.some((w) => w.type === "rest")) warnings.push(t("No rest day this week.", "אין יום מנוחה השבוע."));
  const nextRace = RACES.find((r) => r.date >= monday);
  if (nextRace && diffDays(nextRace.date, monday) <= 21 && km > prevKm) {
    warnings.push(t("Taper: the week should not go up.", "טייפר: השבוע לא אמור לעלות."));
  }
  return { block: null, warnings, week, km, target };
}

/** Whether a week can be written in the app: not in the approved code plan, no race in it, not over. */
export function weekWritable(monday: string, today: string): boolean {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  return !weekInCode(monday) && !RACES.some((r) => days.includes(r.date)) && days[6] >= today;
}
