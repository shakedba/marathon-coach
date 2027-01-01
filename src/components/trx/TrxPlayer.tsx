"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { logTrx } from "@/app/actions";
import { pick } from "@/lib/i18n";
import { clockSec, hasOwnDose, itemDose, logMinutes, minutesOf, parseItems, progressAt, STOP_REASON_LABEL, STOP_REASONS, TRX, timeline, totalSec, type Block, type Session, type Settings, type StopReason } from "@/lib/trx";
import type { Lang } from "@/lib/types";
import { useToast } from "../Toast";
import { ExerciseCard } from "./ExerciseCard";
import { TrxPush, type Links } from "./TrxPush";
import type { Replaces } from "./TrxApp";

let sharedAudio: AudioContext | null = null;

/** Call from the Start tap: iOS only allows sound and speech that begin in a user gesture. */
export function unlockAudio() {
  try {
    sharedAudio ??= new AudioContext();
    void sharedAudio.resume();
    if ("speechSynthesis" in window) speechSynthesis.speak(new SpeechSynthesisUtterance(""));
  } catch { /* no audio */ }
}

/** voice = beeps + spoken cues; beeps = beeps only; night = silent, vibration only, dark dimmed screen. */
export type SoundMode = "voice" | "beeps" | "night";
const MODE_KEY = "mc-trx-mode";
export const PROGRESS_KEY = "mc-trx-progress";

/** A workout in progress, kept so an accidental reload or a closed app can resume it. */
export interface Progress { session: Session; settings: Settings; i: number; leftMs: number; activeMs?: number; savedAt: number }

export function loadProgress(): Progress | null {
  try {
    const p = JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? "null") as (Progress & { session: { exercises?: unknown } }) | null;
    if (!p || Date.now() - p.savedAt > 3 * 3600_000) return null;
    const items = parseItems(p.session?.items ?? p.session?.exercises); // `exercises`: saved before 1 Jan 2027
    return items.length ? { ...p, session: { ...p.session, items } } : null;
  } catch { return null; }
}
export function clearProgress() {
  try { localStorage.removeItem(PROGRESS_KEY); } catch { /* ignore */ }
}

/** How far a workout got when it was ended early. */
export type Stopped = ReturnType<typeof progressAt>;

/**
 * Interval timer. Time is kept as an end timestamp, so a locked phone or a
 * throttled tab doesn't make it drift. Beeps for the last 3 s, a voice cue
 * for what comes next, a clear "round done" screen, and the screen stays on.
 */
