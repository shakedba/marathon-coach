import type { Lang } from "@/lib/types";
import { SkipReasons } from "./SkipReasons";

/** Collapsed "not training today" -> reasons. */
export function SkipInline({ date, lang }: { date: string; lang: Lang }) {
  return (
    <details className="skip">
      <summary>{lang === "he" ? "לא מתאמן היום" : "Not training today"}</summary>
      <SkipReasons date={date} lang={lang} />
    </details>
  );
}
