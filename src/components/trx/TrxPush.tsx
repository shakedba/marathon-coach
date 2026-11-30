"use client";
import { useState } from "react";
import { pushTrx, type PushResult } from "@/app/actions";
import type { LoggedTrx } from "@/lib/trx";
import type { Lang } from "@/lib/types";
import { useToast } from "../Toast";

export interface Links { garmin: boolean; strava: "none" | "read" | "write" }

const url = (t: "garmin" | "strava", id: string) =>
  t === "garmin" ? `https://connect.garmin.com/modern/activity/${id}` : `https://www.strava.com/activities/${id}`;

/**
 * Send a logged TRX workout to Garmin Connect / Strava as a manual strength activity,
 * for sessions done without starting the watch. Each destination is sent once.
 */
export function TrxPush({ lang, log, links, defaultStart }: { lang: Lang; log: LoggedTrx & { id: number }; links: Links; defaultStart?: string }) {
  const he = lang === "he";
  const toast = useToast();
  const [start, setStart] = useState((log.startLocal ?? defaultStart ?? `${log.date}T07:00`).slice(0, 16));
  const [sent, setSent] = useState<{ garmin?: string | null; strava?: string | null }>({ garmin: log.garminId, strava: log.stravaId });
  const canStrava = links.strava === "write";
  const [want, setWant] = useState({ garmin: links.garmin && !log.garminId, strava: false });
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<PushResult[]>([]);

  const send = async () => {
    const targets = (["garmin", "strava"] as const).filter((t) => want[t] && !sent[t]);
    if (!targets.length) return;
    setBusy(true);
    const r = await pushTrx({ id: log.id, targets, startLocal: start }).catch(() => ({ ok: false, results: [] as PushResult[] }));
    setBusy(false);
    const next = { ...sent };
    for (const x of r.results) if (x.ok && x.id) next[x.target] = x.id;
    setSent(next);
    setErrors(r.results.filter((x) => !x.ok));
    if (r.results.some((x) => x.ok)) toast("success", he ? "נשלח" : "Sent");
    if (!r.ok) toast("error", he ? "חלק מהשליחה נכשל" : "Some of it failed");
    setWant({ garmin: false, strava: false });
  };

  const row = (t: "garmin" | "strava", label: string, available: boolean, why?: string) => (
    <label className="trx-push-row">
      {sent[t] ? (
        <span>✅ <b>{label}</b> · <a href={url(t, sent[t]!)} target="_blank" rel="noopener noreferrer">{he ? "פתח" : "Open"}</a></span>
      ) : (
        <>
          <input type="checkbox" checked={want[t]} disabled={!available || busy} onChange={(e) => setWant({ ...want, [t]: e.target.checked })} />
          <span><b>{label}</b>{why && <span className="muted"> · {why}</span>}</span>
        </>
      )}
    </label>
  );

  const allSent = (!links.garmin || sent.garmin) && (!canStrava || sent.strava);
  return (
    <div className="trx-push">
      <b>{he ? "לא הפעלת שעון? שלח לגרמין / סטראבה" : "No watch? Send to Garmin / Strava"}</b>
      {!allSent && (
        <label className="trx-push-row">
          <span>{he ? "התחלה" : "Start"}</span>
          <input type="datetime-local" value={start} min={`${log.date}T00:00`} max={`${log.date}T23:59`} onChange={(e) => setStart(e.target.value)} disabled={busy} />
          <span className="muted">· {log.minutes} {he ? "דק'" : "min"}</span>
        </label>
      )}
      {row("garmin", "Garmin Connect", links.garmin, links.garmin ? undefined : (he ? "לא מחובר" : "not connected"))}
      {row("strava", "Strava", canStrava,
        links.strava === "none" ? (he ? "לא מחובר" : "not connected")
          : links.strava === "read" ? (he ? "צריך לחבר מחדש בהגדרות כדי לאשר הוספת אימונים" : "reconnect in Settings to allow adding workouts") : undefined)}
      {links.garmin && canStrava && !sent.strava && !sent.garmin && (
        <p className="muted" style={{ margin: "4px 0 0", fontSize: ".85rem" }}>
          {he ? "אם גרמין מסונכרן אצלך אוטומטית לסטראבה, סמן רק גרמין כדי שלא תהיה כפילות." : "If Garmin auto-syncs to Strava for you, tick only Garmin to avoid a duplicate."}
        </p>
      )}
      {errors.map((e) => <p key={e.target} style={{ color: "var(--bad)", margin: "4px 0 0", fontSize: ".9rem" }}>{e.target === "garmin" ? "Garmin" : "Strava"}: {e.message}</p>)}
      {!allSent && (
        <button className="primary" disabled={busy || !(want.garmin || want.strava)} aria-busy={busy || undefined} onClick={send} style={{ marginTop: 8 }}>
          {busy ? (he ? "שולח…" : "Sending…") : (he ? "שלח" : "Send")}
        </button>
      )}
    </div>
  );
}
