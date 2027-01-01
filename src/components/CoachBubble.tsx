"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { Lang } from "@/lib/types";
import type { ChatState, CoachChat } from "./CoachChat";

/**
 * The coach, one tap away on every signed-in page: a round button that opens the chat in a sheet.
 * The chat loads on the first opening and then stays mounted, also when moving between pages.
 */
export function CoachBubble({ lang }: { lang: Lang }) {
  const he = lang === "he";
  const path = usePathname();
  const dlg = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [bar, setBar] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  // Its code comes with the first opening. Not React.lazy: a failed download would take the whole page down.
  const [chat, setChat] = useState<{ View: typeof CoachChat } | "failed" | null>(null);
  const [state, setState] = useState<ChatState>(null);

  useEffect(() => {
    dlg.current?.close();
  }, [path]);

  // The sheet follows the part of the screen the keyboard leaves free (not while zoomed in).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const fit = () => {
      if (vv.scale > 1.01) return;
      dlg.current?.style.setProperty("--vvh", `${vv.height}px`);
      dlg.current?.style.setProperty("--vvt", `${vv.offsetTop}px`);
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, [open]);

  if (path === "/login") return null;

  const load = () => import("./CoachChat").then((m) => setChat({ View: m.CoachChat }));
  const again = () => {
    setChat(null);
    // Still failing with a connection: a page left open since before an update. Without one, a reload would lose the page.
    load().catch(() => (navigator.onLine ? location.reload() : setChat("failed")));
  };
  const show = () => {
    if (!chat) load().catch(() => setChat("failed"));
    setOpen(true);
    if (state !== "busy") setState(null);
    dlg.current?.showModal();
    title.current?.focus();
  };
  const label = state === "busy" ? (he ? "המאמן עונה" : "The coach is answering")
    : state === "answer" ? (he ? "המאמן, תשובה חדשה" : "Coach, new answer")
    : state === "failed" ? (he ? "המאמן, הפעולה נכשלה" : "Coach, something failed")
    : he ? "לפתוח את המאמן" : "Open the coach";

  return (
    <>
      <button type="button" className="coach-fab" aria-label={label} aria-haspopup="dialog" onClick={show}>
        {state === "busy" ? <span className="spinner" aria-hidden /> : <span aria-hidden>💬</span>}
        {(state === "answer" || state === "failed") && <span className={`coach-dot ${state}`} aria-hidden>{state === "failed" && "!"}</span>}
      </button>
      <span className="sr" role="status">{state === "answer" ? (he ? "התקבלה תשובה מהמאמן" : "The coach answered") : state === "failed" ? label : ""}</span>
      <dialog
        ref={dlg}
        className="coach-dlg"
        aria-labelledby="coach-title"
        {...{ closedby: "any" }}
        onClose={() => setOpen(false)}
        onClick={(e) => {
          // Browsers without closedby: a click on the backdrop lands on the dialog, outside its box.
          if (e.target !== e.currentTarget || "closedBy" in HTMLDialogElement.prototype) return;
          const r = e.currentTarget.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.currentTarget.close();
        }}
      >
        <header className="coach-head">
          <h1 id="coach-title" ref={title} tabIndex={-1}>{he ? "המאמן" : "Coach"}</h1>
          <span ref={setBar} />
          <button type="button" onClick={() => dlg.current?.close()}>{he ? "סגירה" : "Close"}</button>
        </header>
        {chat === "failed" ? <p>{he ? "השיחה לא נטענה." : "The chat didn't load."} <button type="button" onClick={again}>{he ? "נסה שוב" : "Try again"}</button></p>
          : chat ? <chat.View lang={lang} open={open} bar={bar} onState={(s) => setState(s !== "busy" && dlg.current?.open ? null : s)} />
          : <p className="muted"><span className="spinner" aria-hidden /> {he ? "טוען את השיחה…" : "Loading the chat…"}</p>}
      </dialog>
    </>
  );
}
