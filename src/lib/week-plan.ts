/**
 * Weeks written in the app: a suggestion from the outline, and the safety checks a week must pass
 * before it is approved. Pure: the caller loads the previous week and saves the result.
 */
import { addDays, diffDays } from "./dates";
import { buildDay, choiceError, DAY_KINDS, outlineFor, RACES, weekInCode, type DayChoice, type DayKind } from "./plan";
import { isHard, weekKm } from "./rebalance";
import type { Text, Workout } from "./types";

const t = (en: string, he: string): Text => ({ en, he });
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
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
    const rest = Math.max(12, total - long.km - quality.km - mlKm - 6);
    return [
      { kind: "easy", km: Math.max(6, Math.floor(rest / 2)) },
      quality,
      { kind: "strides", km: Math.max(6, Math.ceil(rest / 2)), x: 6 },
      { kind: "easy", km: mlKm },
      { kind: "recovery", km: 6 },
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

export interface WeekCheck {
  block: Text | null;
  warnings: Text[];
  week: Workout[];
  km: number;
  target: number | null;
}

/**
 * Safety checks for a week written in the app. Days before today keep what they were (their choice is ignored).
 * Blocks: weeks in code, race weeks, finished weeks, invalid days.
 * Warnings: off the outline by >10%, volume +10% on last week, long run +3 km on last week's longest,
 * long run over 35% of the week, hard days back to back, more than 3 hard days, no rest day.
 */
export function checkWeek(monday: string, choices: (DayChoice | null)[], prev: Workout[], current: Workout[], today: string): WeekCheck {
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
  if (target && Math.abs(km - target) > target * 0.1) {
    warnings.push(t(`${km} km vs ${target} km in the outline (more than 10% off).`, `${km} ק"מ מול ${target} ק"מ בתוכנית הכללית (פער של יותר מ-10%).`));
  }
  if (prevKm > 0 && km > prevKm * 1.1) {
    warnings.push(t(`Up ${km - prevKm} km on last week (+${Math.round((km / prevKm - 1) * 100)}%, more than 10%).`, `עלייה של ${km - prevKm} ק"מ על השבוע שעבר (+${Math.round((km / prevKm - 1) * 100)}%, יותר מ-10%).`));
  }
  const longest = Math.max(...week.map((w) => w.km));
  const prevLongest = Math.max(0, ...prev.map((w) => w.km));
  if (prevLongest > 0 && longest > prevLongest + 3) {
    warnings.push(t(`Longest run ${longest} km, ${longest - prevLongest} km more than last week's ${prevLongest}.`, `הריצה הארוכה ${longest} ק"מ, ${longest - prevLongest} ק"מ יותר מ-${prevLongest} בשבוע שעבר.`));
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
