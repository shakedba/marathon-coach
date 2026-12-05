import { markSkipped } from "@/app/actions";
import { tr } from "@/lib/i18n";
import { BODY_REASONS, NOTE_MAX, WEATHER_REASONS } from "@/lib/skip";
import type { Lang } from "@/lib/types";
import { ActionForm, SubmitButton } from "./ActionForm";

/** Skip reasons: one tap for body/time and weather, free text for "other". */
export function SkipReasons({ date, lang }: { date: string; lang: Lang }) {
  const t = tr(lang);
  const he = lang === "he";
  const id = `skip-other-${date}`;
  return (
    <>
      <ActionForm action={markSkipped} success={t("fb_skipped")} error={t("fb_failed")} style={{ marginTop: 8 }}>
        <input type="hidden" name="date" value={date} />
        <div className="row" role="group" aria-label={he ? "זמן וגוף" : "Time and body"}>
          {BODY_REASONS.map((r) => <SubmitButton key={r} name="reason" value={r}>{t(`reason_${r}`)}</SubmitButton>)}
        </div>
        <div className="row" role="group" aria-label={t("reason_weather")} style={{ marginTop: 8 }}>
          <span className="muted">{he ? "מזג אוויר:" : "Weather:"}</span>
          {WEATHER_REASONS.map((r) => <SubmitButton key={r} name="reason" value={r}>{r === "weather" ? (he ? "סתם מזג אוויר" : "Just weather") : t(`reason_${r}`)}</SubmitButton>)}
        </div>
      </ActionForm>
      <ActionForm action={markSkipped} success={t("fb_skipped")} error={t("fb_failed")} className="skip-other" style={{ marginTop: 8 }}>
        <input type="hidden" name="date" value={date} />
        <input type="hidden" name="reason" value="other" />
        <label htmlFor={id}>{t("reason_other")}</label>
        <div className="row">
          <input id={id} name="note" type="text" required maxLength={NOTE_MAX} enterKeyHint="send" style={{ flex: 1, width: "auto" }} placeholder={he ? "מה קרה?" : "What happened?"} />
          <SubmitButton pendingLabel={t("fb_saving")}>{he ? "שמירה" : "Save"}</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
