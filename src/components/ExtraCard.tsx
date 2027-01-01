import { markExtra } from "@/app/actions";
import { PLYO_MINUTES, type Caution, type Extra } from "@/lib/extras";
import Link from "next/link";
import { pick, tr } from "@/lib/i18n";
import { TRX, trxHref, trxLogSummary, type LoggedTrx } from "@/lib/trx";
import type { ExtraStatus, Lang } from "@/lib/types";
import { ActionForm, SubmitButton } from "./ActionForm";
import { ExerciseHowTo } from "./ExerciseHowTo";
import { TrxFigure } from "./trx/TrxFigure";

/**
 * A strength or mobility session on a day. Strength shows the TRX default (18 Dec 2026) with one main action,
 * the planned session as the alternative, and done / partly done / skip.
 * `move`: shown under a skipped session (the offer to move it to another day). `log`: the TRX workout saved that day.
 */
export function ExtraCard({ x, lang, status, caution, move, log }: {
  x: Extra; lang: Lang; status?: ExtraStatus; caution?: Caution | null; move?: React.ReactNode; log?: LoggedTrx | null;
}) {
  const t = tr(lang);
  const he = lang === "he";
  const strength = x.kind === "strength";
  const trx = x.trx;
  // A leg caution offers the upper body + core TRX instead (no more than 2 rounds).
  const pre = caution?.legs ? undefined : x.pre; // no hops with a niggle
  const upper = strength && caution?.legs && !status && trx && trx.session !== "upper" ? trxHref(x.date, { session: "upper", rounds: Math.min(2, trx.rounds) }) : null;
  return (
    <div className="card">
      <div className="spread">
        <b>{strength ? "💪 " : "🧘 "}{pick(lang, x.title)}</b>
        <span className={`tag ${status ?? ""}`}>
          {status ? t(status === "partial" ? "partly" : status === "done" ? "done" : "skipped") : `${x.minutes - (x.pre && !pre ? PLYO_MINUTES : 0)} ${t("min")}`}
        </span>
      </div>
      {caution && strength && (
        <div className="banner">
          {pick(lang, caution)}
          {upper && <> <Link href={upper}>{he ? "לאימון TRX עליון + ליבה ›" : "Upper body + core TRX ›"}</Link></>}
        </div>
      )}

      {trx ? (
        <>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {x.exercises.length} {he ? "תרגילים" : "exercises"} · {trx.work} {he ? "שנ' עבודה" : "s work"} / {trx.rest} {he ? "מנוחה" : "rest"}
          </p>
          {pre && (
            <p style={{ margin: "6px 0 0" }}>
              <b>{he ? "לפני ה-TRX: " : "Before the TRX: "}</b>
              {pre.map((e) => `${pick(lang, e.name)} ${pick(lang, e.dose)}`).join(" · ")} ({PLYO_MINUTES} {t("min")})
            </p>
          )}
          {!status && x.note && <p className="muted" style={{ margin: "4px 0 0" }}>{pick(lang, x.note)}</p>}
          {status && status !== "skipped" && log && <p style={{ margin: "6px 0 0" }}>{trxLogSummary(log, lang)}</p>}
          {!status && <Link className="btn primary trx-start" href={trx.href}>▶ {he ? "התחל אימון TRX" : "Start TRX workout"}</Link>}
          <details className="sub">
            <summary>{he ? `התרגילים (${x.exercises.length})` : `Exercises (${x.exercises.length})`}</summary>
            <ul className="trx-rows">
              {x.exercises.map((e) => (
                <li key={e.id}>
                  <span className="trx-thumb sm"><TrxFigure rig={TRX[e.id].rig} playing={false} label="" /></span>
                  <span className="tx">{pick(lang, e.name)}</span>
                  <span className="muted" style={{ whiteSpace: "nowrap" }}>{pick(lang, e.dose)}</span>
                </li>
              ))}
            </ul>
            <Link href={trx.href} className="link">{he ? "איור והסבר לכל תרגיל במסך ה-TRX ›" : "Drawing and how-to for each exercise in TRX ›"}</Link>
          </details>
          {!status && x.classic && (
            <details className="sub">
              <summary>{he ? "או במקום: " : "Or instead: "}{pick(lang, x.classic.title)} · {x.classic.minutes} {t("min")}</summary>
              <ExerciseList x={x.classic} lang={lang} />
            </details>
          )}
        </>
      ) : (
        <details open={!status && strength} style={{ marginTop: 6 }}>
          <summary className="muted">
            {x.exercises.length} {he ? "תרגילים" : "exercises"}
            {x.rounds > 1 ? ` · ${x.rounds} ${t("rounds")}` : ""}
          </summary>
          <ExerciseList x={x} lang={lang} />
        </details>
      )}

      <ActionForm action={markExtra} success={{ done: t("fb_done"), partial: t("fb_partial"), skipped: t("fb_saved"), clear: t("fb_cleared") }} error={t("fb_failed")}
        className={!status && strength ? "extra-actions" : "row"} style={{ marginTop: 10 }}>
        <input type="hidden" name="date" value={x.date} />
        <input type="hidden" name="kind" value={x.kind} />
        {status ? (
          <SubmitButton name="status" value="clear">{t("undo")}</SubmitButton>
        ) : (
          <>
            {/* With a TRX to start, that is the main action and these are secondary. */}
            <SubmitButton primary={!trx} name="status" value="done">{t("done")}</SubmitButton>
            {strength && <SubmitButton name="status" value="partial">{t("partly")}</SubmitButton>}
            <SubmitButton name="status" value="skipped">{t("skip")}</SubmitButton>
          </>
        )}
      </ActionForm>
      {status === "skipped" && move}
    </div>
  );
}

/** The planned (non-TRX) exercises with a drawing and how-to each. */
function ExerciseList({ x, lang }: { x: Extra; lang: Lang }) {
  return (
    <>
      <div className="exlist">
        {x.exercises.map((e, i) => (
          <details key={i} className="ex">
            <summary>
              <span>{pick(lang, e.name)}</span>
              <span className="muted" style={{ whiteSpace: "nowrap" }}>{pick(lang, e.dose)}</span>
            </summary>
            <ExerciseHowTo id={e.id} lang={lang} uid={`${x.date}-${x.kind}-${x.id}-${i}`} />
          </details>
        ))}
      </div>
      <p className="muted" style={{ fontSize: ".82rem", margin: "4px 0 0" }}>{lang === "he" ? "הקש על תרגיל לאיור והסבר" : "Tap an exercise for a drawing and how-to"}</p>
      {x.note && <p className="muted" style={{ marginBottom: 0 }}>{pick(lang, x.note)}</p>}
    </>
  );
}
