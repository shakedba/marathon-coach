import { SyncStatus } from "@/components/SyncStatus";
import Link from "next/link";
import { DayActions } from "@/components/DayActions";
import { Proposals } from "@/components/Proposals";
import { Setup } from "@/components/Setup";
import * as db from "@/lib/db";
import { dbConfigured, loadNiggles, loadWeek, loadWeekDraft, proposalMoves } from "@/lib/data";
import { addDays, fmtPace, todayLocal, weekday, weekStart } from "@/lib/dates";
import { DOW, pick, tr } from "@/lib/i18n";
import { getLang } from "@/lib/lang";
import { weekKm } from "@/lib/rebalance";
import { extrasWeek } from "@/lib/extras";
import { SwipeNav } from "@/components/SwipeNav";
import { weekWritable } from "@/lib/week-plan";
import { StatusMark } from "@/components/StatusMark";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // an answer also updates the watch

export default async function WeekPage({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const lang = await getLang();
  const t = tr(lang);
  if (!dbConfigured()) return <Setup />;
  const today = todayLocal();
  const { w } = await searchParams;
  const ws = weekStart(w && /^\d{4}-\d{2}-\d{2}$/.test(w) ? w : today);
  const writable = weekWritable(ws, today);
  const [{ days, plan, overrides, strength, mobility }, proposals, extraStatus, lastSync, draft, niggles] = await Promise.all([
    loadWeek(ws, today), db.pendingProposals(), db.extraStatusesBetween(ws, addDays(ws, 6)),
    db.kvGet<{ at: string; errors: string[] }>("last_sync"),
    writable ? loadWeekDraft(ws, today) : Promise.resolve(null),
    loadNiggles(ws, addDays(ws, 6), today),
  ]);
  const written = !!draft?.saved;
  const offer = draft?.outlined && !written && !draft.check.block ? draft : null;
  // An unwritten week shows its draft, marked as one: nothing here is in the plan (or on the watch) before approval.
  // A day already run or changed by hand shows as it is.
  const drafted = (d: string) => (offer && d >= today && !overrides[d] && !days.find((x) => x.date === d)?.actualKm ? offer.check.week.find((x) => x.date === d) : undefined);
  const dayHref = (d: string) => (drafted(d) ? `/plan-week?w=${ws}` : `/day/${d}`);
  const draftTag = lang === "he" ? "הצעה" : "Draft";
  const extras = extrasWeek(ws, overrides, { ...strength, ...offer?.strength }, mobility, niggles.legless);
  const weekProposals = proposals.filter((p) => p.proposal.weekStart === ws);
  const moves = await proposalMoves(weekProposals, today);
  const actual = Math.round(days.reduce((s, d) => s + d.actualKm, 0) * 10) / 10;

  return (
    <>
      <SwipeNav prev={`/week?w=${addDays(ws, -7)}`} next={`/week?w=${addDays(ws, 7)}`} rtl={lang === "he"}>
      <div className="spread">
        <Link className="btn" href={`/week?w=${addDays(ws, -7)}`}>‹</Link>
        <h1 className="ltr" style={{ margin: 0 }}>{ws.split("-").reverse().join("/")}</h1>
        <Link className="btn" href={`/week?w=${addDays(ws, 7)}`}>›</Link>
      </div>
      <div className="spread" style={{ marginBlock: 8 }}>
        <p className="muted" style={{ margin: 0 }}>{t("planned")}: {offer ? `${weekKm(days.map((d) => drafted(d.date) ?? d.plan))} ${t("km")} (${draftTag})` : `${weekKm(plan)} ${t("km")}`} · {t("actual")}: {actual} {t("km")}</p>
        <SyncStatus lastAt={lastSync?.at ?? null} error={lastSync?.errors?.length ? lastSync.errors.join("; ") : undefined} lang={lang} />
      </div>
      {writable && (
        <div className={written ? "row" : "card"} style={{ marginBlock: 8 }}>
          {!written && <p style={{ marginTop: 0 }}>{lang === "he" ? `השבוע הזה עוד לא בתוכנית.${offer ? ` ההצעה מוכנה: ${offer.check.km} ק"מ.` : ""}` : `This week isn't in the plan yet.${offer ? ` The draft is ready: ${offer.check.km} km.` : ""}`}</p>}
          <Link className={written ? "btn" : "btn primary"} href={`/plan-week?w=${ws}`}>{written ? (lang === "he" ? "✏️ עריכת השבוע" : "✏️ Edit the week") : offer ? (lang === "he" ? "לראות ולאשר" : "Review and approve") : (lang === "he" ? "📝 כתיבת השבוע" : "📝 Write the week")}</Link>
        </div>
      )}
      <Proposals items={weekProposals} lang={lang} today={today} moves={moves} />
      <div className="card">
        <table>
          <thead><tr><th></th><th>{t("planned")}</th><th>{t("actual")}</th><th></th></tr></thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date} style={d.date === today ? { background: "var(--soft)" } : undefined}>
                <td><Link className="dayrow" href={dayHref(d.date)}>{DOW[lang][weekday(d.date)]}<div className="muted ltr">{d.date.slice(8)}/{d.date.slice(5, 7)}</div></Link></td>
                <td>
                  <Link className="dayrow" href={dayHref(d.date)}>{d.plan.type === "rest" ? <span className="muted">{pick(lang, (drafted(d.date) ?? d.plan).title)}</span> : <u style={{ textDecorationColor: "var(--line)" }}>{pick(lang, d.plan.title)}</u>}</Link>
                  {d.plan.pace && <div className="muted ltr">{fmtPace(d.plan.pace[0])}-{fmtPace(d.plan.pace[1])}{d.plan.hrCap ? ` · HR≤${d.plan.hrCap}` : ""}</div>}
                  {extras[d.date].length > 0 && (
                    <div className="muted">
                      {extras[d.date].map((x) => {
                        const st = extraStatus[`${d.date}:${x.kind}`];
                        return <span key={x.kind} style={{ marginInlineEnd: 8 }}>{x.kind === "strength" ? "💪" : "🧘"} <bdi dir={lang === "he" ? "rtl" : "ltr"}>{x.kind === "strength" ? pick(lang, x.title) : t("mobility")}</bdi><StatusMark status={st} lang={lang} /></span>;
                      })}
                    </div>
                  )}
                </td>
                <td><div className="ltr">
                  {d.actualKm > 0 ? `${d.actualKm} km` : ""}
                  {d.activities[0] && <div className="muted">{fmtPace(d.activities.reduce((s, a) => s + a.movingS, 0) / d.actualKm)}{d.activities[0].avgHr ? ` · ${Math.round(d.activities[0].avgHr)}` : ""}</div>}
                </div></td>
                <td><span className={`tag ${d.state}`}>{drafted(d.date) ? draftTag : t(`state_${d.state}`)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {days.filter((d) => d.state === "missed" && !d.status).map((d) => (
        <div key={d.date}>
          <h2>{DOW[lang][weekday(d.date)]} · {pick(lang, d.plan.title)}</h2>
          <DayActions date={d.date} lang={lang} ask />
        </div>
      ))}
      <p className="swipe-hint">↔ {t("fb_swipe")} · {lang === "he" ? "הקש על יום לפרטים" : "Tap a day for details"}</p>
      </SwipeNav>
    </>
  );
}
