import { timingSafeEqual } from "node:crypto";
import { addDays } from "./dates";
import type { Activity, DayStatus, Wellness, Workout } from "./types";

/** Read-only export for the coach (Claude): summaries only, never GPS or raw provider payloads. */
export const EXPORT_MAX_DAYS = 120;

/** `Authorization: Bearer <COACH_READ_TOKEN>`; off when the variable is unset or shorter than 24 characters. */
export function exportAuthorized(header: string | null, token = process.env.COACH_READ_TOKEN): boolean {
  if (!token || token.length < 24 || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${token}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Range from the query (default: the last 21 days to a week ahead); null if invalid or longer than EXPORT_MAX_DAYS. */
export function exportRange(from: string | null, to: string | null, today: string): { from: string; to: string } | null {
  const f = from ?? addDays(today, -21);
  const t = to ?? addDays(today, 7);
  if (!DAY.test(f) || !DAY.test(t) || Number.isNaN(Date.parse(f)) || Number.isNaN(Date.parse(t)) || f > t) return null;
  if ((Date.parse(t) - Date.parse(f)) / 864e5 > EXPORT_MAX_DAYS) return null;
  return { from: f, to: t };
}

const r1 = (x: number | null | undefined) => (x == null ? null : Math.round(x * 10) / 10);
const pace = (m: number, s: number) => (m > 0 && s > 0 ? Math.round(s / (m / 1000)) : null);

export function buildExport(range: { from: string; to: string }, plan: Workout[], acts: Activity[], statuses: Record<string, DayStatus>, wellness: Wellness[]) {
  return {
    range,
    days: plan.map((w) => ({
      date: w.date, type: w.type, km: w.km, title: w.title.en, key: !!w.key,
      status: statuses[w.date] ?? null,
      steps: w.steps ?? null,
    })),
    activities: acts.map((a) => ({
      id: a.id, date: a.date, start: a.startLocal, sport: a.sport,
      km: r1(a.distanceM / 1000), movingS: a.movingS, paceSPerKm: pace(a.distanceM, a.movingS),
      avgHr: r1(a.avgHr), maxHr: r1(a.maxHr), elevGain: r1(a.elevGain), isRace: !!a.isRace,
      trainingLoad: r1(a.trainingLoad), aerobicTE: r1(a.aerobicTE), anaerobicTE: r1(a.anaerobicTE),
      laps: a.laps ?? null,
    })),
    wellness,
  };
}
