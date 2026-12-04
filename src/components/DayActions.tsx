import { clearStatus, markDone, markSkipped } from "@/app/actions";
import { tr } from "@/lib/i18n";
import { ActionForm, SubmitButton } from "./ActionForm";
import { EffortSelect } from "./EffortSelect";
import type { Lang } from "@/lib/types";

export function DayActions({ date, lang, ask, ran }: { date: string; lang: Lang; ask?: boolean; ran?: boolean }) {
  const t = tr(lang);
  return (
    <div className="card">
      {ask && <p style={{ marginTop: 0 }}>{t("missedAsk")}</p>}
      <ActionForm action={markDone} success={t("fb_done")} error={t("fb_failed")} className="row">
        <input type="hidden" name="date" value={date} />
        <EffortSelect lang={lang} />
        <SubmitButton primary pendingLabel={t("fb_saving")}>{t("done")}</SubmitButton>
      </ActionForm>
      {!ran && <ActionForm action={markSkipped} success={t("fb_skipped")} error={t("fb_failed")} className="row" style={{ marginTop: 10 }}>
        <input type="hidden" name="date" value={date} />
        <span className="muted">{t("skipped")} – {t("why")}</span>
        {(["time", "tired", "ill", "fever", "niggle"] as const).map((r) => (
          <SubmitButton key={r} name="reason" value={r}>{t(`reason_${r}`)}</SubmitButton>
        ))}
      </ActionForm>}
    </div>
  );
}

/** Undo a mistaken done/skipped mark: the day goes back to unanswered and can be marked again. */
export function ClearStatus({ date, lang, skipped }: { date: string; lang: Lang; skipped: boolean }) {
  const he = lang === "he";
  return (
    <ActionForm action={clearStatus} success={he ? "הסימון בוטל - אפשר לסמן מחדש" : "Mark removed - you can answer again"} error={tr(lang)("fb_failed")} className="row" style={{ marginTop: 10 }}>
      <input type="hidden" name="date" value={date} />
      <SubmitButton pendingLabel={tr(lang)("fb_saving")}>↩ {he ? "ביטול הסימון" : "Undo this mark"}</SubmitButton>
      <span className="muted">
        {skipped
          ? he ? "הצעת שינוי שעוד ממתינה תבוטל. שינויים שכבר אישרת נשארים (אפשר להחזיר כל יום לתוכנית)." : "A pending suggested change is withdrawn. Changes you already accepted stay (each day can be reverted)."
          : he ? "אחרי הביטול אפשר לסמן שוב: בוצע או דילגתי." : "Then mark it again: done or skipped."}
      </span>
    </ActionForm>
  );
}
