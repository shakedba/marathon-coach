import Link from "next/link";
import { saveWeek } from "@/app/actions";
import { Fragment } from "react";
import { ActionForm, SubmitButton } from "@/components/ActionForm";
import { Setup } from "@/components/Setup";
import { StaleGuard } from "@/components/StaleGuard";
import * as db from "@/lib/db";
import { dbConfigured, loadWeekDraft } from "@/lib/data";
import { addDays, fmtPace, todayLocal, weekday, weekStart } from "@/lib/dates";
import { asTrx, strengthOn, type StrengthOverrides } from "@/lib/extras";
import { DOW, pick, tr } from "@/lib/i18n";
import { getLang } from "@/lib/lang";
import { DAY_KINDS, outlineFor, type DayChoice } from "@/lib/plan";
import { weekKm } from "@/lib/rebalance";
import { checkWeek, draftMonday, parseChoice, weekWritable } from "@/lib/week-plan";

export const dynamic = "force-dynamic";

type SP = Record<string, string | undefined>;

/**
 * Write (or rewrite) a week that isn't in the approved code plan. An unwritten week opens on its draft, ready to approve;
 * changed days go through the same preview and checks first. `draft=1`: the draft instead of the approved week.
 */
export default async function PlanWeekPage({ searchParams }: { searchParams: Promise<SP> }) {
  const lang = await getLang();
  const he = lang === "he";
  const t = tr(lang);
  if (!dbConfigured()) return <Setup />;
  const sp = await searchParams;
  const today = todayLocal();
  // No week given (from the More menu): the first week, from the one drafted now, that can be written.
  const firstOpen = Array.from({ length: 16 }, (_, i) => addDays(draftMonday(today), 7 * i)).find((m) => weekWritable(m, today));
  const ws = weekStart(sp.w && /^\d{4}-\d{2}-\d{2}$/.test(sp.w) ? sp.w : firstOpen ?? today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const dm = (d: string) => <>{DOW[lang][weekday(d)]} <span className="ltr">{d.slice(8)}/{d.slice(5, 7)}</span></>;
  const back = `/week?w=${ws}`;

  if (!weekWritable(ws, today)) {
    return (
      <>
        <h1>{he ? "כתיבת שבוע" : "Write a week"}</h1>
        <div className="card">
          <p>{he ? "את השבוע הזה אי אפשר לכתוב כאן: הוא כבר בתוכנית המאושרת, הוא שבוע מרוץ, או שהוא עבר. שינויים ביום בודד עושים מדף היום." : "This week can't be written here: it's already in the approved plan, it's a race week, or it's over. Change single days from the day page."}</p>
          <Link className="btn" href={back}>{he ? "חזרה לשבוע" : "Back to the week"}</Link>
        </div>
      </>
    );
  }

  const [draft, edited] = await Promise.all([loadWeekDraft(ws, today), db.editedDatesBetween(ws < today ? today : ws, days[6])]);
  const { saved, current, prev } = draft;
  const preview = sp.preview === "1";
  const fromForm = days.map((d, i) => (d < today ? null : parseChoice(sp[`t${i}`], sp[`k${i}`], sp[`x${i}`])));
  const savedChoices = Array.isArray(saved?.choices) && saved.choices.length === 7 ? (saved.choices as (DayChoice | null)[]) : null;
  const showDraft = draft.outlined && !preview && (!savedChoices || sp.draft === "1");
  const choices: (DayChoice | null)[] = preview ? fromForm : showDraft ? draft.choices : draft.choices.map((c, i) => savedChoices?.[i] ?? c);
  const check = preview ? checkWeek(ws, choices, prev, current, today, false, draft.peak) : showDraft ? draft.check : null;
  const outline = outlineFor(ws);

  // TRX that gets lighter with the week, approved together with it. Not when only re-editing an approved week.
  const lighter = Object.entries(showDraft || (preview && !saved) ? draft.strength : {});
  const trxTitle = (d: string, sov: StrengthOverrides) => {
    const x = strengthOn(d, sov);
    return x ? pick(lang, asTrx(x).title) : he ? "בלי TRX" : "No TRX";
  };

  const field = (name: string, i: number) => `${name}${i}`;

  return (
    <>
      <div className="spread">
        <h1 style={{ margin: 0 }}>{saved ? (he ? "עריכת השבוע" : "Edit the week") : (he ? "כתיבת השבוע" : "Write the week")}</h1>
        <Link className="btn" href={back}>{he ? "ביטול" : "Cancel"}</Link>
      </div>
      <p className="muted ltr" style={{ marginBlock: 4 }}>{ws.split("-").reverse().join("/")}</p>
      {check && (
        <div className="card edit-preview" id="preview" tabIndex={-1}>
          <h2 style={{ marginTop: 0 }}>{showDraft ? (he ? "ההצעה לשבוע" : "The draft") : (he ? "הגרסה שלך" : "Your version")}</h2>
          {preview && <Link className="day-link" href={`/plan-week?w=${ws}&draft=1`}>{he ? "חזרה להצעה ›" : "Back to the draft ›"}</Link>}
          {showDraft && !check.block && (
            <>
              <ul className="changes">
                {draft.reasons.length
                  ? draft.reasons.map((r, i) => <li key={i}>{pick(lang, r)}</li>)
                  : <li>{he ? "לפי המרחק, המאמץ והדילוגים אין צורך בשינוי." : "By distance, effort and skips, no change is needed."}</li>}
              </ul>
              {draft.pendingKm > 0 && <p className="cue">{he ? `עוד לא רצת ${draft.pendingKm} ק"מ מהשבוע שלפניו. ההצעה מניחה שתרוץ אותם, ותתעדכן אם לא.` : `${draft.pendingKm} km of the week before are still to run. The draft assumes you'll run them and updates if you don't.`}</p>}
            </>
          )}
          {!check.block && (
            <>
              <ul className="changes">
                {check.week.map((w) => (
                  <li key={w.date}>
                    <span className="muted">{dm(w.date)}:</span> {w.type === "rest" ? <span className="muted">{t("rest")}</span> : <b>{pick(lang, w.title)}</b>}
                    {w.pace && <> <span className="muted">·</span> <span className="muted ltr">{fmtPace(w.pace[0])}-{fmtPace(w.pace[1])}{w.hrCap ? ` · HR≤${w.hrCap}` : ""}</span></>}
                    {w.date < today && <span className="muted"> ({he ? "עבר, נשאר כמו שהיה" : "past, kept"})</span>}
                  </li>
                ))}
                {lighter.map(([d, id]) => (
                  <li key={`trx-${d}`}>💪 <span className="muted">{dm(d)}:</span> <b><bdi dir={he ? "rtl" : "ltr"}>{trxTitle(d, { [d]: id })}</bdi></b> <span className="muted">{he ? "במקום" : "instead of"} <bdi dir={he ? "rtl" : "ltr"}>{trxTitle(d, draft.sov)}</bdi></span></li>
                ))}
              </ul>
              <p><b>{check.km} {t("km")}</b>{check.target ? <span className="muted"> · {he ? "בתוכנית הכללית" : "outline"} {check.target} {t("km")}</span> : null}{showDraft && saved ? <span className="muted"> · {he ? `במקום ${draft.currentKm} ק"מ שאישרת` : `instead of the ${draft.currentKm} km you approved`}</span> : null}</p>
            </>
          )}
          {check.block && <div className="banner bad" role="alert">⛔ {pick(lang, check.block)}</div>}
          {showDraft && check.warnings.length > 0 && <p className="muted">{he ? "ההצעה לא חורגת מהתוכנית הכללית שאישרת. כדאי לשים לב:" : "The draft stays within the outline you approved. Worth knowing:"}</p>}
          {check.warnings.map((x, i) => <div key={i} className="banner">⚠️ {pick(lang, x)}</div>)}
          {!check.block && check.warnings.length === 0 && <p className="good-text">✓ {he ? "בלי בעיות בטיחות" : "No safety issues"}</p>}
          {!check.block && (
            <ActionForm action={saveWeek} success={he ? "השבוע נשמר ונשלח לשעון" : "Week saved and sent to the watch"} error={t("fb_failed")} redirectTo={back}>
              <input type="hidden" name="w" value={ws} />
              {choices.map((c, i) => c && (
                <span key={i}>
                  <input type="hidden" name={field("t", i)} value={c.kind} />
                  <input type="hidden" name={field("k", i)} value={c.km} />
                  {c.x != null && <input type="hidden" name={field("x", i)} value={c.x} />}
                </span>
              ))}
              {lighter.map(([d, id]) => <input key={d} type="hidden" name={`s${days.indexOf(d)}`} value={id ?? "none"} />)}
              <p className="muted">{he ? "אחרי האישור השבוע נכנס לתוכנית ונשלח לשעון." : "Once approved the week joins the plan and goes to the watch."}</p>
              {edited.size > 0 && (
                <div className="banner">⚠️ {he ? "השינויים שעשית בימים האלה יתבטלו: " : "Your changes to these days will be dropped: "}{[...edited].sort().map((d, i) => <Fragment key={d}>{i > 0 && ", "}{dm(d)}</Fragment>)}</div>
              )}
              <StaleGuard key={JSON.stringify(choices)} form="week-form" note={he ? 'יש שינויים שלא נבדקו. ללחוץ על "לבדוק שוב" למטה לפני האישור.' : 'There are unchecked changes. Tap "Check again" below before approving.'}>
                <SubmitButton primary pendingLabel={t("fb_saving")}>{check.warnings.length && !showDraft ? (he ? "לאשר בכל זאת" : "Approve anyway") : (he ? "לאשר את השבוע" : "Approve the week")}</SubmitButton>
              </StaleGuard>
            </ActionForm>
          )}
        </div>
      )}

      {outline && (
        <p className="muted">
          {he ? "בתוכנית הכללית" : "Outline"}: {pick(lang, outline.phase)} · {outline.km} {t("km")} · {pick(lang, outline.key)}
        </p>
      )}
      <p className="muted">{he ? `השבוע שלפניו: ${weekKm(prev)} ק"מ, הארוכה ${Math.max(0, ...prev.map((w) => w.km))} ק"מ${draft.pendingKm ? " (כולל מה שעוד לא רצת)" : ""}.` : `The week before: ${weekKm(prev)} km, longest ${Math.max(0, ...prev.map((w) => w.km))} km${draft.pendingKm ? " (including what is still to run)" : ""}.`}</p>

      <details className="card" open={!showDraft}>
      <summary><b>{he ? "לשנות ימים" : "Change days"}</b></summary>
      <form id="week-form" action="/plan-week#preview" method="GET" aria-labelledby="week-form-title">
        <h2 id="week-form-title">{check ? (he ? "לשנות ולבדוק שוב" : "Change and check again") : (he ? "הימים" : "The days")}</h2>
        <input type="hidden" name="w" value={ws} />
        <input type="hidden" name="preview" value="1" />
        {days.map((d, i) => {
          const c = choices[i];
          if (d < today) {
            return (
              <div key={d} className="card">
                <b>{dm(d)}</b> · <span className="muted">{current[i].type === "rest" ? t("rest") : pick(lang, current[i].title)} ({he ? "עבר" : "past"})</span>
              </div>
            );
          }
          return (
            <fieldset key={d} className="card week-day">
              <legend>{dm(d)}</legend>
              <div className="week-day-fields">
                <div>
                  <label htmlFor={field("t", i)}>{he ? "אימון" : "Workout"}</label>
                  <select id={field("t", i)} name={field("t", i)} defaultValue={c?.kind ?? "rest"}>
                    {DAY_KINDS.map((k) => <option key={k.kind} value={k.kind}>{pick(lang, k.label)}</option>)}
                  </select>
                </div>
                <div>
                  <label htmlFor={field("k", i)}>{he ? 'ק"מ' : "km"}</label>
                  <input id={field("k", i)} name={field("k", i)} type="number" inputMode="numeric" min={3} max={38} step={1} defaultValue={c && c.kind !== "rest" ? c.km : ""} />
                </div>
                <div>
                  <label htmlFor={field("x", i)}>{he ? "חזרות / ק\"מ בקצב" : "Reps / km at pace"}</label>
                  <input id={field("x", i)} name={field("x", i)} type="number" inputMode="numeric" min={2} max={20} step={1} defaultValue={c?.x ?? ""} aria-describedby="x-help" />
                </div>
              </div>
            </fieldset>
          );
        })}
        <p id="x-help" className="muted">{he ? 'חזרות: לאינטרוולים, לדקות בקצב סף ולהאצות. ק"מ בקצב: לטמפו, לקצב מרתון ולארוכה עם סיום בקצב מרתון. בימים אחרים משאירים ריק. ביום מנוחה מרחק לא נחשב.' : "Reps: for intervals, threshold minutes and strides. km at pace: for tempo, marathon pace and long with MP finish. Leave empty otherwise. Distance is ignored on rest days."}</p>
        <button type="submit" className={check && !check.block ? undefined : "primary"}>{check ? (he ? "לבדוק שוב" : "Check again") : (he ? "תצוגה מקדימה ובדיקות" : "Preview and checks")}</button>
      </form>
      </details>
    </>
  );
}
