"use client";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { Lang } from "@/lib/types";
import type { ChatState } from "./CoachChat";

const CoachChat = lazy(() => import("./CoachChat").then((m) => ({ default: m.CoachChat })));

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
  const [used, setUsed] = useState(false);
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

  const show = () => {
    setUsed(true);
    setOpen(true);
    if (state !== "busy") setState(null);
    dlg.current?.showModal();
    title.current?.focus();
  };
  const label = state === "busy" ? (he ? "המאמן עונה" : "The coach is answering")
    : state === "answer" ? (he ? "המאמן, תשובה חדשה" : "Coach, new answer")
    : state === "failed" ? (he ? "המאמן, השליחה נכשלה" : "Coach, sending failed")
    : he ? "לפתוח את המאמן" : "Open the coach";

  return (
    <>
      <button type="button" className="coach-fab" aria-label={label} aria-haspopup="dialog" onClick={show}>
        {state === "busy" ? <span className="spinner" aria-hidden /> : <span aria-hidden>💬</span>}
        {(state === "answer" || state === "failed") && <span className={`coach-dot ${state}`} aria-hidden />}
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
        {used && (
          <Suspense fallback={<p className="muted"><span className="spinner" aria-hidden /> {he ? "טוען את השיחה…" : "Loading the chat…"}</p>}>
            <CoachChat lang={lang} open={open} bar={bar} onState={(s) => setState(s !== "busy" && dlg.current?.open ? null : s)} />
          </Suspense>
        )}
      </dialog>
    </>
  );
}
