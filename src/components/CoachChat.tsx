"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { answerChatProposal, deleteCoachChat } from "@/app/actions";
import { addUserTurn, MAX_IMAGE_CHARS, MAX_IMAGES, MAX_TEXT, type ChatSummary, type StoredTurn } from "@/lib/chat-store";
import type { ChatImage } from "@/lib/coach-chat";
import { shrinkImage } from "@/lib/shrink-image";
import type { Lang } from "@/lib/types";
import { useToast } from "./Toast";

/** A stored turn plus, in this tab only, previews of the screenshots sent with it. */
type Turn = StoredTurn & { thumbs?: string[] };
type Pending = ChatImage & { url: string };

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Attaches this tab's screenshot previews to the server's copy of the chat (the last athlete message got them). */
function withThumbs(server: StoredTurn[], thumbs: string[]): Turn[] {
  const at = server.findLastIndex((t) => t.role === "user");
  return server.map((t, i) => (i === at && thumbs.length ? { ...t, thumbs } : t));
}

export function CoachChat({ lang, chatId, initialTurns, chats }: { lang: Lang; chatId: number | null; initialTurns: StoredTurn[]; chats: ChatSummary[] }) {
  const he = lang === "he";
  const toast = useToast();
  const router = useRouter();
  const [id, setId] = useState(chatId);
  const [turns, setTurns] = useState<Turn[]>(initialTurns);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [applying, setApplying] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [turns]);

  async function addFiles(list: FileList | null) {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, MAX_IMAGES - pending.length);
    if (!files.length) return;
    setReading(true);
    try {
      const out: Pending[] = [];
      for (const f of files) {
        let img = await shrinkImage(f, 2000, 0.85);
        if (img.data.length > MAX_IMAGE_CHARS) img = await shrinkImage(f, 1400, 0.7);
        if (img.data.length > MAX_IMAGE_CHARS) throw new Error("too large");
        // A data: URL, not blob: - the site's CSP allows only 'self' and data: images.
        out.push({ ...img, url: `data:${img.mediaType};base64,${img.data}` });
      }
      setPending((p) => [...p, ...out].slice(0, MAX_IMAGES));
    } catch {
      toast("error", he ? "לא הצלחתי לקרוא את התמונה." : "Couldn't read the image.");
    } finally {
      setReading(false);
      if (file.current) file.current.value = "";
    }
  }

  function removePending(i: number) {
    setPending(pending.filter((_, j) => j !== i));
  }

  async function send(text: string, imgs: Pending[] = pending) {
    const msg = text.trim();
    if ((!msg && imgs.length === 0) || busy || reading) return;
    const before = turns;
    const thumbs = imgs.map((p) => p.url);
    setTurns(withThumbs(addUserTurn(turns, msg, imgs.length, new Date().toISOString()), thumbs));
    setDraft("");
    setPending([]);
    setBusy(true);
    try {
      const res = await fetch("/api/coach/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chatId: id, text: msg, images: imgs.map(({ mediaType, data }) => ({ mediaType, data })) }),
      });
      const data = (await res.json().catch(() => null)) as { chatId?: number; turns?: StoredTurn[]; error?: string } | null;
      if (data?.chatId && data.chatId !== id) {
        setId(data.chatId);
        window.history.replaceState(null, "", `/coach?c=${data.chatId}`);
      }
      if (!res.ok || !data?.turns) {
        // The message may be saved without an answer: show the server's copy, and keep the draft so sending again is one tap.
        setTurns(data?.turns ? withThumbs(data.turns, thumbs) : before);
        setDraft(msg);
        setPending(imgs);
        throw new Error(data?.error ?? String(res.status));
      }
      setTurns(withThumbs(data.turns, thumbs));
    } catch (e) {
      const err = e instanceof Error ? e.message : "";
      toast(
        "error",
        err === "busy" ? (he ? "המאמן עמוס, לנסות שוב בעוד דקה." : "The coach is busy, try again in a minute.")
          : err === "full" ? (he ? "השיחה ארוכה מדי. לפתוח שיחה חדשה." : "This chat is too long. Start a new one.")
          : err === "too large" ? (he ? "התמונות גדולות מדי. לנסות פחות תמונות." : "The images are too large. Try fewer.")
          : he ? "השליחה נכשלה. לנסות שוב." : "Sending failed. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function decide(i: number, approve: boolean) {
    if (!id || !turns[i].proposal) return;
    setApplying(i);
    try {
      const r = await answerChatProposal(id, i, approve);
      if (!r.ok) {
        toast("error", r.message ?? (he ? "השינוי לא נשמר." : "The change wasn't saved."));
        return;
      }
      if (approve) {
        toast("success", r.message ?? (he ? "התוכנית עודכנה ונשלחה לשעון." : "Plan updated and sent to the watch."));
        router.refresh();
      }
      setTurns((ts) => ts.map((t, j) => (j === i ? { ...t, decision: approve ? "approved" : "dismissed" } : t)));
    } catch {
      toast("error", he ? "השינוי לא נשמר." : "The change wasn't saved.");
    } finally {
      setApplying(null);
    }
  }

  async function remove() {
    if (!id || !confirm(he ? "למחוק את השיחה הזו?" : "Delete this chat?")) return;
    const r = await deleteCoachChat(id).catch(() => ({ ok: false }));
    if (!r.ok) return toast("error", he ? "המחיקה נכשלה." : "Deleting failed.");
    router.push("/coach?c=new");
    router.refresh();
  }

  const arrow = he ? "←" : "→";
  const last = turns.at(-1);
  const unanswered = !busy && last?.role === "user";
  const examples = he
    ? ["אין לי רצועת דופק מחר, אפשר להזיז את המבחן?", "אני עייף השבוע, מה כדאי להקל?", "מה האימון מחר ובאיזה קצב?"]
    : ["No HR strap tomorrow, can the test move?", "I'm tired this week, what should I ease?", "What's tomorrow's workout and pace?"];
  const others = chats.filter((c) => c.id !== id);

  return (
    <div className="chat">
      <div className="row chat-bar">
        <button type="button" disabled={busy || (!id && turns.length === 0)} onClick={() => router.push("/coach?c=new")}>{he ? "שיחה חדשה" : "New chat"}</button>
        {id && <button type="button" disabled={busy} onClick={remove}>{he ? "מחיקת השיחה" : "Delete chat"}</button>}
      </div>
      {others.length > 0 && (
        <details className="card chat-history">
          <summary>{he ? `שיחות קודמות (${others.length})` : `Earlier chats (${others.length})`}</summary>
          <ul>
            {others.map((c) => (
              <li key={c.id}>
                <Link href={`/coach?c=${c.id}`}><span className="ltr muted">{dm(c.updatedAt)}</span> {c.title || (he ? "(ללא כותרת)" : "(untitled)")}</Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      {turns.length === 0 && (
        <div className="card">
          <p className="muted" style={{ marginTop: 0 }}>
            {he
              ? "לכתוב מה השתנה, או לצרף צילום מסך מגרמין, והמאמן יענה ויציע שינוי. שום דבר לא משתנה עד שמאשרים כאן. השיחות נשמרות."
              : "Write what changed, or attach a Garmin screenshot, and the coach answers and proposes an adjustment. Nothing changes until you approve it here. Chats are saved."}
          </p>
          <div className="chat-examples">
            {examples.map((x) => <button key={x} type="button" className="chip" onClick={() => send(x, [])}>{x}</button>)}
          </div>
        </div>
      )}
      <ol className="chat-log" aria-live="polite">
        {turns.map((t, i) => (
          <li key={i} className={t.role === "user" ? "msg me" : "msg coach"}>
            {t.thumbs?.length ? (
              <div className="chat-thumbs">
                {t.thumbs.map((u, j) => <img key={j} src={u} alt={he ? `צילום ${j + 1}` : `Screenshot ${j + 1}`} />)}
              </div>
            ) : t.images ? (
              <div className="muted chat-shots">📷 {he ? (t.images === 1 ? "צילום אחד" : `${t.images} צילומים`) : `${t.images} screenshot${t.images === 1 ? "" : "s"}`}</div>
            ) : null}
            {t.text && <div className="bubble">{t.text}</div>}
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
        {unanswered && !draft && pending.length === 0 && (
          <li className="msg coach">
            <div className="bubble muted">
              {he ? "לא התקבלה תשובה להודעה הזו." : "This message got no answer."}{" "}
              <button type="button" className="link" onClick={() => send(last.text, [])}>{he ? "לשלוח שוב" : "Send again"}</button>
            </div>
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
        {pending.length > 0 && (
          <ul className="chat-thumbs" aria-label={he ? "צילומים לשליחה" : "Screenshots to send"}>
            {pending.map((p, i) => (
              <li key={i}>
                <img src={p.url} alt={he ? `צילום ${i + 1}` : `Screenshot ${i + 1}`} />
                <button type="button" className="chat-thumb-x" aria-label={he ? `להסיר צילום ${i + 1}` : `Remove screenshot ${i + 1}`} onClick={() => removePending(i)}>×</button>
              </li>
            ))}
          </ul>
        )}
        <label htmlFor="chat-input" className="sr">{he ? "הודעה למאמן" : "Message to the coach"}</label>
        <textarea
          id="chat-input"
          value={draft}
          maxLength={MAX_TEXT}
          placeholder={he ? "לכתוב למאמן…" : "Write to the coach…"}
          onChange={(e) => setDraft(e.target.value)}
          onPaste={(e) => {
            // A screenshot pasted from the clipboard is attached like a picked one.
            if (e.clipboardData.files.length) {
              e.preventDefault();
              addFiles(e.clipboardData.files);
            }
          }}
          onKeyDown={(e) => {
            // Ctrl/Cmd+Enter sends (no IME conflict); plain Enter is a new line.
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
        <div className="row">
          <button type="submit" className="primary" disabled={busy || reading || (!draft.trim() && pending.length === 0)}>{he ? "שליחה" : "Send"}</button>
          <button type="button" disabled={busy || reading || pending.length >= MAX_IMAGES} aria-busy={reading || undefined} onClick={() => file.current?.click()}>
            {reading ? <><span className="spinner" aria-hidden /> {he ? "קורא…" : "Reading…"}</> : he ? "📷 צירוף צילום" : "📷 Attach screenshot"}
          </button>
        </div>
      </form>
    </div>
  );
}
