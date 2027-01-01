"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { pick } from "@/lib/i18n";
import { saveTrxCustom } from "@/app/actions";
import { DEFAULTS, hasOwnDose, legSets, LIMITS, logName, noLegs, parseItems, roundsCap, SESSIONS, TRX, WORK_STEPS, customSession, progressAt, suggestWork, timeline, totalSec, type Advice, type Area, type LoggedTrx, type Session, type Settings } from "@/lib/trx";
import { weekday } from "@/lib/dates";
import { DOW } from "@/lib/i18n";
import type { Caution } from "@/lib/extras";
import type { Lang, Text } from "@/lib/types";
import { TrxFigure } from "./TrxFigure";
import { ExerciseCard } from "./ExerciseCard";
import { TrxPush, type Links } from "./TrxPush";
import { Finished, TrxPlayer, clearProgress, loadProgress, unlockAudio, type Progress, type Stopped } from "./TrxPlayer";

const KEY = "mc-trx-settings";
const CUSTOM_KEY = "mc-trx-custom";
const AREA: Record<string, Text> = {
  legs: { en: "Legs", he: "רגליים" },
  upper: { en: "Upper body", he: "פלג גוף עליון" },
  core: { en: "Core", he: "ליבה" },
};

type View =
  | { v: "home" }
  | { v: "ex"; id: string }
  | { v: "play"; session: Session; settings: Settings; resume?: Pick<Progress, "i" | "leftMs" | "activeMs"> }
  | { v: "finish"; session: Session; settings: Settings; stopped: Stopped; endedAt: number };

/** The planned strength session this workout is for (TRX is the default from 18 Dec 2026); `pre`: done before it. */
export interface Replaces { date: string; title: string; today: boolean; pre?: string | null }

