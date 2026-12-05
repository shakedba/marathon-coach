/** Why a session was skipped: the reasons offered, and reading them from a form. */
import type { SkipReason } from "./types";

/** Body and time: these drive the rebalance rules (ill, fever, niggle). */
export const BODY_REASONS = ["time", "tired", "ill", "fever", "niggle"] as const satisfies readonly SkipReason[];
/** Outside conditions: handled like "no time". */
export const WEATHER_REASONS = ["rain", "heat", "wind", "weather"] as const satisfies readonly SkipReason[];
export const SKIP_REASONS: readonly SkipReason[] = [...BODY_REASONS, ...WEATHER_REASONS, "other"];
export const NOTE_MAX = 200;

/** A valid reason, with the free text for "other" (required, trimmed, one line, at most NOTE_MAX characters). */
export function parseSkip(reason: unknown, note: unknown): { reason: SkipReason; note?: string } | null {
  if (typeof reason !== "string" || !SKIP_REASONS.includes(reason as SkipReason)) return null;
  if (reason !== "other") return { reason: reason as SkipReason };
  // eslint-disable-next-line no-control-regex
  const text = (typeof note === "string" ? note : "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX);
  return text ? { reason: "other", note: text } : null;
}
