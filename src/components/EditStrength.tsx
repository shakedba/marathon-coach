import Link from "next/link";
import { editStrength } from "@/app/actions";
import { weekday } from "@/lib/dates";
import { asTrx, nearRace, strengthOn, strengthSession } from "@/lib/extras";
import { DOW, pick, tr } from "@/lib/i18n";
import { addChoices, applyStrengthEdit, missedStrength, strengthOpKey, type StrengthOp, type StrengthState } from "@/lib/strength-edit";
import type { Lang } from "@/lib/types";
import { ActionForm, SubmitButton } from "./ActionForm";

/** Strength part of a day: add one, remove it, or bring a missed session from earlier in the week. Preview first. */
export function EditStrength({ date, today, lang, op, state, legless }: {
  date: string; today: string; lang: Lang; op: StrengthOp | null; state: StrengthState; legless: Set<string>;
}) {
  const he = lang === "he";
  const day = (d: string) => <>{DOW[lang][weekday(d)]} <span className="ltr">{d.slice(8)}/{d.slice(5, 7)}</span></>;
  const href = (o: StrengthOp) => `/day/${date}?sedit=${strengthOpKey(o)}`;
  const current = strengthOn(date, state.sov);

  if (op) {
    const r = applyStrengthEdit(date, op, today, state);
    return (
      <div className="card edit-preview" id="strength-preview">
        <b>{he ? "תצוגה מקדימה: אימון כוח" : "Preview: strength"}</b>
        {r.writes.length > 0 && (
          <ul className="changes">
            {r.writes.map((x) => {
              const before = strengthOn(x.date, state.sov);
              const after = x.id ? strengthSession(x.date, x.id) : null;
              return (
                <li key={x.date}>
                  <span className="muted">{day(x.date)}:</span>{" "}
                  <s className="muted">{before ? pick(lang, asTrx(before, legless.has(x.date)).title) : he ? "בלי כוח" : "No strength"}</s> →{" "}
                  <b>{after ? pick(lang, asTrx(after, legless.has(x.date)).title) : he ? "בלי כוח" : "No strength"}</b>
                </li>
              );
            })}
          </ul>
        )}
        {r.block && <div className="banner bad">⛔ {pick(lang, r.block)}</div>}
        {r.warnings.map((x, i) => <div key={i} className="banner">⚠️ {pick(lang, x)}</div>)}
        {!r.block && r.warnings.length === 0 && <p className="good-text">✓ {he ? "בלי בעיות בטיחות" : "No safety issues"}</p>}
        <div className="row" style={{ marginTop: 10 }}>
          {!r.block && (
            <ActionForm action={editStrength} success={he ? "נשמר ונשלח לשעון" : "Saved and sent to the watch"} error={tr(lang)("fb_failed")} redirectTo={`/day/${date}#extras`}>
              <input type="hidden" name="date" value={date} />
              <input type="hidden" name="op" value={strengthOpKey(op)} />
              <SubmitButton primary pendingLabel={tr(lang)("fb_saving")}>{r.warnings.length ? (he ? "לשנות בכל זאת" : "Change anyway") : (he ? "אשר שינוי" : "Confirm")}</SubmitButton>
            </ActionForm>
          )}
          <Link className="btn" href={`/day/${date}#extras`} replace scroll={false}>{he ? "ביטול" : "Cancel"}</Link>
        </div>
      </div>
    );
  }

  if (!current && nearRace(date)) return null;
  const missed = current ? [] : missedStrength(date, today, state);
  const choices = current ? [] : addChoices(date, state);
  return (
    <details className="card" name="day-edit">
      <summary><b>💪 {he ? "שינוי אימון כוח" : "Change strength"}</b></summary>
      {current && (
        <div className="row" style={{ marginTop: 10 }}>
          <Link className="btn" href={href({ kind: "remove" })} scroll={false}>{he ? "בלי כוח היום" : "No strength today"}</Link>
        </div>
      )}
      {missed.length > 0 && (
        <div className="row" style={{ marginTop: 10 }}>
          <span className="muted">{he ? "להעביר לכאן אימון שפוספס:" : "Move a missed session here:"}</span>
          {missed.map((d) => <Link key={d} className="btn" href={href({ kind: "bring", from: d })} scroll={false}>{day(d)}</Link>)}
        </div>
      )}
      {choices.length > 0 && (
        <div className="row" style={{ marginTop: 10 }}>
          <span className="muted">{he ? "להוסיף:" : "Add:"}</span>
          {choices.map((id) => <Link key={id} className="btn" href={href({ kind: "add", id })} scroll={false}>{pick(lang, asTrx(strengthSession(date, id)!, legless.has(date)).title)}</Link>)}
        </div>
      )}
      <p className="muted" style={{ marginBottom: 0 }}>{he ? "לפני שמירה תראה תצוגה מקדימה ואזהרות. אחרי שמירה האימון נשלח מחדש לשעון." : "You'll see a preview and warnings before saving. Saved changes are re-sent to the watch."}</p>
    </details>
  );
}
