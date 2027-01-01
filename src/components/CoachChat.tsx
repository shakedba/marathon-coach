"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { answerChatProposal } from "@/app/actions";
import { addUserTurn, MAX_IMAGE_CHARS, MAX_IMAGES, MAX_TEXT, type ChatSummary, type StoredTurn } from "@/lib/chat-store";
import type { ChatImage } from "@/lib/coach-chat";
import { shrinkImage } from "@/lib/shrink-image";
import type { Lang } from "@/lib/types";

/** A stored turn plus, in this tab only, previews of the screenshots sent with it. */
type Turn = StoredTurn & { thumbs?: string[] };
type Pending = ChatImage & { url: string };

const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** Attaches this tab's screenshot previews to the server's copy of the chat (the last athlete message got them). */
function withThumbs(server: StoredTurn[], thumbs: string[]): Turn[] {
  const at = server.findLastIndex((t) => t.role === "user");
  return server.map((t, i) => (i === at && thumbs.length ? { ...t, thumbs } : t));
}

type Loaded = { id: number | null; turns: StoredTurn[]; chats: ChatSummary[] };
async function fetchChat(c: number | "latest" | "new"): Promise<Loaded> {
  const res = await fetch(`/api/coach/chat?c=${c}`, { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/** The longest the server works on an answer (maxDuration of the chat route). */
const ANSWER_MS = 125_000;

/** What the bubble shows while the sheet is closed. */
export type ChatState = "busy" | "answer" | "failed" | null;

/**
 * Coach chat: plan changes in words. Claude proposes, the athlete approves here; nothing changes without the tap.
 * Opens the latest stored chat. Stays mounted while the sheet is closed, so a draft and a running answer are kept.
 * `bar`: the place in the sheet's header for "New chat". Messages go on a line above the form: toasts are behind the sheet.
 */
export function CoachChat({ lang, open, bar, onState }: { lang: Lang; open: boolean; bar: HTMLElement | null; onState: (s: ChatState) => void }) {
  const he = lang === "he";
  const router = useRouter();
  const [load, setLoad] = useState<"loading" | "failed" | "ready">("loading");
  const [id, setId] = useState<number | null>(null);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<Pending[]>([]);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [applying, setApplying] = useState<number | null>(null);
  const [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const wanted = useRef<number | "latest" | "new">("latest");
  const list = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const locked = busy || applying !== null || load !== "ready";
  const fail = (text: string) => setNote({ bad: true, text });

  async function show(c: number | "latest" | "new") {
    wanted.current = c;
    setLoad("loading");
    setNote(null);
    try {
      const d = await fetchChat(c);
      if (wanted.current !== c) return;
      setId(d.id);
      setTurns(d.turns);
      setChats(d.chats);
      setLoad("ready");
    } catch {
      if (wanted.current === c) setLoad("failed");
    }
  }
  useEffect(() => {
    show("latest");
  }, []);

  // To the start of the newest answer, else to the end. Only the list scrolls; a closed sheet has no size, so again on opening.
  useEffect(() => {
    const el = list.current;
    if (!el || !open) return;
    const answer = turns.at(-1)?.role === "assistant" ? el.querySelector<HTMLElement>(".chat-log > li:last-child") : null;
    el.scrollTop = answer ? el.scrollTop + answer.getBoundingClientRect().top - el.getBoundingClientRect().top - 8 : el.scrollHeight;
  }, [turns.length, id, busy, open, load]);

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
      fail(he ? "לא הצלחתי לקרוא את התמונה." : "Couldn't read the image.");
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
    if ((!msg && imgs.length === 0) || locked || reading) return;
    const before = turns;
    const started = Date.now();
    const thumbs = imgs.map((p) => p.url);
    setTurns(withThumbs(addUserTurn(turns, msg, imgs.length, new Date().toISOString()), thumbs));
    setDraft("");
    setPending([]);
    setNote(null);
    setBusy(true);
    onState("busy");
    const res = await fetch("/api/coach/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chatId: id, text: msg, images: imgs.map(({ mediaType, data }) => ({ mediaType, data })) }),
    }).catch(() => null);
    let data = (await res?.json().catch(() => null)) as { chatId?: number; turns?: StoredTurn[]; error?: string } | null;
    let ok = !!res?.ok && !!data?.turns;
    // The connection dropped (a locked phone): the message may be saved and its answer on the way. Look for it, for as
    // long as the server may still be working on it, before offering to send it again.
    while (!ok && !res?.ok && (!data || !data.error)) {
      const now = await fetchChat(id ?? "latest").catch(() => null);
      const asked = now?.turns.findLast((t) => t.role === "user");
      const mine = id ? true : !!msg && asked?.text === msg && !chats.some((c) => c.id === now?.id);
      if (!now?.id || !mine || now.turns.length <= before.length) break;
      data = { chatId: now.id, turns: now.turns };
      ok = now.turns.at(-1)?.role === "assistant";
      if (ok || Date.now() - started > ANSWER_MS) break;
      await new Promise((r) => setTimeout(r, 4000));
    }
    if (data?.chatId) setId(data.chatId);
    setTurns(data?.turns ? withThumbs(data.turns, thumbs) : before);
    if (!ok) {
      // Keep the draft, so sending again is one tap.
      setDraft(msg);
      setPending(imgs);
      const err = data?.error;
      fail(
        err === "busy" ? (he ? "המאמן עמוס, לנסות שוב בעוד דקה." : "The coach is busy, try again in a minute.")
          : err === "full" ? (he ? "השיחה ארוכה מדי. לפתוח שיחה חדשה." : "This chat is too long. Start a new one.")
          : err === "not found" ? (he ? "השיחה הזו נמחקה. לפתוח שיחה חדשה." : "This chat was deleted. Start a new one.")
          : err === "too large" ? (he ? "התמונות גדולות מדי. לנסות פחות תמונות." : "The images are too large. Try fewer.")
          : he ? "השליחה נכשלה. לנסות שוב." : "Sending failed. Try again.",
      );
    }
    setBusy(false);
    onState(ok ? "answer" : "failed");
  }

  async function decide(i: number, approve: boolean) {
    if (!id || locked) return;
    // The sheet may have been closed meanwhile: the bubble shows it too.
    const failed = (text?: string) => { fail(text ?? (he ? "השינוי לא נשמר." : "The change wasn't saved.")); onState("failed"); };
    setApplying(i);
    setNote(null);
    try {
      const r = await answerChatProposal(id, i, approve);
      if (!r.ok) return failed(r.message);
      if (approve) {
        setNote({ bad: false, text: r.message ?? (he ? "התוכנית עודכנה ונשלחה לשעון." : "Plan updated and sent to the watch.") });
        router.refresh();
      }
      setTurns((ts) => ts.map((t, j) => (j === i ? { ...t, decision: approve ? "approved" : "dismissed" } : t)));
    } catch {
      failed();
    } finally {
      setApplying(null);
    }
  }

  const arrow = he ? "←" : "→";
  const last = turns.at(-1);
  const unanswered = !busy && last?.role === "user";
  const examples = he
    ? ["אין לי רצועת דופק מחר, אפשר להזיז את המבחן?", "אני עייף השבוע, מה כדאי להקל?", "מה האימון מחר ובאיזה קצב?"]
    : ["No HR strap tomorrow, can the test move?", "I'm tired this week, what should I ease?", "What's tomorrow's workout and pace?"];
  const others = chats.filter((c) => c.id !== id);

  return (
    <>
      {bar && createPortal(<button type="button" disabled={busy || applying !== null || load === "loading" || (load === "ready" && !id && turns.length === 0)} onClick={() => show("new")}>{he ? "שיחה חדשה" : "New chat"}</button>, bar)}
      <div className="chat-scroll" ref={list}>
      {load === "loading" && <p className="muted"><span className="spinner" aria-hidden /> {he ? "טוען את השיחה…" : "Loading the chat…"}</p>}
      {load === "failed" && <p>{he ? "השיחה לא נטענה." : "The chat didn't load."} <button type="button" onClick={() => show(wanted.current)}>{he ? "נסה שוב" : "Try again"}</button></p>}
      {load === "ready" && <>
      {others.length > 0 && (
        <details key={id} className="card chat-history">
          <summary>{he ? `שיחות קודמות (${others.length})` : `Earlier chats (${others.length})`}</summary>
          <ul>
            {others.map((c) => (
              <li key={c.id}>
                <button type="button" className="link" disabled={locked} onClick={() => show(c.id)}><span className="ltr muted">{dm(c.updatedAt)}</span> {c.title || (he ? "(ללא כותרת)" : "(untitled)")}</button>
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
                    <button type="button" className="primary" disabled={locked} aria-busy={applying === i || undefined} onClick={() => decide(i, true)}>
                      {applying === i ? <><span className="spinner" aria-hidden /> {he ? "שומר…" : "Saving…"}</> : he ? "אישור" : "Approve"}
                    </button>
                    <button type="button" disabled={locked} onClick={() => decide(i, false)}>{he ? "לא עכשיו" : "Dismiss"}</button>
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
      </>}
      </div>
      <p role="status" className={note ? `chat-note${note.bad ? " bad" : ""}` : "sr"}>{note?.text}</p>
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
          <button type="submit" className="primary" disabled={locked || reading || (!draft.trim() && pending.length === 0)}>{he ? "שליחה" : "Send"}</button>
          <button type="button" disabled={busy || reading || pending.length >= MAX_IMAGES} aria-busy={reading || undefined} onClick={() => file.current?.click()}>
            {reading ? <><span className="spinner" aria-hidden /> {he ? "קורא…" : "Reading…"}</> : he ? "📷 צירוף צילום" : "📷 Attach screenshot"}
          </button>
        </div>
      </form>
    </>
  );
}
