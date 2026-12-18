import { tr } from "@/lib/i18n";
import type { ExtraStatus, Lang } from "@/lib/types";

const ICON: Record<Exclude<ExtraStatus, "partial">, string> = { done: "✓", skipped: "✗" };

/**
 * ✓ / ✗ / half circle for a strength or mobility status, with the word for screen readers.
 * The half circle is drawn: the ◐ glyph renders tiny in the system fonts and reads like an arrow.
 */
export function StatusMark({ status, lang }: { status?: ExtraStatus; lang: Lang }) {
  if (!status) return null;
  const t = tr(lang);
  return (
    <>
      {" "}
      {status === "partial" ? (
        <svg className="half-mark" viewBox="0 0 16 16" aria-hidden>
          <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
          <path d="M8 1.5a6.5 6.5 0 0 1 0 13z" fill="currentColor" />
        </svg>
      ) : (
        <span aria-hidden>{ICON[status]}</span>
      )}
      <span className="sr">{t(status === "partial" ? "partly" : status === "done" ? "done" : "skipped")}</span>
    </>
  );
}