export function TrxApp({ lang, advice, week, initial, replaces, today, account, links, caution, noLegs: niggle, date, legs }: {
  lang: Lang; advice: Advice; week: { date: string; title: string; minutes: number }[]; initial: { session: Session["id"]; rounds: number } | null; replaces: Replaces | null;
  today: string; account: { custom: string[] | null; logs: LoggedTrx[] }; links: Links; caution: Caution | null; noLegs: boolean;
  /** The day the workout is for, and the most leg sets recommended on it. */
  date: string; legs: { max: number; why: Text } | null;
}) {
  const [openPush, setOpenPush] = useState<number | null>(null);
  const he = lang === "he";
  const L = (x: Text) => pick(lang, x);
  const [view, setView] = useState<View>({ v: "home" });
  const [set, setSet] = useState<Settings>({ ...DEFAULTS, rounds: initial?.rounds ?? (advice.rounds || 2) });
  const [sessionId, setSessionId] = useState<Session["id"]>(initial?.session ?? advice.session ?? "full");

  const [custom, setCustom] = useState<string[]>([]);
  const [paused, setPausedRun] = useState<Progress | null>(null);

  // Remembered work/rest choice, own workout and an unfinished run (per browser; best effort).
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
      if (saved && typeof saved.work === "number" && typeof saved.rest === "number") setSet((s) => ({ ...s, work: saved.work, rest: saved.rest }));
      // The account copy wins; the device copy covers a database hiccup.
      setCustom(parseItems(account.custom ?? JSON.parse(localStorage.getItem(CUSTOM_KEY) ?? "[]")).map((x) => x.ex));
    } catch { /* storage unavailable */ }
    setPausedRun(loadProgress());
  }, []);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saveCustom = (ids: string[]) => {
    setCustom(ids);
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(ids)); } catch { /* ignore */ }
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => { saveTrxCustom(ids).catch(() => { /* kept on the device */ }); }, 700);
  };
  const suggestion = suggestWork(account.logs, set.work, today);
  const update = (p: Partial<Settings>) => {
    setSet((s) => {
      const n = { ...s, ...p };
      try { localStorage.setItem(KEY, JSON.stringify({ work: n.work, rest: n.rest })); } catch { /* ignore */ }
      return n;
    });
  };

  const sessions = [...SESSIONS.map((s) => (niggle && s.id === "upper" ? noLegs(s) : s)), customSession(custom)];
  const session = sessions.find((s) => s.id === sessionId)!;
  const usual = (s: Session) => (s.id === initial?.session ? initial.rounds : s.id === advice.session ? advice.rounds : s.rounds);
  const cap = roundsCap(date, session, usual(session), account.logs, lang);
  const roundsHint = !advice.session ? null
    : cap !== null ? (set.rounds > cap ? { en: "From 1 February no rounds are added, until after the marathon.", he: "מ-1 בפברואר לא מוסיפים סבבים, עד אחרי המרתון." } : null)
    : set.rounds > 3 ? { en: "Over 3 rounds: add one a week, not all at once.", he: "מעל 3 סבבים: להוסיף סבב אחד בשבוע, לא בבת אחת." } : null;
  const legLoad = session.id === "custom" ? legSets(session.items, set.rounds) : 0;
  const minutes = useMemo(() => Math.round(totalSec(timeline(session, set)) / 60), [session, set]);
  // How far an unfinished workout got (it can be saved as partly done instead of resumed).
  const pausedAt = useMemo(() => (paused ? progressAt(timeline(paused.session, paused.settings), paused.i, paused.leftMs, paused.activeMs) : null), [paused]);

  if (view.v === "play") {
    return <TrxPlayer lang={lang} session={view.session} settings={view.settings} resume={view.resume} replaces={replaces} today={today} links={links}
      onExit={() => { setPausedRun(null); setView({ v: "home" }); }} />;
  }

  if (view.v === "finish") {
    return <Finished lang={lang} session={view.session} settings={view.settings} minutes={view.stopped.minutes} stopped={view.stopped} endedAt={view.endedAt}
      replaces={replaces} today={today} links={links} night={false} onExit={() => { clearProgress(); setPausedRun(null); setView({ v: "home" }); }} />;
  }

  if (view.v === "ex") {
    const e = TRX[view.id];
    return (
      <div className="trx">
        <div className="trx-top">
          <button className="link" onClick={() => setView({ v: "home" })}>{he ? "› חזרה" : "‹ Back"}</button>
        </div>
        <h1>{L(e.name)}</h1>
        <ExerciseCard id={view.id} lang={lang} full />
      </div>
    );
  }

  return (
    <div className="trx">
      <div className="trx-top">
        <Link href="/more" className="link">{he ? "› מאמן מרתון" : "‹ Marathon Coach"}</Link>
      </div>
      <h1>TRX</h1>
      {!advice.session && <div className="banner">{L(advice.why)}</div>}
      {/* "Core and upper body only" would read as a go-ahead when there should be no strength at all. */}
      {caution && (advice.session || !caution.legs) && <div className="banner">{L(caution)}</div>}

      {paused && (
        <div className="card trx-replaces">
          <b>{he ? "יש אימון שלא הסתיים" : "Unfinished workout"}</b>
          <p className="muted" style={{ margin: "4px 0 8px" }}>
            {L(paused.session.name)} · {he ? "סבב" : "round"} {timeline(paused.session, paused.settings)[paused.i]?.round ?? 1}/{paused.settings.rounds}
          </p>
          <div className="row">
            <button className="primary" onClick={() => { unlockAudio(); setView({ v: "play", session: paused.session, settings: paused.settings, resume: paused }); }}>▶ {he ? "המשך מאיפה שעצרתי" : "Resume"}</button>
            {pausedAt && pausedAt.pct > 0 && (
              <button onClick={() => setView({ v: "finish", session: paused.session, settings: paused.settings, stopped: pausedAt, endedAt: paused.savedAt })}>{he ? "שמור מה שעשיתי" : "Save what I did"}</button>
            )}
            <button onClick={() => { clearProgress(); setPausedRun(null); }}>{he ? "בטל" : "Discard"}</button>
          </div>
        </div>
      )}

      {replaces && (
        <div className="card trx-replaces">
          <div className="muted">
            {replaces.today
              ? (he ? "אימון הכוח של היום" : "Today's strength")
              : (he ? `אימון הכוח של ${DOW[lang][weekday(replaces.date)]} ${replaces.date.slice(8)}/${replaces.date.slice(5, 7)}` : `Strength on ${DOW[lang][weekday(replaces.date)]} ${replaces.date}`)}
          </div>
          <b><bdi dir={he ? "rtl" : "ltr"}>{replaces.title}</bdi></b>
          {replaces.pre && <p style={{ margin: "4px 0 0" }}><b>{he ? "לפני ה-TRX: " : "Before the TRX: "}</b>{replaces.pre}</p>}
          <p className="muted" style={{ margin: "4px 0 0" }}>{he ? "בסוף האימון הוא יסומן כבוצע (או כבוצע חלקית, אם תעצור באמצע)." : "At the end it's marked done (or partly done, if you stop early)."}</p>
        </div>
      )}
      <div className="card">
        <b>{he ? "השבוע" : "This week"}</b>
        {week.length ? (
          <>
            {/* The plan itself, so this card never disagrees with the day cards. */}
            <ul className="trx-week">
              {week.map((w) => (
                <li key={w.date}>
                  <span className="muted">{DOW[lang][weekday(w.date)]} {w.date.slice(8)}/{w.date.slice(5, 7)}</span>{" "}
                  <bdi dir={he ? "rtl" : "ltr"}>{w.title}</bdi> · {w.minutes} {he ? "דק'" : "min"}
                </li>
              ))}
            </ul>
            <p className="muted" style={{ margin: "4px 0 0" }}>
              {he ? "זה אימון הכוח שבתוכנית, לא תוספת לו. לסיים בתחושה שיכולת עוד." : "This is the planned strength session, not an extra. Finish feeling you could do more."}
            </p>
          </>
        ) : (
          <>
            <p style={{ margin: "4px 0 0" }}>
              {advice.session
                ? (he ? `${advice.perWeek === 1 ? "פעם אחת" : `${advice.perWeek} פעמים`}: ${L(SESSIONS.find((s) => s.id === advice.session)!.name)}, ${advice.rounds} סבבים.` : `${advice.perWeek}× ${L(SESSIONS.find((s) => s.id === advice.session)!.name)}, ${advice.rounds} rounds.`)
                : (he ? "בלי TRX השבוע." : "No TRX this week.")}
            </p>
            {advice.session && <p className="muted" style={{ margin: "4px 0 0" }}>{L(advice.why)}</p>}
          </>
        )}
      </div>

      <h2>{he ? "אימון" : "Workout"}</h2>
      <div className="trx-seg" role="radiogroup" aria-label={he ? "סוג אימון" : "Session"}>
        {sessions.map((s) => (
          <button key={s.id} role="radio" aria-checked={s.id === sessionId} className={s.id === sessionId ? "on" : ""} onClick={() => { setSessionId(s.id); update({ rounds: usual(s) }); }}>
            {L(s.short)}
          </button>
        ))}
      </div>
      <p className="muted"><b>{L(session.name)}.</b> {L(session.sub)}</p>
      {sessionId === "custom" && <CustomEditor lang={lang} ids={custom} onChange={saveCustom} onOpen={(id) => setView({ v: "ex", id })} />}

      <div className="card">
        <Rounds he={he} value={set.rounds} hint={roundsHint && L(roundsHint)} onChange={(rounds) => update({ rounds })} />
        <p role="status" style={{ margin: 0 }}>
          {legs && legLoad > legs.max && <>⚠️ {he ? `עומס רגליים ${legLoad} (תרגילי רגליים × סבבים).` : `Leg load ${legLoad} (leg exercises × rounds).`} {L(legs.why)}</>}
        </p>
        <Stepper label={he ? "עבודה (שנ')" : "Work (s)"} value={set.work} options={[...WORK_STEPS]} onChange={(work) => update({ work })} />
        {suggestion && (
          <div className={`trx-suggest ${suggestion.dir}`}>
            <span>{suggestion.dir === "up" ? "📈 " : "📉 "}{L(suggestion.why)}</span>
            <button onClick={() => update({ work: suggestion.work })}>{he ? `עבור ל-${suggestion.work}` : `Use ${suggestion.work} s`}</button>
          </div>
        )}
        <Stepper label={he ? "מנוחה (שנ')" : "Rest (s)"} value={set.rest} options={[15, 20, 30]} onChange={(rest) => update({ rest })} />
        <p className="muted" style={{ margin: "8px 0 0" }}>
          {he ? `כ-${minutes} דקות. תרגיל לכל צד: ${Math.max(20, set.work - 10)} שנ' לכל צד.` : `About ${minutes} min. One-side exercises: ${Math.max(20, set.work - 10)} s per side.`}
        </p>
        {minutes > LIMITS.minutes && <p role="alert" style={{ margin: "8px 0 0", color: "var(--bad)" }}>{he ? "יותר מ-3 שעות: להפחית סבבים." : "Over 3 hours: take off some rounds."}</p>}
        <p style={{ margin: "10px 0 0" }}>⚠️ {he ? "לבדוק שהעוגן יציב והאבזמים נעולים. לעצור אם כואב." : "Check that the anchor is firm and the buckles are locked. Stop if it hurts."}</p>
        <details className="sub">
          <summary>{he ? "חימום וכניסה לעריסות" : "Warm-up and foot cradles"}</summary>
          <p className="muted" style={{ margin: "4px 0 0" }}>{he ? "לא ישר אחרי ריצה? 3-5 דקות קודם: סקוואט קל, כפיפות מהאגן וחתירה קלה." : "Not straight after a run? 3-5 min first: easy squats, hip hinges and light rows."}</p>
          <p className="muted" style={{ margin: "4px 0 0" }}>{he ? "לעריסות נכנסים בישיבה או בכריעה. ביציאה: קודם ברכיים לרצפה, ואז מוציאים את הרגליים." : "Sit or kneel to get into the cradles. Getting out: knees down first, then take the feet out."}</p>
        </details>
        <button className="primary trx-go" disabled={!session.items.length || minutes > LIMITS.minutes} onClick={() => { unlockAudio(); clearProgress(); setPausedRun(null); setView({ v: "play", session: { ...session, rounds: set.rounds }, settings: set }); }}>
          ▶ {session.items.length ? (he ? "התחל אימון" : "Start workout") : (he ? "בחר לפחות תרגיל אחד" : "Pick at least one exercise")}
        </button>
      </div>

      {account.logs.length > 0 && (
        <>
          <h2>{he ? "אימונים אחרונים" : "Recent workouts"}</h2>
          <ul className="trx-hist card">
            {account.logs.slice(0, 5).map((l) => (
              <li key={l.id ?? l.date + l.session + l.minutes}>
                <div className="spread">
                  <span><bdi className="ltr">{l.date.slice(8)}/{l.date.slice(5, 7)}</bdi> · {logName(l, lang)}</span>
                  <span className="muted"><bdi>{l.rounds}×{l.exercises}</bdi> · {hasOwnDose(l.workout?.items ?? []) ? "" : `${l.work}${he ? "ש'" : "s"} · `}{l.minutes} {he ? "דק'" : "min"}{l.rpe ? ` · RPE ${l.rpe}` : ""}{l.stopped ? (he ? ` · נעצר ב-${l.stopped.pct}%` : ` · stopped at ${l.stopped.pct}%`) : ""}</span>
                </div>
                <div className="spread" style={{ marginTop: 2 }}>
                  <span className="muted" style={{ fontSize: ".85rem" }}>
                    {l.garminId ? "✓ Garmin " : ""}{l.stravaId ? "✓ Strava" : ""}
                  </span>
                  {l.id && (links.garmin || links.strava !== "none") && (!l.garminId || (links.strava === "write" && !l.stravaId)) && (
                    <button className="link" onClick={() => setOpenPush(openPush === l.id ? null : l.id!)} aria-expanded={openPush === l.id}>
                      {he ? "שלח לגרמין / סטראבה" : "Send to Garmin / Strava"}
                    </button>
                  )}
                </div>
                {openPush === l.id && l.id && <TrxPush lang={lang} log={{ ...l, id: l.id }} links={links} />}
              </li>
            ))}
          </ul>
        </>
      )}

      {sessionId !== "custom" && <>
      <h2>{he ? "התרגילים באימון" : "Exercises in this workout"}</h2>
      <ul className="trx-list">
        {session.items.map(({ ex: id }, k) => (
          <li key={k}>
            <button onClick={() => setView({ v: "ex", id })}>
              <span className="trx-thumb"><TrxFigure rig={TRX[id].rig} playing={false} label={L(TRX[id].name)} /></span>
              <span className="tx">
                <b>{L(TRX[id].name)}</b>
                <span className="muted">{L(AREA[TRX[id].area])}{TRX[id].perSide ? (he ? " · לכל צד" : " · each side") : ""}{TRX[id].hold ? (he ? " · החזקה" : " · hold") : ""}</span>
              </span>
              <span className="chev" aria-hidden>›</span>
            </button>
          </li>
        ))}
      </ul>
      </>}
    </div>
  );
}

