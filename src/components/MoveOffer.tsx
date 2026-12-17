import Link from "next/link";
import { moveMobility } from "@/app/actions";
import { addDays, weekday } from "@/lib/dates";
import { DOW, tr } from "@/lib/i18n";
import type { Lang } from "@/lib/types";
import { ActionForm, SubmitButton } from "./ActionForm";

/** "Today" / "Tomorrow" when it is one, then the weekday and date. */
function dayName(d: string, today: string, lang: Lang): { rel: string | null; dow: string; dm: string } {
  const he = lang === "he";
  const rel = d === today ? (he ? "היום" : "Today") : d === addDays(today, 1) ? (he ? "מחר" : "Tomorrow") : null;
  return { rel, dow: DOW[lang][weekday(d)], dm: `${d.slice(8)}/${d.slice(5, 7)}` };
}

function DayLabel({ d, today, lang }: { d: string; today: string; lang: Lang }) {
  const { rel, dow, dm } = dayName(d, today, lang);
  return <>{rel ? `${rel} · ` : ""}{dow} <span className="ltr">{dm}</span></>;
}

const ariaDay = (d: string, today: string, lang: Lang, warn?: boolean) => {
  const { rel, dow, dm } = dayName(d, today, lang);
  const w = warn ? (lang === "he" ? ", יש אזהרה" : ", has a warning") : "";
  return `${rel ? `${rel}, ` : ""}${dow} ${dm}${w}`;
};

/**
 * Offered right after a skip (17 Dec 2026, athlete): move the session to the day after it (first, highlighted) or
 * another later day this week. Each link opens the preview with its safety warnings; ⚠️ marks days that have one.
 */
export function MoveOffer({ from, targets, today, lang, href, title }: {
  from: string;
  targets: { date: string; warn?: boolean }[];
  today: string;
  lang: Lang;
  href: (to: string) => string;
  title?: string;
}) {
  if (!targets.length) return null;
  const he = lang === "he";
  const next = addDays(from, 1);
  const anyWarn = targets.some((x) => x.warn);
  return (
    <div className="move-offer">
      <p className="muted" style={{ margin: "0 0 6px" }}>{title ?? (he ? "להעביר ליום אחר?" : "Move it to another day?")}</p>
      <div className="row" role="group" aria-label={he ? "להעביר ליום" : "Move to"}>
        {targets.map((x) => (
          <Link key={x.date} className={x.date === next ? "btn primary" : "btn"} href={href(x.date)} aria-label={ariaDay(x.date, today, lang, x.warn)}>
            <DayLabel d={x.date} today={today} lang={lang} />{x.warn ? <span aria-hidden> ⚠️</span> : null}
          </Link>
        ))}
      </div>
      <p className="muted" style={{ fontSize: ".82rem", margin: "6px 0 0" }}>
        {he ? `לפני שמירה תראה תצוגה מקדימה${anyWarn ? " (⚠️ = יש אזהרה)" : ""}.` : `You'll see a preview before saving${anyWarn ? " (⚠️ = has a warning)" : ""}.`}
      </p>
    </div>
  );
}

/** Mobility has no safety rules to preview: one tap moves it to a later day without a session of its own. */
export function MobilityMoveOffer({ from, targets, nextHasOwn, today, lang }: {
  from: string; targets: string[]; nextHasOwn: boolean; today: string; lang: Lang;
}) {
  if (!targets.length && !nextHasOwn) return null;
  const he = lang === "he";
  const next = addDays(from, 1);
  const { rel, dow } = dayName(next, today, lang);
  const nextName = rel ?? (he ? `ביום ${dow}` : dow);
  return (
    <div className="move-offer">
      {nextHasOwn && (
        <p className="muted" style={{ margin: "0 0 6px" }}>
          {he ? `${nextName} כבר יש גמישות אחרי הריצה, כך שאין מה להשלים.` : `${nextName} already has mobility after the run, so there's nothing to make up.`}
        </p>
      )}
      {targets.length > 0 && (
        <ActionForm action={moveMobility} success={he ? "הגמישות הועברה" : "Mobility moved"} error={tr(lang)("fb_failed")}>
          <input type="hidden" name="date" value={from} />
          <p className="muted" style={{ margin: "0 0 6px" }}>{he ? "להעביר ליום בלי גמישות?" : "Move it to a day without mobility?"}</p>
          <div className="row" role="group" aria-label={he ? "להעביר ליום" : "Move to"}>
            {targets.map((d) => (
              <SubmitButton key={d} name="to" value={d} primary={d === next} pendingLabel={tr(lang)("fb_saving")}>
                <DayLabel d={d} today={today} lang={lang} />
              </SubmitButton>
            ))}
          </div>
        </ActionForm>
      )}
    </div>
  );
}
