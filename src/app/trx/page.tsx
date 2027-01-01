import { TrxApp } from "@/components/trx/TrxApp";
import { addDays, todayLocal, weekStart } from "@/lib/dates";
import { asTrx, hasNiggle, PLYO_MINUTES, strengthCaution, strengthOn } from "@/lib/extras";
import { pick } from "@/lib/i18n";
import { getLang } from "@/lib/lang";
import * as db from "@/lib/db";
import { canWrite } from "@/lib/strava/client";
import { hardSoon, loadNiggles } from "@/lib/data";
import { adviceFor, legLimit, LIMITS, sessionById, trxAlternative, type LoggedTrx, type Session } from "@/lib/trx";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `?d=YYYY-MM-DD` opens the TRX alternative for that day's planned strength session. */
export default async function TrxPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const lang = await getLang();
  const q = await searchParams;
  const today = todayLocal();
  const d = typeof q.d === "string" && DATE.test(q.d) ? q.d : today;
  const ws = weekStart(d);
  const sov = await db.strengthOverridesBetween(ws, addDays(ws, 6)).catch(() => ({}));
  const planned = strengthOn(d, sov);
  const niggles = await loadNiggles(ws, addDays(ws, 6), today).catch(() => null);
  // The week's planned strength days, as the day cards show them (TRX by default).
  const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).flatMap((date) => {
    const x = strengthOn(date, sov);
    if (!x) return [];
    const trx = asTrx(x, niggles?.legless.has(date));
    return [{ date, title: pick(lang, trx.title), minutes: trx.minutes }];
  });
  const alt = planned ? trxAlternative(planned) : null;
  const shown = planned ? asTrx(planned, niggles?.legless.has(d)) : null; // what the day card shows (TRX default)
  const s = typeof q.s === "string" && sessionById(q.s) ? q.s : alt?.session;
  const r = Number(q.r);
  // Account data is a bonus: the timer works even if the database is unreachable.
  const [custom, logs, garmin, strava, stravaScope, hard] = await Promise.all([
    db.kvGet<string[]>("trx_custom").catch(() => null),
    db.recentTrxLogs(10).catch(() => [] as LoggedTrx[]),
    db.kvGet<string>("garmin_tokens").catch(() => null),
    db.kvGet<string>("strava_tokens").catch(() => null),
    db.kvGet<string>("strava_scope").catch(() => null),
    hardSoon(d),
  ]);
  const links = { garmin: !!garmin, strava: !strava ? "none" as const : canWrite(stravaScope) ? "write" as const : "read" as const };
  const caution = d < today ? null : niggles ? strengthCaution(niggles.reported, d)
    : { en: "Couldn't check whether you reported a niggle. If something hurts: no legs.", he: "לא הצלחנו לבדוק אם דיווחת על כאב. אם כואב, בלי רגליים." };
  const noLegs = d >= today && !!niggles && hasNiggle(niggles.reported, d); // today's own pain too: the workout may be opened again
  const rounds = Number.isInteger(r) && r >= 1 && r <= LIMITS.rounds ? r : alt?.rounds ?? 2;
  // A niggle: upper body + core without legs, at most 2 rounds, whatever the link asked for.
  const initial = noLegs ? { session: "upper" as const, rounds: Math.min(2, rounds) } : s ? { session: s as Exclude<Session["id"], "custom">, rounds } : null;
  return (
    <TrxApp
      lang={lang}
      advice={adviceFor(d)}
      week={week}
      initial={initial}
      replaces={shown ? {
        date: d, title: pick(lang, shown.title), today: d === today,
        pre: shown.pre && !noLegs ? `${shown.pre.map((e) => `${pick(lang, e.name)} ${pick(lang, e.dose)}`).join(" · ")} (${PLYO_MINUTES} ${lang === "he" ? "דק'" : "min"})` : null,
      } : null}
      today={today}
      account={{ custom, logs }}
      links={links}
      caution={caution}
      noLegs={noLegs}
      date={d}
      legs={legLimit(d, hard)}
    />
  );
}