const AREAS: Area[] = ["legs", "upper", "core"];

/** Build your own workout from the whole library: add, remove and reorder. */
function CustomEditor({ lang, ids, onChange, onOpen }: { lang: Lang; ids: string[]; onChange: (ids: string[]) => void; onOpen: (id: string) => void }) {
  const he = lang === "he";
  const L = (x: Text) => pick(lang, x);
  const [status, setStatus] = useState("");
  const move = (k: number, d: -1 | 1) => {
    const n = [...ids];
    [n[k], n[k + d]] = [n[k + d], n[k]];
    onChange(n);
    setStatus(he ? `${L(TRX[ids[k]].name)}: מקום ${k + d + 1} מתוך ${ids.length}` : `${L(TRX[ids[k]].name)}: position ${k + d + 1} of ${ids.length}`);
  };
  const areaCount = (a: Area) => ids.filter((id) => TRX[id].area === a).length;
  return (
    <>
      <p className="sr" role="status">{status}</p>
      <div className="card">
        <div className="spread">
          <b>{he ? `האימון שלי (${ids.length})` : `My workout (${ids.length})`}</b>
          {ids.length > 0 && <button className="link" onClick={() => onChange([])}>{he ? "נקה" : "Clear"}</button>}
        </div>
        {ids.length === 0 ? (
          <p className="muted" style={{ margin: "6px 0 0" }}>{he ? "הוסף תרגילים מהספרייה למטה. הסדר כאן הוא סדר הביצוע בכל סבב." : "Add exercises from the library below. This order is the order in each round."}</p>
        ) : (
          <>
            <ol className="trx-pick">
              {ids.map((id, k) => (
                <li key={id}>
                  <span className="trx-thumb sm"><TrxFigure rig={TRX[id].rig} playing={false} label="" /></span>
                  <button className="link tx" onClick={() => onOpen(id)}>{L(TRX[id].name)}</button>
                  <button onClick={() => move(k, -1)} disabled={k === 0} aria-label={he ? "הזז למעלה" : "Move up"}>▲</button>
                  <button onClick={() => move(k, 1)} disabled={k === ids.length - 1} aria-label={he ? "הזז למטה" : "Move down"}>▼</button>
                  <button onClick={() => onChange(ids.filter((x) => x !== id))} aria-label={he ? "הסר" : "Remove"}>✕</button>
                </li>
              ))}
            </ol>
            <p className="muted" style={{ margin: "6px 0 0" }}>
              {AREAS.map((a) => `${L(AREA[a])}: ${areaCount(a)}`).join(" · ")}
              {areaCount("legs") > 0 && areaCount("upper") + areaCount("core") > 0 ? "" : (he ? " · כדאי לשלב רגליים, עליון וליבה" : " · mix legs, upper body and core")}
            </p>
          </>
        )}
      </div>
      <h2>{he ? "הספרייה" : "Library"}</h2>
      {AREAS.map((a) => (
        <div key={a}>
          <h3 className="muted" style={{ margin: "10px 0 4px", fontSize: ".95rem" }}>{L(AREA[a])}</h3>
          <ul className="trx-list">
            {Object.entries(TRX).filter(([, e]) => e.area === a).map(([id, e]) => {
              const on = ids.includes(id);
              return (
                <li key={id} className="trx-lib">
                  <button onClick={() => onOpen(id)} className="trx-lib-open">
                    <span className="trx-thumb"><TrxFigure rig={e.rig} playing={false} label={L(e.name)} /></span>
                    <span className="tx"><b>{L(e.name)}</b><span className="muted">{L(e.target)}</span></span>
                  </button>
                  <button className={`trx-add${on ? " on" : ""}`} aria-pressed={on} onClick={() => onChange(on ? ids.filter((x) => x !== id) : [...ids, id])}>
                    {on ? "✓" : "+"}<span className="sr">{on ? (he ? "הסר מהאימון" : "Remove") : (he ? "הוסף לאימון" : "Add")}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </>
  );
}

/** Any whole number of rounds: − / + or typed. A wrong number is explained on leaving the field, and the last good one stays. */
function Rounds({ he, value, hint, onChange }: { he: boolean; value: number; hint: string | null; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null); // while typing
  const [bad, setBad] = useState(false);
  const before = useRef(value); // "25" passes through a valid "2": a wrong number goes back to this one
  const ok = (n: number) => Number.isInteger(n) && n >= 1 && n <= LIMITS.rounds;
  const label = he ? "סבבים" : "Rounds";
  const step = (d: number) => { setBad(false); setText(null); before.current = value + d; onChange(value + d); };
  return (
    <>
      <div className="spread trx-step">
        <label htmlFor="trx-rounds">{label}</label>
        <span className="trx-rounds">
          <button onClick={() => step(-1)} disabled={value <= 1} aria-label={he ? "פחות סבב" : "One round less"}>−</button>
          <input id="trx-rounds" type="text" inputMode="numeric" autoComplete="off" maxLength={2} value={text ?? value} aria-invalid={bad} aria-describedby="trx-rounds-msg"
            onFocus={(e) => { before.current = value; e.target.select(); }}
            onChange={(e) => { setText(e.target.value); const n = Number(e.target.value); if (ok(n)) setBad(false); onChange(ok(n) ? n : before.current); }}
            onBlur={() => { if (text !== null) setBad(!ok(Number(text))); setText(null); }} />
          <button onClick={() => step(1)} disabled={value >= LIMITS.rounds} aria-label={he ? "עוד סבב" : "One more round"}>+</button>
        </span>
      </div>
      <p id="trx-rounds-msg" role="status" className="muted" style={{ margin: 0, color: bad ? "var(--bad)" : undefined }}>
        {bad ? (he ? `מספר שלם בין 1 ל-${LIMITS.rounds}. נשאר ${value}.` : `A whole number from 1 to ${LIMITS.rounds}. Kept ${value}.`)
          : hint}
      </p>
    </>
  );
}

function Stepper({ label, value, options, onChange }: { label: string; value: number; options: number[]; onChange: (v: number) => void }) {
  return (
    <div className="spread trx-step">
      <span>{label}</span>
      <span className="trx-seg small" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button key={o} role="radio" aria-checked={o === value} className={o === value ? "on" : ""} onClick={() => onChange(o)}>{o}</button>
        ))}
      </span>
    </div>
  );
}