export function TrxPlayer({ lang, session, settings, replaces, resume, today, links, onExit }: {
  lang: Lang; session: Session; settings: Settings; replaces: Replaces | null; today: string; links: Links;
  resume?: Pick<Progress, "i" | "leftMs" | "activeMs"> | null; onExit: () => void;
}) {
  const he = lang === "he";
  const L = (x: { en: string; he: string }) => pick(lang, x);
  const blocks = useMemo(() => timeline(session, settings), [session, settings]);
  const nItems = session.items.length;
  const startI = resume ? Math.min(resume.i, blocks.length - 1) : 0;
  const startMs = resume ? resume.leftMs : blocks[0].sec * 1000;
  // Time really spent, pauses out. A workout saved before it was counted starts from the estimate.
  const active = useRef(resume ? resume.activeMs ?? progressAt(blocks, startI, startMs).minutes * 60_000 : 0);
  const [i, setI] = useState(startI);
  const [left, setLeft] = useState(startMs);
  // A resumed workout starts paused, so it doesn't run off before you're back in position.
  const [paused, setPaused] = useState(!!resume);
  const [mode, setMode] = useState<SoundMode>("voice");
  const endsAt = useRef(performance.now() + startMs);
  const lastBeep = useRef(0);
  const doneAt = useRef(-Infinity); // the last "Done" tap
  // Ending early (18 Dec 2026): a native modal asks to save, keep going or leave; `stopped` shows the end screen.
  const dlg = useRef<HTMLDialogElement>(null);
  const resumeAfter = useRef(false);
  const [stopAt, setStopAt] = useState<Stopped | null>(null);
  const [stopped, setStopped] = useState<Stopped | null>(null);
  const done = i >= blocks.length;
  const b: Block | undefined = blocks[i];
  const loud = mode !== "night";
  const again = b?.kind === "rest" && blocks[i - 1]?.ex === b.ex; // the same exercise back to back
  const againText = b && TRX[b.ex].perSide
    ? (he ? "אותו תרגיל שוב, חוזרים לצד הראשון" : "Same exercise again, back to the first side")
    : (he ? "אותו תרגיל שוב, נשארים ברצועות" : "Same exercise again, stay in the straps");

  useEffect(() => {
    try { const m = localStorage.getItem(MODE_KEY); if (m === "voice" || m === "beeps" || m === "night") setMode(m); } catch { /* ignore */ }
  }, []);
  const cycleMode = () => {
    const n: SoundMode = mode === "voice" ? "beeps" : mode === "beeps" ? "night" : "voice";
    setMode(n);
    if (n !== "voice") { try { speechSynthesis.cancel(); } catch { /* ignore */ } }
    try { localStorage.setItem(MODE_KEY, n); } catch { /* ignore */ }
  };

  // ---- sound / voice / vibration ----
  const beep = useCallback((freq: number, ms: number) => {
    if (!loud) return;
    try {
      const ctx = (sharedAudio ??= new AudioContext());
      if (ctx.state === "suspended") void ctx.resume();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.25, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + ms / 1000);
    } catch { /* no audio */ }
  }, [loud]);
  const say = useCallback((text: string) => {
    if (mode !== "voice" || !("speechSynthesis" in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = he ? "he-IL" : "en-US";
      speechSynthesis.speak(u);
    } catch { /* no voice */ }
  }, [mode, he]);
  const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* ignore */ } };

  // Any later tap (pause, skip) also re-unlocks audio if the phone suspended it.
  useEffect(() => {
    window.addEventListener("pointerdown", unlockAudio);
    return () => window.removeEventListener("pointerdown", unlockAudio);
  }, []);

  // ---- keep the screen on ----
  useEffect(() => {
    if (done || paused || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const get = async () => { try { if (!document.hidden) lock = await navigator.wakeLock.request("screen"); } catch { /* denied */ } };
    void get();
    document.addEventListener("visibilitychange", get);
    return () => { document.removeEventListener("visibilitychange", get); void lock?.release().catch(() => {}); };
  }, [done, paused]);

  // ---- announce each block ----
  const first = useRef(true);
  useEffect(() => {
    if (first.current && resume) { first.current = false; return; } // no cue on a resumed, paused screen
    first.current = false;
    if (!b) {
      beep(880, 600);
      buzz([300, 120, 300]);
      say(he ? "כל הכבוד, סיימת את האימון" : "Well done, workout finished");
      return;
    }
    const name = L(TRX[b.ex].name);
    if (b.kind === "work") {
      beep(1320, 350);
      buzz(200);
      const newRound = b.round > 1 && blocks[i - 1]?.kind === "round-rest";
      if (b.side === 2) say(he ? "צד שני" : "Other side");
      else say((newRound ? (he ? `סבב ${b.round}. ` : `Round ${b.round}. `) : "") + name + (b.reps ? `. ${itemDose(session.items[b.item], lang)}` : ""));
    } else if (b.kind === "switch") {
      buzz(150);
      say(he ? "מחליפים צד" : "Switch sides");
    } else if (b.kind === "round-rest") {
      beep(660, 180);
      setTimeout(() => beep(990, 300), 220);
      buzz([200, 100, 200, 100, 200]);
      const doneR = b.round - 1;
      say(he ? `סבב ${doneR} הושלם. מנוחה. הבא: ${name}` : `Round ${doneR} done. Rest. Next: ${name}`);
    } else {
      buzz([100, 80, 100]);
      say(again ? `${he ? "מנוחה" : "Rest"}. ${againText}` : (he ? "מנוחה. הבא: " : "Rest. Next: ") + name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  // ---- clock ----
  const go = useCallback((to: number) => {
    const n = Math.max(0, Math.min(to, blocks.length));
    setI(n);
    const ms = blocks[n] ? clockSec(blocks[n]) * 1000 : 0;
    endsAt.current = performance.now() + ms;
    setLeft(ms);
    lastBeep.current = 0;
  }, [blocks]);

  const leftRef = useRef(left);
  leftRef.current = left;
  const reps = b?.reps;
  useEffect(() => {
    if (done || paused) return;
    const id = setInterval(() => {
      const ms = Math.max(0, endsAt.current - performance.now());
      active.current += Math.max(0, leftRef.current - ms);
      if (reps) { setLeft(ms); return; } // no countdown: waits for "Done"
      if (ms <= 0) { go(i + 1); return; }
      const s = Math.ceil(ms / 1000);
      if (s <= 3 && s !== lastBeep.current) {
        lastBeep.current = s;
        if (loud) beep(880, 120); else buzz(60);
      }
      setLeft(ms);
    }, 100);
    return () => clearInterval(id);
  }, [i, reps, done, paused, go, beep, loud]);

  // ---- save progress (resume after a reload or a closed app) ----
  useEffect(() => {
    if (done) { clearProgress(); return; }
    if (stopped) return; // the end screen clears it once saved; until then a reload can still offer to save it
    const save = () => {
      const leftMs = paused ? leftRef.current : Math.max(0, endsAt.current - performance.now());
      const p: Progress = { session, settings, i, leftMs, activeMs: active.current, savedAt: Date.now() };
      try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch { /* ignore */ }
    };
    save();
    const id = setInterval(save, 5000);
    document.addEventListener("visibilitychange", save);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", save); };
  }, [i, paused, done, stopped, session, settings]);

  const togglePause = () => {
    if (paused) endsAt.current = performance.now() + left;
    setPaused(!paused);
  };
  const addTime = (s: number) => {
    endsAt.current += s * 1000;
    setLeft((l) => l + s * 1000);
    lastBeep.current = 0;
  };
  const finishReps = () => {
    doneAt.current = performance.now();
    buzz(40);
    go(i + 1);
  };
  // ---- ending early ----
  const askStop = () => {
    const leftNow = paused ? left : Math.max(0, endsAt.current - performance.now());
    resumeAfter.current = !paused;
    if (!paused) { setLeft(leftNow); setPaused(true); }
    setStopAt(progressAt(blocks, i, leftNow, active.current));
    dlg.current?.showModal();
  };
  const onStopClose = () => {
    const d = dlg.current;
    if (!d) return;
    const v = d.returnValue;
    d.returnValue = ""; // Esc / back set no value: that means keep going
    if (v === "save" && stopAt && stopAt.pct > 0) { setStopped(stopAt); return; }
    if (v === "leave") { clearProgress(); onExit(); return; }
    if (resumeAfter.current) { endsAt.current = performance.now() + left; setPaused(false); }
  };

  // ---- progress numbers ----
  const total = totalSec(blocks);
  const elapsed = blocks.slice(0, i).reduce((a, x) => a + x.sec, 0) + (b ? Math.min(b.sec, clockSec(b) - left / 1000) : 0);
  const pct = Math.min(100, (elapsed / total) * 100);
  const secLeft = Math.max(0, Math.ceil(left / 1000));
  const nextWork = blocks.slice(i + 1).find((x) => x.kind === "work");
  const modeLabel = mode === "voice" ? (he ? "🗣 קול" : "🗣 Voice") : mode === "beeps" ? (he ? "🔔 צפצופים" : "🔔 Beeps") : (he ? "🌙 שקט" : "🌙 Quiet");

  if (stopped) {
    return <Finished lang={lang} session={session} settings={settings} minutes={stopped.minutes} stopped={stopped} replaces={replaces} today={today} links={links} night={mode === "night"} onExit={() => { clearProgress(); onExit(); }} />;
  }
  if (done || !b) {
    return <Finished lang={lang} session={session} settings={settings} minutes={logMinutes(active.current)} replaces={replaces} today={today} links={links} night={mode === "night"} onExit={() => { clearProgress(); onExit(); }} />;
  }

  const isRest = b.kind !== "work";
  const roundDone = b.kind === "round-rest";
  const label =
    paused ? (he ? "⏸ מושהה" : "⏸ Paused") :
    b.kind === "work" ? (he ? "עבודה" : "Work") :
    b.kind === "prep" ? (he ? "מתכוננים" : "Get ready") :
    b.kind === "switch" ? (he ? "מחליפים צד" : "Switch sides") :
    (he ? "מנוחה" : "Rest");
  const sideTxt = b.side ? (he ? (b.side === 1 ? "צד ראשון" : "צד שני") : (b.side === 1 ? "first side" : "other side")) : "";
  const toGo = session.rounds - b.round + 1;

  return (
    <div className={`trx trx-play k-${b.kind}${paused ? " paused" : ""}${mode === "night" ? " night" : ""}`}
      // A double tap on "Done" must not also skip the rest or pause.
      onClickCapture={(e) => { if (performance.now() - doneAt.current < 600) { e.stopPropagation(); e.preventDefault(); } }}>
      <div className="trx-bar" aria-hidden><span style={{ width: `${pct}%` }} /></div>
      <div className="spread trx-top">
        <button className="link" onClick={askStop}>{he ? "⏹ סיום" : "⏹ End"}</button>
        <RoundDots round={roundDone ? b.round - 1 : b.round} of={session.rounds} done={roundDone} he={he} />
        <button className="link trx-mode" onClick={cycleMode} aria-label={he ? `מצב שמע: ${modeLabel}` : `Sound mode: ${modeLabel}`}>{modeLabel}</button>
      </div>

      {roundDone ? (
        <div className="trx-round-done" role="status">
          <div className="trx-big">✅</div>
          <h2>{he ? `סבב ${b.round - 1} הושלם!` : `Round ${b.round - 1} done!`}</h2>
          <p className="muted">
            {he
              ? `${toGo === 1 ? "נשאר סבב אחרון" : `נשארו ${toGo} סבבים`}. לשתות, לנשום, לנער את הרגליים.`
              : `${toGo === 1 ? "One round left" : `${toGo} rounds left`}. Drink, breathe, shake out the legs.`}
          </p>
        </div>
      ) : (
        <div className="trx-phase">{label}{sideTxt && ` · ${sideTxt}`}</div>
      )}
      {b.reps
        ? <div className="trx-clock reps">{itemDose(session.items[b.item], lang)}</div>
        : <div className="trx-clock" role="timer" aria-live="off">{secLeft}</div>}
      <div className="trx-name">
        {roundDone ? (he ? `סבב ${b.round} מתחיל ב: ` : `Round ${b.round} starts with: `) : isRest && b.kind !== "switch" ? (he ? "הבא: " : "Next: ") : ""}
        <bdi>{L(TRX[b.ex].name)}</bdi>
        <span className="muted trx-pos"> · <bdi>{b.item + 1}/{nItems}</bdi></span>
      </div>
      {again && <p className="muted" style={{ textAlign: "center", margin: "0 0 8px" }}>{againText}</p>}
      {isRest && (
        <div className="row" style={{ justifyContent: "center", marginBottom: 8 }}>
          <button onClick={() => addTime(15)}>+15 {he ? "שנ'" : "s"}</button>
          <button onClick={() => go(i + 1)}>{he ? "דלג על המנוחה" : "Skip rest"}</button>
        </div>
      )}

      <ExerciseCard key={b.ex} id={b.ex} lang={lang} paused={paused} />

      {b.kind === "work" && nextWork && (nextWork.item !== b.item || nextWork.round !== b.round) && (
        <p className="muted" style={{ textAlign: "center" }}>
          {nextWork.round !== b.round ? (he ? "אחרי זה: סוף הסבב" : "Then: end of the round") : <>{he ? "אחרי זה: " : "Then: "}{nextWork.ex === b.ex ? (he ? "אותו תרגיל שוב" : "the same again") : L(TRX[nextWork.ex].name)}</>}
        </p>
      )}
      {b.kind === "work" && !nextWork && <p className="muted" style={{ textAlign: "center" }}>{he ? "התרגיל האחרון!" : "Last one!"}</p>}

      <div className="trx-ctrl">
        {b.reps && !paused && (
          <button className="primary trx-done" onClick={finishReps}>
            ✓ {b.side === 1 ? (he ? "סיימתי צד ראשון" : "Done, first side") : b.side === 2 ? (he ? "סיימתי צד שני" : "Done, other side") : (he ? "סיימתי" : "Done")}
          </button>
        )}
        {paused && (
          <button className="trx-end" onClick={askStop}>
            ⏹ {progressAt(blocks, i, left).pct > 0 ? (he ? "לסיים כאן ולשמור את מה שעשיתי" : "End here and save what I did") : (he ? "לסיים את האימון" : "End the workout")}
          </button>
        )}
        <button onClick={() => go(i - 1)} disabled={i === 0} aria-label={he ? "הקודם" : "Previous"}>{he ? "⏭" : "⏮"}</button>
        <button className={b.reps && !paused ? "" : "primary"} onClick={togglePause}>{paused ? (he ? "▶ המשך" : "▶ Resume") : (he ? "⏸ השהה" : "⏸ Pause")}</button>
        <button onClick={() => go(i + 1)} aria-label={he ? "הבא" : "Next"}>{he ? "⏮" : "⏭"}</button>
      </div>

      <dialog ref={dlg} className="trx-dlg" aria-labelledby="trx-stop-title" onClose={onStopClose}>
        <h1 id="trx-stop-title">{he ? "לסיים את האימון כאן?" : "End the workout here?"}</h1>
        {stopAt && stopAt.pct > 0 ? (
          <>
            <p>
              {he
                ? <>עשית <b>{minutesOf(stopAt.minutes, stopAt.plannedMinutes, lang)} דק'</b> · סבב {stopAt.round} מתוך {session.rounds}</>
                : <>You did <b>{minutesOf(stopAt.minutes, stopAt.plannedMinutes, lang)} min</b> · round {stopAt.round} of {session.rounds}</>}
            </p>
            {replaces && (
              <p className="muted">
                {he
                  ? `אימון הכוח ${replaces.today ? "של היום" : `של ${replaces.date.slice(8)}/${replaces.date.slice(5, 7)}`} יסומן "בוצע חלקית".`
                  : `${replaces.today ? "Today's" : `The ${replaces.date}`} strength session will be marked partly done.`}
              </p>
            )}
          </>
        ) : (
          <p className="muted">{he ? "עוד לא התחלת תרגיל, אז אין מה לשמור." : "No exercise done yet, so there's nothing to save."}</p>
        )}
        <form method="dialog" className="trx-dlg-actions">
          {stopAt && stopAt.pct > 0 && <button value="save" className="primary">{he ? "סיים ושמור" : "End and save"}</button>}
          <button value="continue">{he ? "המשך באימון" : "Keep going"}</button>
          <button value="leave" className="trx-dlg-leave">{he ? "צא בלי לשמור" : "Leave without saving"}</button>
        </form>
      </dialog>
    </div>
  );
}

function RoundDots({ round, of, done, he }: { round: number; of: number; done: boolean; he: boolean }) {
  if (of > 5) return <b>{he ? "סבב " : "Round "}<bdi>{round}/{of}</bdi></b>;
  return (
    <span className="trx-dots" role="img" aria-label={he ? `סבב ${round} מתוך ${of}` : `Round ${round} of ${of}`}>
      {Array.from({ length: of }, (_, k) => (
        <span key={k} className={k + 1 < round || (done && k + 1 === round) ? "full" : k + 1 === round ? "now" : ""} />
      ))}
    </span>
  );
}

/**
 * End screen: rate the session (RPE 1-10) and save it to the log; marks the planned strength session it was for.
 * `stopped`: ended early, saved with how far it got (and an optional reason) and marked partly done.
 * `endedAt`: when it ended (a workout saved later from the "unfinished" card), default now.
 */
export function Finished({ lang, session, settings, minutes, stopped, endedAt, replaces, today, links, night, onExit }: {
  lang: Lang; session: Session; settings: Settings; minutes: number; stopped?: Stopped | null; endedAt?: number;
  replaces: Replaces | null; today: string; links: Links; night: boolean; onExit: () => void;
}) {
  // Local wall-clock start of the workout (end minus its length), as the device shows it.
  const [startLocal] = useState(() => new Date((endedAt ?? Date.now()) - minutes * 60_000).toLocaleString("sv-SE").replace(" ", "T").slice(0, 19));
  const [shownAt] = useState(() => performance.now());
  const [reason, setReason] = useState<StopReason | null>(null);
  const [logId, setLogId] = useState<number | null>(null);
  const he = lang === "he";
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<number | "none" | null>(null);
  const [saved, setSaved] = useState(false);
  const save = async (rpe: number | null) => {
    setBusy(rpe ?? "none");
    const r = await logTrx({
      date: replaces?.date ?? today, session: session.id, exercises: session.items.length, rounds: session.rounds,
      work: settings.work, rest: settings.rest, minutes, rpe, markStrength: !!replaces,
      startLocal, exIds: session.items.map((x) => x.ex),
      workout: session.id === "custom" ? { name: pick(lang, session.name), items: session.items } : undefined,
      stopped: stopped ? { pct: stopped.pct, round: stopped.round, plannedMinutes: stopped.plannedMinutes, reason } : undefined,
    }).catch(() => ({ ok: false as const, id: undefined }));
    setBusy(null);
    if (!r.ok) { toast("error", he ? "לא נשמר. נסה שוב." : "Not saved. Try again."); return; }
    setSaved(true);
    if (r.id) setLogId(r.id);
    clearProgress();
    const marked = stopped ? (he ? "סומן כבוצע חלקית" : "marked partly done") : (he ? "סומן כבוצע" : "marked done");
    toast("success", replaces ? (he ? `נשמר, ו"\u2067${replaces.title}\u2069" ${marked}` : `Saved, "\u2066${replaces.title}\u2069" ${marked}`) : (he ? "האימון נשמר ביומן" : "Workout saved"));
  };
  return (
    <div className={`trx trx-play done${night ? " night" : ""}`}
      // The second tap of a double "Done" must not leave without saving.
      onClickCapture={(e) => { if (performance.now() - shownAt < 600) { e.stopPropagation(); e.preventDefault(); } }}>
      {stopped ? (
        <>
          <div className="trx-big" aria-hidden>◐</div>
          <h1>{he ? "עצרת באמצע. גם זה נחשב." : "Stopped early. It still counts."}</h1>
          <p>{he ? `סבב ${stopped.round} מתוך ${session.rounds} · ${minutesOf(stopped.minutes, stopped.plannedMinutes, lang)} דק'` : `Round ${stopped.round} of ${session.rounds} · ${minutesOf(stopped.minutes, stopped.plannedMinutes, lang)} min`}</p>
        </>
      ) : (
        <>
          <div className="trx-big">🎉</div>
          <h1>{he ? "סיימת!" : "Done!"}</h1>
          <p>{he ? `${session.rounds === 1 ? "סבב אחד" : `${session.rounds} סבבים`}, ${session.items.length} תרגילים, ${minutes} דק'.` : `${session.rounds} round${session.rounds === 1 ? "" : "s"}, ${session.items.length} exercises, ${minutes} min.`}</p>
        </>
      )}
      {!saved ? (
        <div className="card trx-rpe">
          {stopped && (
            <>
              <b>{he ? "למה עצרת? " : "Why did you stop? "}<span className="muted">{he ? "(לא חובה)" : "(optional)"}</span></b>
              <div className="trx-reasons" role="group" aria-label={he ? "למה עצרת" : "Why you stopped"}>
                {STOP_REASONS.map((r) => (
                  <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(reason === r ? null : r)}>{pick(lang, STOP_REASON_LABEL[r])}</button>
                ))}
              </div>
              {reason === "pain" && <p className="muted" style={{ margin: "0 0 10px" }}>{he ? "באימון הכוח הבא בימים הקרובים יוצע לשמור את הרגליים בחוץ." : "The next strength session in the coming days will suggest keeping the legs out."}</p>}
            </>
          )}
          <b>{he ? "כמה קשה היה?" : "How hard was it?"}</b>
          <p className="muted" style={{ margin: "2px 0 8px" }}>{he ? "1 קל מאוד · 5 בינוני · 10 מקסימלי. לחיצה על מספר שומרת" : "1 very easy · 5 moderate · 10 max. Tapping a number saves"}{hasOwnDose(session.items) ? "." : he ? ", והדירוג מכוונן את זמן העבודה באימון הבא." : "; it tunes the work time next time."}</p>
          <div className="chips five" role="group" aria-label={he ? "דירוג מאמץ" : "Effort rating"}>
            {Array.from({ length: 10 }, (_, k) => k + 1).map((n) => (
              <button key={n} disabled={busy !== null} aria-busy={busy === n || undefined} onClick={() => save(n)}>{n}</button>
            ))}
          </div>
          <button className="link" disabled={busy !== null} onClick={() => save(null)} style={{ marginTop: 6 }}>
            {replaces
              ? (he ? `שמור בלי דירוג · יסומן "${stopped ? "בוצע חלקית" : "בוצע"}"` : `Save without rating · marked "${stopped ? "partly done" : "done"}"`)
              : (he ? "שמור בלי דירוג" : "Save without rating")}
          </button>
        </div>
      ) : (
        <>
          <p className="muted">{he ? "נשמר. עכשיו 5 דקות גמישות." : "Saved. Now 5 min of mobility."}</p>
          {logId && (links.garmin || links.strava !== "none") && (
            <div className="card" style={{ textAlign: "start", maxWidth: 460, margin: "0 auto 12px" }}>
              <TrxPush lang={lang} links={links} defaultStart={startLocal}
                log={{ id: logId, date: replaces?.date ?? today, session: session.id, exercises: session.items.length, rounds: session.rounds, work: settings.work, rest: settings.rest, minutes, rpe: null, startLocal: (replaces?.date ?? today) === startLocal.slice(0, 10) ? startLocal : null, stopped: stopped ? { pct: stopped.pct, round: stopped.round, plannedMinutes: stopped.plannedMinutes, reason } : null }} />
            </div>
          )}
        </>
      )}
      <button className={saved ? "primary" : ""} onClick={() => { if (saved && replaces) { router.push(`/day/${replaces.date}`); return; } if (saved) router.refresh(); onExit(); }}>{he ? (saved ? "חזרה" : "יציאה בלי לשמור") : (saved ? "Back" : "Leave without saving")}</button>
    </div>
  );
}
