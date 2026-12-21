"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { applyChatProposal } from "@/app/actions";
import type { ChatProposal } from "@/lib/coach-chat";
import type { Lang } from "@/lib/types";
import { useToast } from "./Toast";

type Turn = { role: "user" | "assistant"; text: string; proposal?: ChatProposal | null; decision?: "approved" | "dismissed" };

const KEY = "coach-chat-v1";
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

/** What the model is told about an earlier proposal, so its next reply knows what the athlete decided. */
function noteFor(t: Turn): string | undefined {
  if (!t.proposal) return undefined;
  const what = t.proposal.lines.map((l) => `${l.date} -> ${l.after.en}`).join(", ");
  const d = t.decision === "approved" ? "approved and saved" : t.decision === "dismissed" ? "dismissed" : "not answered yet";
  return `Your proposal (${what}): ${d}.`;
}

export function CoachChat({ lang }: { lang: Lang }) {
  const he = lang === "he";
  const toast = useToast();
  const router = useRouter();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);

  // The conversation lives in this tab only (sessionStorage): a new day starts a fresh chat.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
      if (Array.isArray(saved)) setTurns(saved);
    } catch { /* ignore a broken copy */ }
  }, []);
  useEffect(() => {
    sessionStorage.setItem(KEY, JSON.stringify(turns));
    end.current?.scrollIntoView({ block: "nearest" });
  }, [turns]);

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || busy) return;
    const next: Turn[] = [...turns, { role: "user", text: msg }];
    setTurns(next);
    setDraft("");
    setBusy(true);
    try {
      const res = await fetch("/api/coach/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: next.slice(-39).map((t) => ({ role: t.role, text: t.text, note: noteFor(t) })) }),
      });
      const data = (await res.json().catch(() => null)) as { text?: string; proposal?: ChatProposal | null; error?: string } | null;
      if (!res.ok || !data) throw new Error(data?.error ?? String(res.status));
      setTurns([...next, { role: "assistant", text: data.text || (he ? "(אין תשובה)" : "(no answer)"), proposal: data.proposal ?? null }]);
    } catch (e) {
      setTurns(turns);
      setDraft(msg);
      const busyMsg = e instanceof Error && e.message === "busy";
      toast("error", busyMsg ? (he ? "המאמן עמוס, לנסות שוב בעוד דקה." : "The coach is busy, try again in a minute.") : he ? "השליחה נכשלה. לנסות שוב." : "Sending failed. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(i: number, approve: boolean) {
    const p = turns[i].proposal;
    if (!p) return;
    if (approve) {
      setApplying(i);
      try {
        const r = await applyChatProposal(p.changes);
        if (!r.ok) {
          toast("error", r.message ?? (he ? "השינוי לא נשמר." : "The change wasn't saved."));
          return;
        }
        toast("success", r.message ?? (he ? "התוכנית עודכנה ונשלחה לשעון." : "Plan updated and sent to the watch."));
        router.refresh();
      } catch {
        toast("error", he ? "השינוי לא נשמר." : "The change wasn't saved.");
        return;
      } finally {
        setApplying(null);
      }
    }
    setTurns(turns.map((t, j) => (j === i ? { ...t, decision: approve ? "approved" : "dismissed" } : t)));
  }

  const arrow = he ? "←" : "→";
  const examples = he
    ? ["אין לי רצועת דופק מחר, אפשר להזיז את המבחן?", "אני עייף השבוע, מה כדאי להקל?", "מה האימון מחר ובאיזה קצב?"]
    : ["No HR strap tomorrow, can the test move?", "I'm tired this week, what should I ease?", "What's tomorrow's workout and pace?"];

  return (
    <div className="chat">
      {turns.length === 0 && (
        <div className="card">
          <p className="muted" style={{ marginTop: 0 }}>
            {he
              ? "לכתוב מה השתנה, והמאמן יציע שינוי. שום דבר לא משתנה עד שמאשרים כאן."
              : "Write what changed and the coach proposes an adjustment. Nothing changes until you approve it here."}
          </p>
          <div className="chat-examples">
            {examples.map((x) => <button key={x} type="button" className="chip" onClick={() => send(x)}>{x}</button>)}
          </div>
        </div>
      )}
      <ol className="chat-log" aria-live="polite">
        {turns.map((t, i) => (
          <li key={i} className={t.role === "user" ? "msg me" : "msg coach"}>
            <div className="bubble">{t.text}</div>
            {t.proposal && (
              <div className="card chat-proposal">
                <div className="tag">{t.decision === "approved" ? (he ? "אושר" : "Approved") : t.decision === "dismissed" ? (he ? "נדחה" : "Dismissed") : he ? "הצעה" : "Proposal"}</div>
                {t.proposal.summary && <p style={{ margin: "8px 0" }}><b>{t.proposal.summary}</b></p>}
                <table>
                  <tbody>
                    {t.proposal.lines.map((l) => (
                      <tr key={l.date}>
                        <td className="ltr">{dm(l.date)}</td>
                        <td>{l.before[lang]} {arrow} <b>{l.after[lang]}</b></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {t.proposal.weeks.map((w) => (
                  <p key={w.weekStart} className="muted" style={{ margin: "6px 0 0" }}>
                    {he ? "שבוע" : "Week"} <span className="ltr">{dm(w.weekStart)}</span>{": "}{w.before} {arrow} {w.after} {he ? 'ק"מ' : "km"}
                  </p>
                ))}
                {t.proposal.warnings.length > 0 && (
                  <ul className="chat-warn">
                    {t.proposal.warnings.map((w, j) => <li key={j}>⚠ {w[lang]}</li>)}
                  </ul>
                )}
                {!t.decision && (
                  <div className="row" style={{ marginTop: 10 }}>
                    <button type="button" className="primary" disabled={applying !== null} aria-busy={applying === i || undefined} onClick={() => decide(i, true)}>
                      {applying === i ? <><span className="spinner" aria-hidden /> {he ? "שומר…" : "Saving…"}</> : he ? "אישור" : "Approve"}
                    </button>
                    <button type="button" disabled={applying !== null} onClick={() => decide(i, false)}>{he ? "לא עכשיו" : "Dismiss"}</button>
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
        {busy && (
          <li className="msg coach">
            <div className="bubble muted"><span className="spinner" aria-hidden /> {he ? "המאמן חושב…" : "The coach is thinking…"}</div>
          </li>
        )}
      </ol>
      <div ref={end} />
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <label htmlFor="chat-input" className="sr">{he ? "הודעה למאמן" : "Message to the coach"}</label>
        <textarea
          id="chat-input"
          value={draft}
          maxLength={4000}
          placeholder={he ? "לכתוב למאמן…" : "Write to the coach…"}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Ctrl/Cmd+Enter sends (no IME conflict); plain Enter is a new line.
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <div className="row">
          <button type="submit" className="primary" disabled={busy || !draft.trim()}>{he ? "שליחה" : "Send"}</button>
          {turns.length > 0 && (
            <button type="button" disabled={busy} onClick={() => setTurns([])}>{he ? "שיחה חדשה" : "New chat"}</button>
          )}
        </div>
      </form>
    </div>
  );
}
