import Link from "next/link";
import { notFound } from "next/navigation";
import { ClearStatus, DayActions } from "@/components/DayActions";
import { EditDay, RevertDay } from "@/components/EditDay";
import { EditStrength } from "@/components/EditStrength";
import { parseStrengthOp, strengthMoveTargets } from "@/lib/strength-edit";
import { parseOp, postponeTargets } from "@/lib/edit";
import { mobilityMoveTargets } from "@/lib/mobility-move";
import { MobilityMoveOffer, MoveOffer } from "@/components/MoveOffer";
import { AnalysisCard } from "@/components/AnalysisCard";
import { analyzeRun, lapTargets, mainRun, RPE_SINCE } from "@/lib/analysis";
import { ExtraCard } from "@/components/ExtraCard";
import { Setup } from "@/components/Setup";
import { SwipeNav } from "@/components/SwipeNav";
import { WorkoutCard } from "@/components/WorkoutCard";
import * as db from "@/lib/db";
import { dbConfigured, loadWeek } from "@/lib/data";
import { addDays, fmtDuration, fmtPace, todayLocal, weekday, weekStart } from "@/lib/dates";
import { isIsoDate } from "@/lib/dayview";
import { extrasFor, strengthCaution } from "@/lib/extras";
import { DOW, pick, tr } from "@/lib/i18n";
import { getLang } from "@/lib/lang";
import { isTaper } from "@/lib/plan";

export const dynamic = "force-dynamic";

const fmtDate = (d: string) => d.split("-").reverse().join("/");

export default async function DayPage({ params, searchParams }: { params: Promise<{ date: string }>; searchParams: Promise<{ edit?: string; sedit?: string }> }) {
  const { date } = await params;
  const sp = await searchParams;
  const op = parseOp(sp.edit);
  const sop = parseStrengthOp(sp.sedit);
  if (!isIsoDate(date)) notFound();
  const lang = await getLang();
  const t = tr(lang);
  const he = lang === "he";
  if (!dbConfigured()) return <Setup />;
  const today = todayLocal();
  const [{ days, overrides, strength, mobility, plan: week }, wellness, extraStatus, skips, history, edited, trxLogs] = await Promise.all([
    loadWeek(date, today),
    db.wellnessBetween(date, date),
    db.extraStatusesBetween(weekStart(date), addDays(weekStart(date), 6)),
    db.recentSkips(addDays(date, -3), date),
    db.activitiesBetween(addDays(date, -60), addDays(date, -1)),
    db.editedDatesBetween(date, date),
    db.trxLogsBetween(addDays(date, -3), date).catch(() => []),
  ]);
  const day = days.find((d) => d.date === date)!;
  const plan = day.plan;
  const extras = extrasFor(date, overrides, strength, mobility);
  // A TRX workout stopped for pain counts like a skipped run with a niggle.
  const pain = trxLogs.filter((l) => l.stopped?.reason === "pain").map((l) => ({ date: l.date, reason: "niggle" }));
  const caution = date >= today ? strengthCaution([...skips, ...pain], date) : null;
  const trxLog = trxLogs.find((l) => l.date === date) ?? null;
  const w = wellness[0];
  const prev = `/day/${addDays(date, -1)}`;
  const next = `/day/${addDays(date, 1)}`;
  const run = mainRun(day.activities);
  const rpeDay = date >= RPE_SINCE;
  const analysis = run ? analyzeRun(plan, run, rpeDay ? day.status?.feel ?? null : undefined, history.flatMap((x) => x.laps ?? [])) : null;
  const canEdit = date >= today && plan.type !== "race" && day.activities.length === 0;
  const overridden = edited.has(date);
  const canAnswer = plan.type !== "rest" && !day.status && date <= today;
  // Right after a skip: offer to move the session (run, strength, mobility) to the next day or another day.
  const runMoves = day.status?.status === "skipped" && !op ? postponeTargets(week, date, day.status.reason, today, day.activities.length > 0) : [];
  const strengthMoves = strengthMoveTargets(date, today, { week, sov: strength, status: extraStatus });
  const mobilityMoves = mobilityMoveTargets(date, today, { week, mov: mobility, status: extraStatus });

  return (
    <SwipeNav prev={prev} next={next} rtl={he}>
      <Link href={`/week?w=${date}`} className="back">{he ? "› " : "‹ "}{t("plan")}</Link>
      <div className="spread">
        <Link className="btn" href={prev} aria-label={he ? "היום הקודם" : "Previous day"}>‹</Link>
        <h1 style={{ margin: 0, textAlign: "center" }}>
          {DOW[lang][weekday(date)]} <span className="ltr">{fmtDate(date)}</span>
          {date === today && <span className="tag" style={{ marginInlineStart: 8 }}>{t("state_today")}</span>}
        </h1>
        <Link className="btn" href={next} aria-label={he ? "היום הבא" : "Next day"}>›</Link>
      </div>
      <p className="muted" style={{ textAlign: "center" }}>
        <span className={`tag ${day.state}`}>{t(`state_${day.state}`)}</span>
        {plan.type !== "rest" && <> · {t("planned")} {plan.km} {t("km")}{day.actualKm > 0 && <> · {t("actual")} <span className="ltr">{day.actualKm}</span> {t("km")}</>}</>}
      </p>

      <WorkoutCard w={plan} lang={lang} />
      {overridden && date >= today && !op && <RevertDay date={date} lang={lang} />}
      {(canEdit || op?.kind === "postpone") && !sop && <EditDay week={week} date={date} today={today} lang={lang} op={op} />}

      {analysis && <AnalysisCard a={analysis} lang={lang} date={date} rpeMissing={rpeDay && !day.status?.feel && day.status?.status !== "skipped" && !canAnswer} />}

      {day.activities.map((a) => {
        const km = a.distanceM / 1000;
        const laps = a.laps ?? [];
        const targets = lapTargets(plan, laps);
        const hrOk = analysis?.hr.quality === "ok";
        return (
          <div className="card" key={a.id}>
            <div className="spread">
              <b>{a.name}</b>
              <span className="tag">{a.source === "garmin" ? "Garmin" : "Strava"}</span>
            </div>
            <div className="stats ltr">
              <div><b>{km.toFixed(2)}</b><span>km</span></div>
              <div><b>{fmtDuration(a.movingS)}</b><span>{he ? "זמן" : "time"}</span></div>
              <div><b>{fmtPace(a.movingS / (km || 1))}</b><span>/km</span></div>
              {a.avgHr ? <div><b>{Math.round(a.avgHr)}</b><span>{he ? "דופק ממוצע" : "avg HR"}</span></div> : null}
              {a.maxHr ? <div><b>{Math.round(a.maxHr)}</b><span>{he ? "דופק מקס'" : "max HR"}</span></div> : null}
              {a.elevGain ? <div><b>{Math.round(a.elevGain)}</b><span>{he ? "מ' טיפוס" : "m climb"}</span></div> : null}
              {a.trainingLoad ? <div><b>{Math.round(a.trainingLoad)}</b><span>{he ? "עומס Garmin" : "Garmin load"}</span></div> : null}
              {a.aerobicTE ? <div><b>{a.aerobicTE.toFixed(1)}{a.anaerobicTE ? ` / ${a.anaerobicTE.toFixed(1)}` : ""}</b><span>{he ? "השפעה אירובית/אנאירובית" : "aerobic/anaerobic TE"}</span></div> : null}
            </div>
            {plan.hrCap && a.avgHr && hrOk ? (
              <p className="muted" style={{ margin: "6px 0 0" }}>
                {he ? `דופק ממוצע ${Math.round(a.avgHr)} מול תקרה ${plan.hrCap} (בדיקת שפיות בלבד)` : `Average HR ${Math.round(a.avgHr)} vs cap ${plan.hrCap} (sanity check only)`}
              </p>
            ) : null}
            {laps.length > 1 && (
              <details style={{ marginTop: 8 }}>
                <summary className="muted">{laps.length} {he ? "הקפות" : "laps"}</summary>
                <table className="laps ltr">
                  <thead><tr><th>#</th><th>km</th><th>{he ? "זמן" : "time"}</th><th>/km</th><th>HR</th></tr></thead>
                  <tbody>
                    {laps.map((l, i) => {
                      const tg = targets[i];
                      const p = l.distanceM > 0 ? l.durationS / (l.distanceM / 1000) : 0;
                      const v = !tg || l.distanceM < 300 ? null : p < tg[0] - 5 ? "fast" : p > tg[1] + 5 ? "slow" : "ok";
                      return (
                        <tr key={i}>
                          <td className="muted">{i + 1}</td>
                          <td>{(l.distanceM / 1000).toFixed(2)}</td>
                          <td>{fmtDuration(l.durationS)}</td>
                          <td className={v ? `lap-${v}` : undefined}>{l.distanceM > 0 ? fmtPace(l.durationS / (l.distanceM / 1000)) : "—"}{v === "fast" ? " ↑" : v === "slow" ? " ↓" : ""}</td>
                          <td className={hrOk ? undefined : "muted"}>{l.avgHr ? Math.round(l.avgHr) : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="muted" style={{ margin: "4px 0 0" }}>{he ? "צבע לפי היעד של כל קטע · ↑ מהיר · ↓ איטי" : "Coloured by each part's target · ↑ fast · ↓ slow"}{hrOk ? "" : he ? " · דופק באפור: לא אמין" : " · HR in grey: unreliable"}</p>
              </details>
            )}
          </div>
        );
      })}

      {day.status && (
        <div className="card">
          <b>{day.status.status === "done" ? `✓ ${t("done")}` : `✗ ${t("skipped")} · ${t(`reason_${day.status.reason ?? "time"}` as "reason_time")}`}</b>
          {day.status.feel ? <span className="muted"> · {rpeDay ? t("feel") : he ? "תחושה" : "Feel"}: {day.status.feel}/10</span> : null}
          {day.status.note && <p style={{ margin: "6px 0 0" }}>{day.status.note}</p>}
          <MoveOffer from={date} targets={runMoves} today={today} lang={lang} href={(to) => `/day/${date}?edit=postpone-${to}#edit-preview`} />
          {date <= today && <ClearStatus date={date} lang={lang} skipped={day.status.status === "skipped"} />}
        </div>
      )}
      {canAnswer && <DayActions date={date} lang={lang} ask={date < today && day.activities.length === 0} ran={day.activities.length > 0} />}

      <div id="extras" />
      {extras.map((x) => (
        <ExtraCard key={x.kind} x={x} lang={lang} status={extraStatus[`${date}:${x.kind}`]} caution={caution} log={x.kind === "strength" ? trxLog : null} move={x.kind === "strength"
          ? <MoveOffer from={date} targets={strengthMoves} today={today} lang={lang} href={(to) => `/day/${to}?sedit=bring-${date}#strength-preview`} />
          : <MobilityMoveOffer from={date} {...mobilityMoves} today={today} lang={lang} />} />
      ))}
      {date >= today && !op && extraStatus[`${date}:strength`] !== "done" && extraStatus[`${date}:strength`] !== "partial" && (
        <EditStrength date={date} today={today} lang={lang} op={sop} state={{ week, sov: strength, status: extraStatus }} />
      )}

      {w && (w.sleepScore || w.hrvAvg || w.restingHr || w.bodyBatteryHigh || w.acuteLoad) ? (
        <div className="card">
          <b>{t("recovery")}</b>
          <div className="stats ltr" style={{ marginTop: 6 }}>
            {w.sleepScore ? <div><b>{w.sleepScore}</b><span>{he ? "שינה" : "sleep"}</span></div> : null}
            {w.hrvAvg ? <div><b>{Math.round(w.hrvAvg)}</b><span>HRV{w.hrvStatus ? ` · ${w.hrvStatus.toLowerCase()}` : ""}</span></div> : null}
            {w.restingHr ? <div><b>{w.restingHr}</b><span>{he ? "דופק מנוחה" : "resting HR"}</span></div> : null}
            {w.bodyBatteryHigh ? <div><b>{w.bodyBatteryHigh}</b><span>Body Battery</span></div> : null}
          </div>
          {w.acuteLoad ? (
            <div className="stats ltr" style={{ marginTop: 6 }}>
              <div><b>{Math.round(w.acuteLoad)}</b><span>{he ? "עומס 7 ימים" : "7-day load"}</span></div>
              {w.chronicLoad ? <div><b>{Math.round(w.chronicLoad)}</b><span>{he ? "עומס כרוני" : "chronic load"}</span></div> : null}
              {w.loadRatio ? <div><b>{w.loadRatio.toFixed(2)}</b><span>{he ? "יחס" : "ratio"}</span></div> : null}
              {w.trainingStatus ? <div><b style={{ fontSize: ".95rem" }}>{w.trainingStatus.toLowerCase().replace(/_/g, " ")}</b><span>{he ? "מצב אימון" : "status"}</span></div> : null}
            </div>
          ) : null}
          {w.loadRatio && w.loadRatio < 0.8 && isTaper(date) ? (
            <p className="muted" style={{ margin: "6px 0 0" }}>{he ? "יחס נמוך בטייפר הוא צפוי ותקין. לא מנסים להחזיר אותו ל\"אופטימלי\"." : "A low ratio in the taper is expected. Don't chase Garmin's \"optimal\" band now."}</p>
          ) : null}
        </div>
      ) : null}
      <p className="swipe-hint">↔ {he ? "החלק להחלפת יום" : "Swipe to change day"}</p>
    </SwipeNav>
  );
}
