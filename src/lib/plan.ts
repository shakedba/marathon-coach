import { addDays, weekStart } from "./dates";
import type { PaceRange, RaceInfo, Step, Text, Workout, WorkoutType } from "./types";

/** Pace zones from the original plan sheet (sec/km). */
export const P = {
  longEasy: 344, // 5:44
  easy: 329, // 5:29
  medium: 322, // 5:22
  fastVolume: 324, // 5:24
  mp: 310, // 5:10
  fast: 296, // 4:56
  tempo: 291, // 4:51
  longInt: 279, // 4:39
  shortInt: 269, // 4:29
  hills: 304, // 5:04
  wu: [330, 390] as PaceRange, // warm-up / cool-down 5:30-6:30
};

const around = (p: number, spread = 5): PaceRange => [p - spread, p + spread];
const EASY_TAPER: PaceRange = [330, 340];

export const RACES: RaceInfo[] = [
  { id: "haifa-2026", name: { en: "Haifa Marathon", he: "מרתון חיפה" }, date: "2026-11-20", startTime: "06:30", goalPace: 310, goalTime: "3:38:00" },
  // Goal set 30 Nov 2026 (approved): 3:35-3:38 with even pacing (5:05-5:10/km).
  { id: "tlv-2027", name: { en: "Tel Aviv Marathon", he: "מרתון תל אביב" }, date: "2027-02-26", startTime: "06:00", goalPace: 307, goalTime: "3:36:00" },
];

// ---------- builders ----------
type W = Omit<Workout, "date">;
const t = (en: string, he: string): Text => ({ en, he });
const wuStep = (km = 2): Step => ({ kind: "warmup", distM: km * 1000, pace: P.wu });
const cdStep = (km = 2): Step => ({ kind: "cooldown", distM: km * 1000, pace: P.wu });

function run(type: WorkoutType, km: number, pace: PaceRange, en: string, he: string, extra: Partial<W> = {}): W {
  return {
    type,
    km,
    pace,
    title: t(en, he),
    key: type !== "easy" && type !== "medium",
    steps: [{ kind: "active", distM: km * 1000, pace, hrMax: extra.hrCap }],
    ...extra,
  };
}
const easy = (km: number, pace: PaceRange = around(P.easy), extra: Partial<W> = {}) =>
  run("easy", km, pace, `${km} km easy`, `${km} ק"מ קל`, extra);
const medium = (km: number) => run("medium", km, around(P.medium), `${km} km medium`, `${km} ק"מ בינוני`);
const long = (km: number, pace = P.longEasy) => run("long", km, around(pace), `${km} km long run`, `${km} ק"מ ריצה ארוכה`);
const mpRun = (km: number) => run("mp", km, around(P.mp, 3), `${km} km @ marathon pace`, `${km} ק"מ בקצב מרתון`);
const fastRun = (km: number) => run("fast", km, around(P.fast), `${km} km fast`, `${km} ק"מ מהיר`);
const rest = (): W => ({ type: "rest", km: 0, title: t("Rest", "מנוחה"), key: false });

function reps(type: "intervals" | "hills", n: number, m: number, pace: number, en: string, he: string): W {
  const km = 4 + (n * m * 2) / 1000;
  return {
    type,
    km: Math.round(km * 10) / 10,
    pace: around(pace),
    title: t(en, he),
    key: true,
    notes: t("2 km warm-up + 2 km cool-down at 5:30-6:30", "2 ק\"מ חימום + 2 ק\"מ שחרור ב-5:30-6:30"),
    steps: [
      wuStep(),
      { kind: "repeat", times: n, steps: [{ kind: "active", distM: m, pace: around(pace) }, { kind: "recovery", distM: m, pace: P.wu }] },
      cdStep(),
    ],
  };
}
const ints = (n: number, m: number, pace: number) =>
  reps("intervals", n, m, pace, `${n}×${m >= 1000 ? m / 1000 + " km" : m + " m"} intervals`, `אינטרוולים ${n}×${m >= 1000 ? m / 1000 + ' ק"מ' : m + " מ'"}`);
const hills = (n: number, m: number) => reps("hills", n, m, P.hills, `Hills ${n}×${m} m`, `עליות ${n}×${m} מ'`);
function tempo(km: number): W {
  return {
    type: "tempo",
    km: km + 4,
    pace: around(P.tempo),
    title: t(`Tempo ${km} km`, `טמפו ${km} ק"מ`),
    key: true,
    steps: [wuStep(), { kind: "active", distM: km * 1000, pace: around(P.tempo) }, cdStep()],
  };
}
function race(km: number, en: string, he: string, pace?: number): W {
  return { type: "race", km, title: t(en, he), key: true, pace: pace ? around(pace, 3) : undefined };
}
/** warm-up + block at pace + cool-down */
function block(total: number, wu: number, blockKm: number, pace: number, type: WorkoutType, en: string, he: string, hrCap?: number, notes?: Text): W {
  const cd = Math.round((total - wu - blockKm) * 10) / 10;
  return {
    type,
    km: total,
    pace: around(pace, 3),
    hrCap,
    title: t(en, he),
    key: true,
    notes,
    steps: [
      { kind: "warmup", distM: wu * 1000, pace: wu > 3 ? EASY_TAPER : P.wu },
      { kind: "active", distM: blockKm * 1000, pace: around(pace, 3), hrMax: hrCap },
      ...(cd > 0 ? [{ kind: "cooldown", distM: cd * 1000, pace: P.wu } as Step] : []),
    ],
  };
}

/** Week layout: [Mon, Tue, Wed, Thu, Fri, Sat, Sun] */
function week(monday: string, days: W[]): Workout[] {
  return days.map((d, i) => ({ ...d, date: addDays(monday, i) }));
}
const R = rest;

// ---------- Haifa 2026: 18 weeks from Mon 20 Jul ----------
const HAIFA_START = "2026-07-20";
const wk = (n: number) => addDays(HAIFA_START, (n - 1) * 7);

const haifaWeeks: Workout[][] = [
  week(wk(1), [easy(10), ints(6, 400, P.shortInt), easy(8), R(), mpRun(10), long(16), R()]),
  week(wk(2), [easy(10), hills(5, 400), easy(10), R(), mpRun(10), long(18), R()]),
  week(wk(3), [easy(10), ints(5, 600, P.shortInt), easy(8), R(), mpRun(12), long(20), R()]),
  week(wk(4), [easy(8), ints(8, 400, P.shortInt), fastRun(8), R(), mpRun(12), long(16, P.fastVolume), R()]),
  week(wk(5), [easy(10), tempo(4), medium(10), R(), mpRun(14), long(22, P.fastVolume), R()]),
  week(wk(6), [easy(10), ints(8, 600, P.shortInt), medium(10), R(), mpRun(14), long(26, P.fastVolume), R()]),
  week(wk(7), [medium(12), hills(6, 400), easy(12), R(), race(10, "10K race", "תחרות 10 ק\"מ", 284), long(28), R()]),
  week(wk(8), [medium(10), ints(6, 800, P.longInt), easy(10), R(), tempo(6), long(20, P.fastVolume), R()]),
  week(wk(9), [medium(10), hills(8, 500), easy(10), R(), mpRun(16), long(30, P.fastVolume), R()]),
  week(wk(10), [medium(14), ints(6, 1000, P.longInt), easy(10), R(), easy(20), race(15, "15K race", "תחרות 15 ק\"מ", 295), R()]),
  week(wk(11), [medium(10), mpRun(16), easy(10), R(), tempo(6), long(32, P.fastVolume), R()]),
  week(wk(12), [medium(10), ints(4, 800, P.longInt), medium(8), R(), mpRun(12), long(35), R()]),
  week(wk(13), [medium(10), ints(8, 1000, P.longInt), mpRun(12), R(), easy(16), long(37), R()]),
  week(wk(14), [easy(10), tempo(4), R(), race(21.1, "Half marathon (tune-up)", "חצי מרתון (תחרות הכנה)", 299), easy(12), long(25), R()]),
  week(wk(15), [medium(10), easy(14), fastRun(8), R(), mpRun(18), long(35), R()]),
  // ---- Approved taper (31 Oct 2026) ----
  week(wk(16), [
    easy(10, EASY_TAPER, { hrCap: 145, notes: t("Rest instead if fever or feeling worse", "מנוחה במקום אם יש חום או הרגשה רעה") }),
    hills(5, 400),
    // Adjusted 4 Nov 2026 (approved): Wed MP missed (early office day). Taper: not made up; MP stays in Saturday's long run.
    // Thu easy keeps run frequency; Fri cut to 6 to protect the last long run.
    { ...R(), notes: t("MP session dropped (taper: not made up). Marathon pace is in Saturday's long run.", "אימון קצב המרתון ירד (טייפר: לא משלימים). קצב מרתון נמצא בארוכה של שבת.") },
    easy(8, EASY_TAPER, { hrCap: 145, notes: t("Truly easy: HR ≤145 even if that means 5:45+/km. Optional 4×20 s strides at the end.", "קל באמת: דופק ≤145 גם אם זה 5:45+. אופציונלי: 4 האצות של 20 שנ' בסוף.") }),
    easy(6, EASY_TAPER, { hrCap: 145, notes: t("Short and easy - protects tomorrow's long run.", "קצר וקל - שומר על הארוכה של מחר.") }),
    {
      ...block(24, 16, 8, P.mp, "long", "Last long run: 16 easy + 8 @ MP", "ריצה ארוכה אחרונה: 16 קל + 8 בקצב מרתון", 160),
      notes: t("Race rehearsal: race breakfast, GO Isotonic gel 15 min before + every 25 min. MP 5:07-5:13 - not faster.", "חזרה גנרלית: ארוחת בוקר של תחרות, ג'ל GO Isotonic רבע שעה לפני + כל 25 דק'. קצב מרתון 5:07-5:13 - לא מהר יותר."),
    },
    R(),
  ]),
  week(wk(17), [
    easy(10, EASY_TAPER, { hrCap: 145 }),
    block(12, 2, 6, P.mp, "mp", "2 wu + 6 km @ MP + 4 easy", "2 חימום + 6 ק\"מ בקצב מרתון + 4 קל", 160),
    // Adjusted 4 Nov 2026 (approved): hard-easy-hard (Tue MP, Thu fast, Sat long); no quality the day before the long run.
    // Adjusted 10 Nov 2026 (approved): full rest, the optional run is dropped.
    { ...R(), notes: t("Full rest - no optional run this week.", "מנוחה מלאה - בלי ריצה אופציונלית השבוע.") },
    {
      type: "fast",
      km: 8,
      pace: around(P.fast, 5),
      title: t("3×1 km @ 4:55 (8 km total)", "3×1 ק\"מ ב-4:55 (8 ק\"מ סה\"כ)"),
      key: true,
      notes: t(
        "Readiness check: if HRV is low/unbalanced, resting HR is 5+ above normal, or legs feel heavy in the warm-up -> 6 km easy + 4x20 s strides instead.",
        "בדיקה לפני: אם סטטוס ה-HRV ב-Garmin נמוך/לא מאוזן, דופק המנוחה בבוקר גבוה ב-5+ מהרגיל, או שהרגליים כבדות בחימום - במקום זה 6 ק\"מ קל + 4 האצות של 20 שנ'.",
      ),
      steps: [wuStep(), { kind: "repeat", times: 3, steps: [{ kind: "active", distM: 1000, pace: [292, 298] }, { kind: "recovery", distM: 500, pace: P.wu }] }, cdStep(1.5)],
    },
    easy(6, EASY_TAPER, { hrCap: 145, notes: t("Easy day before the long run: not faster than 5:30, effort 3-4/10 (you can talk in full sentences).", "יום קל לפני הארוכה: לא מהר מ-5:30, מאמץ 3-4/10 (אפשר לדבר במשפטים מלאים).") }),
    {
      ...block(14, 11, 3, P.mp, "long", "14 km easy, last 3 @ MP", "14 ק\"מ קל, 3 אחרונים בקצב מרתון", 155),
      notes: t("Last 3 km at marathon pace - not faster than 5:10.", "3 ק\"מ אחרונים בקצב מרתון - לא מהר מ-5:10."),
    },
    R(),
  ]),
  week(wk(18), [
    { ...easy(8, EASY_TAPER, { hrCap: 145 }), title: t("8 km easy + 4 strides", "8 ק\"מ קל + 4 האצות") },
    // Adjusted 4 Nov 2026 (approved): Wednesday run moved to Tuesday; race eve stays rest.
    { ...block(6, 2, 2, P.mp, "easy", "6 km easy incl. 2 km @ MP", "6 ק\"מ קל כולל 2 ק\"מ בקצב מרתון"), key: false },
    { ...R(), notes: t("Optional: 20 min very easy if you're home.", "אופציונלי: 20 דק' קל מאוד אם אתה בבית.") },
    { ...R(), notes: t("Bib + gels ready", "מספר חזה + ג'לים מוכנים") },
    {
      ...race(42.2, "HAIFA MARATHON - solo, 06:30", "מרתון חיפה - לבד, 06:30", P.mp),
      notes: t("03:45 wake / 04:00 breakfast / 06:15 gel. See race plan.", "03:45 השכמה / 04:00 ארוחת בוקר / 06:15 ג'ל. ראה תוכנית מרוץ."),
    },
    R(),
    R(),
  ]),
];

export const HAIFA_PLAN: Workout[] = haifaWeeks.flat();

// ---------- Tel Aviv 2027 (day-level, approved week by week from 30 Nov 2026) ----------
/**
 * Zones (30 Nov 2026): max HR ~189 (athlete), Haifa avg HR 161 @ 5:10. No chest strap yet and the
 * wrist sensor locks onto cadence (~157-160 spm) on this athlete, so effort + pace lead and HR caps
 * are a sanity check only. Re-set after a strap-based lactate-threshold test.
 *   recovery <=130 · easy/long 130-145 (5:40-6:05, RPE 3-4) · MP 152-162 (5:05-5:12)
 *   threshold 165-173 (4:42-4:47) · intervals 175+ (~4:25)
 */
export const TLV_ZONES = {
  recovery: { hrMax: 130, pace: [365, 395] as PaceRange },
  easy: { hrMax: 145, pace: [340, 365] as PaceRange },
  mp: { hr: [152, 162] as [number, number], pace: [305, 312] as PaceRange },
  threshold: { hr: [165, 173] as [number, number], pace: [282, 287] as PaceRange },
  interval: { hr: 175, pace: [260, 270] as PaceRange },
};
const Z = TLV_ZONES;
const EASY_NOTE = t(
  "Easy: effort 3-4/10, full sentences, 5:40-6:05/km. HR <=145 only if the reading looks real (if it jumps to ~155-160 while it feels easy, it's tracking your cadence - ignore it).",
  "קל: מאמץ 3-4 מ-10, מדברים במשפטים מלאים, 5:40-6:05 לק\"מ. דופק עד 145 רק אם הקריאה נראית אמיתית (אם הוא קופץ ל-155-160 כשזה מרגיש קל, הוא מודד את הצעדים - להתעלם).",
);
const tEasy = (km: number, extra: Partial<W> = {}) => easy(km, Z.easy.pace, { hrCap: Z.easy.hrMax, notes: EASY_NOTE, ...extra });
const tRecovery = (km: number) =>
  run("easy", km, Z.recovery.pace, `${km} km recovery`, `${km} ק"מ התאוששות`, {
    hrCap: Z.recovery.hrMax,
    notes: t("Recovery: slower than easy, effort 2/10.", "התאוששות: לאט יותר מקל, מאמץ 2 מ-10."),
  });
/** Distance of a stride block: n × (20 s + 60 s jog) ≈ 80 s at ~5:00/km on average. */
const strideKm = (n: number) => Math.round(((n * 80) / 300) * 10) / 10;
const STRIDE_CD_KM = 0.8;
/**
 * Easy run + n×20 s strides (effort 8, not a sprint) with 60 s jog between, then a short easy finish.
 * 11 Dec 2026 (athlete): the strides must be watch steps inside the run's distance - they used to come after the
 * full easy distance, so the watch never prompted them on an 8 km run.
 */
function easyStrides(km: number, n = 6): W {
  const base = tEasy(km);
  const easyKm = Math.round((km - strideKm(n) - STRIDE_CD_KM) * 10) / 10;
  return {
    ...base,
    title: t(`${km} km easy + ${n} strides`, `${km} ק"מ קל + ${n} האצות`),
    notes: t(
      `${base.notes!.en} After ${easyKm} km the watch starts ${n}×20 s strides, fast but relaxed (effort 8, not a sprint), 60 s easy jog between; then ${STRIDE_CD_KM} km easy.`,
      `${base.notes!.he} אחרי ${easyKm} ק"מ השעון מתחיל ${n} האצות של 20 שנ', מהר אבל משוחרר (מאמץ 8, לא ספרינט), 60 שנ' ריצה קלה ביניהן; ואז ${STRIDE_CD_KM} ק"מ קל.`,
    ),
    steps: [
      { kind: "active", distM: easyKm * 1000, pace: Z.easy.pace, hrMax: Z.easy.hrMax },
      { kind: "repeat", times: n, steps: [{ kind: "active", timeS: 20 }, { kind: "recovery", timeS: 60 }] },
      { kind: "cooldown", distM: STRIDE_CD_KM * 1000, pace: Z.easy.pace },
    ],
  };
}
/**
 * 5 km time trial (22 Dec 2026; moved from 15 Dec): sets the Tel Aviv target and the training paces.
 * 3 km easy, 4 strides, 5 km even all-out (first km not faster than 4:35), 2 km easy.
 */
function fiveKTest(): W {
  return {
    type: "fast", km: 11, key: true, pace: [260, 280], // no HR cap: an all-out effort
    title: t("5 km test (11 km)", 'מבחן 5 ק"מ (11 ק"מ)'),
    notes: t(
      "3 km easy, 4×20 s strides, then 5 km as fast as you can hold evenly - first km not faster than 4:35, push from km 3. Flat route, no stops. Then 2 km easy. Send me the time: it sets the target.",
      '3 ק"מ קל, 4 האצות של 20 שנ\', ואז 5 ק"מ הכי מהר שאפשר להחזיק באחידות - הק"מ הראשון לא מהיר מ-4:35, ללחוץ מק"מ 3. מסלול שטוח, בלי עצירות. ואז 2 ק"מ קל. את הזמן לשלוח לי: הוא קובע את היעד.',
    ),
    steps: [
      { kind: "warmup", distM: 3000, pace: Z.easy.pace },
      { kind: "repeat", times: 4, steps: [{ kind: "active", timeS: 20 }, { kind: "recovery", timeS: 60 }] },
      { kind: "active", distM: 5000 },
      { kind: "cooldown", distM: 2000, pace: Z.easy.pace },
    ],
  };
}
/**
 * Half marathon on Fri 25 Dec 2026 (Mateh Asher, 07:00, flat) as a long training run, not for a result:
 * 2 km warm-up, lap button at the start line, 11 km easy, 10.1 km at marathon pace.
 */
function halfAsTraining(): W {
  return {
    type: "long", km: 23, key: true, pace: Z.easy.pace, hrCap: Z.mp.hr[1],
    title: t("Half marathon as a long run (23 km)", 'חצי מרתון כאימון ארוך (23 ק"מ)'),
    notes: t(
      "Mateh Asher, start 07:00. Not a race. 2 km easy warm-up, then press LAP at the start line. First 11 km easy (5:35-5:45) - let everyone go. Last 10.1 km at marathon pace 5:05-5:10, not faster even if it feels easy. Gel at ~km 10, before the pace part; water at the stations.",
      'מטה אשר, זינוק 07:00. לא מרוץ. 2 ק"מ חימום קל, ואז ללחוץ LAP על קו הזינוק. 11 ק"מ ראשונים קל (5:35-5:45) - לתת לכולם לברוח. 10.1 ק"מ אחרונים בקצב מרתון 5:05-5:10, לא מהר יותר גם אם קל. ג\'ל בערך בק"מ 10, לפני החלק בקצב; מים בתחנות.',
    ),
    steps: [
      { kind: "warmup", distM: 2000, pace: Z.easy.pace },
      { kind: "recovery" },
      { kind: "active", distM: 11000, pace: [335, 345], hrMax: Z.easy.hrMax },
      { kind: "active", distM: 10100, pace: [305, 310] },
    ],
  };
}
/** Easy run with n × 1 min at threshold effort, 2 min easy between (first touch of speed after a marathon). */
// One rep + jog ≈ 0.6 km (1 min fast + 2 min jog ≈ 3 min at ~5:00/km), so the cool-down fills the day to `km`.
// 5 Dec 2026 (approved: "next week per the original plan"): 8 Dec now reaches its planned 10 km (was ~8.2 on the watch).
function thresholdMinutes(km: number, n: number): W {
  const workKm = Math.round(n * 0.6 * 10) / 10;
  const wu = 3;
  const cd = Math.max(1, Math.round((km - wu - workKm) * 10) / 10);
  return {
    type: "fast",
    km,
    pace: Z.threshold.pace,
    hrCap: Z.threshold.hr[1],
    title: t(`${km} km with ${n}×1 min @ threshold`, `${km} ק"מ עם ${n}×דקה בקצב סף`),
    key: true,
    notes: t(
      `3 km easy, then ${n}×1 min at threshold (4:42-4:47, effort 7-8, HR 165-173 if real) with 2 min easy jog, then easy to ${km} km. Controlled, not all-out.`,
      `3 ק"מ קל, ואז ${n} פעמים דקה בקצב סף (4:42-4:47, מאמץ 7-8, דופק 165-173 אם אמיתי) עם 2 דק' ריצה קלה ביניהן, ואז קל עד ${km} ק"מ. בשליטה, לא עד הסוף.`,
    ),
    steps: [
      { kind: "warmup", distM: wu * 1000, pace: Z.easy.pace },
      { kind: "repeat", times: n, steps: [{ kind: "active", timeS: 60, pace: Z.threshold.pace }, { kind: "recovery", timeS: 120, pace: Z.easy.pace }] },
      { kind: "cooldown", distM: cd * 1000, pace: Z.easy.pace },
    ],
  };
}
/** First intervals after Haifa: n × 800 m @ interval pace, 400 m easy jog between, cool-down to `km`. */
function tIntervals800(km: number, n: number): W {
  const wu = 3;
  const cd = Math.max(1, Math.round((km - wu - n * 1.2) * 10) / 10);
  return {
    type: "intervals",
    km,
    pace: Z.interval.pace,
    hrCap: 185, // ~98% of max HR ~189: sanity check only (reps are run by pace + effort)
    title: t(`${n}×800 m intervals (${km} km)`, `אינטרוולים ${n}×800 מ' (${km} ק"מ)`),
    key: true,
    notes: t(
      `3 km easy, then ${n}×800 m at 4:20-4:30/km (3:28-3:36 per 800, effort 8/10), 400 m easy jog between, then easy to ${km} km. First intervals since Haifa: all reps the same pace; if the last two are slower than 3:40, stop there.`,
      `3 ק"מ קל, ואז ${n} פעמים 800 מ' בקצב 4:20-4:30 לק"מ (3:28-3:36 ל-800, מאמץ 8 מ-10), 400 מ' ריצה קלה ביניהן, ואז קל עד ${km} ק"מ. אינטרוולים ראשונים מאז חיפה: כל החזרות באותו קצב; אם שתיים אחרונות איטיות מ-3:40, לעצור שם.`,
    ),
    steps: [
      { kind: "warmup", distM: wu * 1000, pace: Z.easy.pace },
      { kind: "repeat", times: n, steps: [{ kind: "active", distM: 800, pace: Z.interval.pace }, { kind: "recovery", distM: 400, pace: Z.easy.pace }] },
      { kind: "cooldown", distM: cd * 1000, pace: Z.easy.pace },
    ],
  };
}
/** Continuous tempo at threshold pace between a 3 km warm-up and an easy cool-down. */
function tTempo(km: number, tempoKm: number): W {
  const wu = 3;
  const cd = km - wu - tempoKm;
  return {
    type: "tempo",
    km,
    pace: Z.threshold.pace,
    hrCap: Z.threshold.hr[1],
    title: t(`${km} km with ${tempoKm} km tempo`, `${km} ק"מ עם ${tempoKm} ק"מ טמפו`),
    key: true,
    notes: t(
      `3 km easy, ${tempoKm} km steady at 4:42-4:47/km (effort 7, "comfortably hard", HR 165-173 if real), then ${cd} km easy. Even, not faster.`,
      `3 ק"מ קל, ${tempoKm} ק"מ רצוף בקצב 4:42-4:47 לק"מ (מאמץ 7, "קשה בנוח", דופק 165-173 אם אמיתי), ואז ${cd} ק"מ קל. אחיד, לא מהר יותר.`,
    ),
    steps: [
      { kind: "warmup", distM: wu * 1000, pace: Z.easy.pace },
      { kind: "active", distM: tempoKm * 1000, pace: Z.threshold.pace },
      { kind: "cooldown", distM: cd * 1000, pace: Z.easy.pace },
    ],
  };
}
const tLong = (km: number, notes?: Text): W => ({
  ...long(km, 350),
  pace: Z.easy.pace,
  hrCap: Z.easy.hrMax,
  notes: notes ?? t(
    "Long easy: 5:40-6:05/km, effort 3-4. Start at the slow end; water from 60 min.",
    "ארוכה קלה: 5:40-6:05 לק\"מ, מאמץ 3-4. להתחיל בצד האיטי; מים מ-60 דק'.",
  ),
  steps: [{ kind: "active", distM: km * 1000, pace: Z.easy.pace, hrMax: Z.easy.hrMax }],
});

const tlvWeeks: Workout[][] = [
  // Week of 30 Nov (recovery ~41 km) - approved 30 Nov 2026. Mon 10 km + TRX already done.
  // 4 Dec 2026 (athlete): Thu skipped; Fri becomes 10 km easy (was 5 km + strides) with Thursday's strength (extras.ts).
  week("2026-11-30", [
    tEasy(10),
    tEasy(8),
    R(),
    tEasy(8),
    tEasy(10),
    tEasy(10),
    R(),
  ]),
  // Week of 7 Dec (return ~46 km) - approved 30 Nov 2026.
  week("2026-12-07", [
    tEasy(8),
    thresholdMinutes(10, 6),
    R(),
    easyStrides(8, 6),
    tRecovery(6),
    tLong(15, t(
      "14-16 km long and easy (5:40-6:05, effort 3-4). First long run since Haifa: if the legs feel heavy, stop at 14.",
      "14-16 ק\"מ ארוכה וקלה (5:40-6:05, מאמץ 3-4). הארוכה הראשונה מאז חיפה: אם הרגליים כבדות, לעצור ב-14.",
    )),
    R(),
  ]),
  // Week of 14 Dec (~56 km). 11 Dec 2026 (athlete: "more ambitious"; Wednesdays are free now): Wednesday recovery run,
  // rest Friday before the long run, long 20 with the last 4 @ MP. 13 Dec: tempo Tuesday, the 5 km test moved to 22 Dec.
  week("2026-12-14", [
    tEasy(8),
    // 13 Dec 2026 (athlete: no chest strap yet): the 5 km test moves to 22 Dec; tempo here instead.
    tTempo(12, 5),
    tRecovery(6),
    easyStrides(10, 6),
    R(),
    tLongMp(20, 4),
    R(),
  ]),
  // Week of 21 Dec (~62 km). 11 Dec 2026: half marathon Fri 25 Dec (Mateh Asher, 07:00) as the long run.
  // 21 Dec 2026 (athlete: chest strap only from Wednesday): Tue and Wed swap - easy 6 Tue, the 5 km test Wed.
  week("2026-12-21", [
    tEasy(10),
    tEasy(6),
    fiveKTest(), // moved from 15 Dec (13 Dec) and from 22 Dec (21 Dec 2026, athlete); 2 days before the half, which stays a training run

    easyStrides(6, 4),
    halfAsTraining(),
    tRecovery(6),
    R(),
  ]),
];

export const TLV_PLAN: Workout[] = tlvWeeks.flat();

/** Marathon-pace run: 3 km easy, `mpKm` at MP (5:05-5:12), easy to `km`. */
function tMp(km: number, mpKm: number): W {
  const cd = km - 3 - mpKm;
  return {
    type: "mp", km, pace: Z.mp.pace, hrCap: Z.mp.hr[1], key: true,
    title: t(`${km} km with ${mpKm} km @ marathon pace`, `${km} ק"מ עם ${mpKm} ק"מ בקצב מרתון`),
    notes: t(`3 km easy, ${mpKm} km at 5:05-5:12 (effort 6), ${cd} km easy. Goal pace, not faster.`, `3 ק"מ קל, ${mpKm} ק"מ בקצב 5:05-5:12 (מאמץ 6), ${cd} ק"מ קל. קצב היעד, לא מהר יותר.`),
    steps: [
      { kind: "warmup", distM: 3000, pace: Z.easy.pace },
      { kind: "active", distM: mpKm * 1000, pace: Z.mp.pace },
      { kind: "cooldown", distM: cd * 1000, pace: Z.easy.pace },
    ],
  };
}
/** n × 1 km at threshold (4:42-4:47) with 90 s easy jog, 3 km warm-up, easy cool-down to `km`. */
function tCruise(km: number, n: number): W {
  const cd = Math.round((km - 3 - n * 1.3) * 10) / 10;
  return {
    type: "tempo", km, pace: Z.threshold.pace, hrCap: Z.threshold.hr[1], key: true,
    title: t(`${n}×1 km @ threshold (${km} km)`, `${n}×1 ק"מ בקצב סף (${km} ק"מ)`),
    notes: t(
      `3 km easy, ${n}×1 km at 4:42-4:47 (effort 7, "comfortably hard") with 90 s easy jog, then ${cd} km easy. All reps the same pace.`,
      `3 ק"מ קל, ${n} פעמים 1 ק"מ בקצב 4:42-4:47 (מאמץ 7, "קשה בנוח") עם 90 שנ' ריצה קלה, ואז ${cd} ק"מ קל. כל החזרות באותו קצב.`,
    ),
    steps: [
      { kind: "warmup", distM: 3000, pace: Z.easy.pace },
      { kind: "repeat", times: n, steps: [{ kind: "active", distM: 1000, pace: Z.threshold.pace }, { kind: "recovery", timeS: 90, pace: Z.easy.pace }] },
      { kind: "cooldown", distM: cd * 1000, pace: Z.easy.pace },
    ],
  };
}
/** Long run with the last `mpKm` at marathon pace. */
function tLongMp(km: number, mpKm: number): W {
  const easyKm = km - mpKm;
  return {
    type: "long", km, pace: Z.easy.pace, hrCap: Z.mp.hr[1], key: true,
    title: t(`${km} km long, last ${mpKm} @ MP`, `${km} ק"מ ארוכה, ${mpKm} אחרונים בקצב מרתון`),
    notes: t(`${easyKm} km easy (5:40-6:05), then ${mpKm} km at 5:05-5:12. Gels every 30-35 min.`, `${easyKm} ק"מ קל (5:40-6:05), ואז ${mpKm} ק"מ בקצב 5:05-5:12. ג'ל כל 30-35 דק'.`),
    steps: [
      { kind: "active", distM: easyKm * 1000, pace: Z.easy.pace, hrMax: Z.easy.hrMax },
      { kind: "active", distM: mpKm * 1000, pace: Z.mp.pace },
    ],
  };
}

// ---------- weeks written in the app (plan_weeks table) ----------
/** One day of a week written in the app: a workout kind, its distance and one parameter (reps / km at pace). */
export type DayKind = "rest" | "easy" | "recovery" | "strides" | "long" | "longmp" | "intervals" | "threshold" | "cruise" | "tempo" | "mp";
export interface DayChoice { kind: DayKind; km: number; x?: number }
export const DAY_KINDS: { kind: DayKind; label: Text; x?: Text }[] = [
  { kind: "rest", label: t("Rest", "מנוחה") },
  { kind: "easy", label: t("Easy", "קל") },
  { kind: "recovery", label: t("Recovery", "התאוששות") },
  { kind: "strides", label: t("Easy + strides", "קל + האצות"), x: t("strides", "האצות") },
  { kind: "long", label: t("Long", "ארוכה") },
  { kind: "longmp", label: t("Long, MP finish", "ארוכה עם סיום בקצב מרתון"), x: t("km @ MP", 'ק"מ בקצב מרתון') },
  { kind: "intervals", label: t("Intervals 800 m", "אינטרוולים 800 מ'"), x: t("reps", "חזרות") },
  { kind: "threshold", label: t("1 min @ threshold", "דקה בקצב סף"), x: t("reps", "חזרות") },
  { kind: "cruise", label: t("1 km reps @ threshold", 'חזרות 1 ק"מ בקצב סף'), x: t("reps", "חזרות") },
  { kind: "tempo", label: t("Tempo", "טמפו"), x: t("km tempo", 'ק"מ טמפו') },
  { kind: "mp", label: t("Marathon pace", "קצב מרתון"), x: t("km @ MP", 'ק"מ בקצב מרתון') },
];
const X_DEFAULT: Partial<Record<DayKind, number>> = { strides: 6, longmp: 6, intervals: 6, threshold: 6, cruise: 5, tempo: 5, mp: 8 };

/** Why a day choice is invalid, or null. */
export function choiceError(c: DayChoice): Text | null {
  if (c.kind === "rest") return null;
  const x = c.x ?? X_DEFAULT[c.kind] ?? 0;
  if (!Number.isInteger(c.km) || c.km < 3 || c.km > 38) return t("Distance must be 3-38 km.", 'מרחק בין 3 ל-38 ק"מ.');
  const need = (min: number, en: string, he: string) => (c.km < min ? t(en, he) : null);
  switch (c.kind) {
    case "strides": case "threshold":
      if (x < 3 || x > 10) return t("3-10 reps.", "בין 3 ל-10 חזרות.");
      return c.kind === "threshold"
        ? need(3 + Math.ceil(x * 0.6) + 1, "Too short for those reps.", "קצר מדי לכמות החזרות.")
        : need(Math.ceil(strideKm(x) + STRIDE_CD_KM) + 2, "Too short for those strides.", "קצר מדי לכמות ההאצות.");
    case "intervals":
      if (x < 3 || x > 10) return t("3-10 reps.", "בין 3 ל-10 חזרות.");
      return need(Math.ceil(3 + x * 1.2 + 1), "Too short for those reps (3 km warm-up + 1.2 km a rep + cool-down).", 'קצר מדי לכמות החזרות (3 ק"מ חימום + 1.2 ק"מ לחזרה + שחרור).');
    case "cruise":
      if (x < 3 || x > 10) return t("3-10 reps.", "בין 3 ל-10 חזרות.");
      return need(Math.ceil(3 + x * 1.3 + 1), "Too short for those reps (3 km warm-up + 1.3 km a rep + cool-down).", 'קצר מדי לכמות החזרות (3 ק"מ חימום + 1.3 ק"מ לחזרה + שחרור).');
    case "tempo": case "mp":
      if (x < 2 || x > 20) return t("2-20 km at pace.", 'בין 2 ל-20 ק"מ בקצב.');
      return need(x + 4, "Leave 3 km warm-up and 1 km cool-down.", 'צריך 3 ק"מ חימום ו-1 ק"מ שחרור.');
    case "longmp":
      if (x < 2 || x > 14) return t("2-14 km at MP.", 'בין 2 ל-14 ק"מ בקצב מרתון.');
      return need(x + 6, "At least 6 km easy before the MP part.", 'לפחות 6 ק"מ קל לפני הקטע בקצב מרתון.');
    default:
      return null;
  }
}

/** The workout for a day of a week written in the app. Assumes choiceError(c) === null. */
export function buildDay(date: string, c: DayChoice): Workout {
  const x = c.x ?? X_DEFAULT[c.kind] ?? 0;
  const w: W = (() => {
    switch (c.kind) {
      case "rest": return R();
      case "easy": return tEasy(c.km);
      case "recovery": return tRecovery(c.km);
      case "strides": return easyStrides(c.km, x);
      case "long": return tLong(c.km);
      case "longmp": return tLongMp(c.km, x);
      case "intervals": return tIntervals800(c.km, x);
      case "threshold": return thresholdMinutes(c.km, x);
      case "cruise": return tCruise(c.km, x);
      case "tempo": return tTempo(c.km, x);
      case "mp": return tMp(c.km, x);
    }
  })();
  // The outline's 10 km test is a tempo day: say so, and what to aim for.
  if (c.kind === "tempo" && x === 10 && /10 km test/.test(outlineFor(weekStart(date))?.key.en ?? "")) {
    const pace: [number, number] = [272, 287]; // open at the fast end: a better result must not trip the watch
    return { ...w, date, pace, steps: w.steps?.map((s) => (s.kind === "active" ? { ...s, pace } : s)), title: t("10 km test", 'מבחן 10 ק"מ'), notes: t("3 km warm-up, then 10 km at race effort, evenly. It sets the marathon pace.", '3 ק"מ חימום, ואז 10 ק"מ במאמץ מרוץ, בקצב אחיד. לפיו נקבע קצב המרתון.') };
  }
  return { ...w, date };
}

/** Weeks written in code (approved via PR) can't be rewritten in the app; their days are edited one by one. */
export function weekInCode(monday: string): boolean {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i)).some((d) => byDate.has(d));
}
export const outlineFor = (monday: string) => TLV_OUTLINE.find((w) => w.weekStart === monday) ?? null;

/** Tel Aviv 2027 outline (day-level plan is written after Haifa). */
export const TLV_OUTLINE: { weekStart: string; phase: Text; km: number; key: Text }[] = [
  // Updated 25 Nov 2026 (approved): after Haifa (3:44:20, faded from km 35). Recovery went well (4 + 6 km easy Tue-Wed).
  // 30 Nov 2026 (approved): goal 3:35-3:38; 5 runs a week (6 in the peak weeks), long run Saturday, rest Wed + Sun.
  // 11 Dec 2026 (athlete: "more ambitious"; Wednesdays free now): 6 runs a week from 28 Dec, a medium-long run on
  // Thursday (the fix for fading after km 35), more MP inside long runs, peak 95 (was 88). Rest Sunday. 5 km test on
  // 15 Dec sets the target; half marathon 25 Dec as the long run. Rises stay <= ~12% a week outside the return.
  // Day-level weeks live in TLV_PLAN (in code) or plan_weeks (written in the app).
  { weekStart: "2026-11-23", phase: t("Recovery", "התאוששות"), km: 20, key: t("Easy only, 3-4 short runs", "רק קל, 3-4 ריצות קצרות") },
  { weekStart: "2026-11-30", phase: t("Recovery", "התאוששות"), km: 41, key: t("Easy only, 5 runs, strides Fri", "רק קל, 5 ריצות, האצות בשישי") },
  { weekStart: "2026-12-07", phase: t("Return", "חזרה"), km: 47, key: t("6×1 min @ threshold, strides, long 14-16", "6×דקה בקצב סף, האצות, ארוכה 14-16") },
  { weekStart: "2026-12-14", phase: t("Rebuild", "בנייה מחדש"), km: 56, key: t("Tempo 5 km, long 20 with last 4 @ MP", 'טמפו 5 ק"מ, ארוכה 20 עם 4 אחרונים בקצב מרתון') },
  { weekStart: "2026-12-21", phase: t("Build", "בנייה"), km: 62, key: t("5 km test, half marathon as a long run (last 10 @ MP)", 'מבחן 5 ק"מ, חצי מרתון כאימון ארוך (10 אחרונים בקצב מרתון)') },
  { weekStart: "2026-12-28", phase: t("Build", "בנייה"), km: 70, key: t("5×1 km @ threshold, medium-long 14, long 26 with last 8 @ MP", 'סף 5×1 ק"מ, בינונית-ארוכה 14, ארוכה 26 עם 8 אחרונים בקצב מרתון') },
  { weekStart: "2027-01-04", phase: t("Build", "בנייה"), km: 78, key: t("MP 14, medium-long 16, long 30", "קצב מרתון 14, בינונית-ארוכה 16, ארוכה 30") },
  { weekStart: "2027-01-11", phase: t("Cutback", "הורדה"), km: 65, key: t("6×800 m, medium-long 14, long 22", "אינטרוולים 6×800, בינונית-ארוכה 14, ארוכה 22") },
  { weekStart: "2027-01-18", phase: t("Build", "בנייה"), km: 86, key: t("6×1 km @ threshold, medium-long 18, long 32 with last 12 @ MP", 'סף 6×1 ק"מ, בינונית-ארוכה 18, ארוכה 32 עם 12 אחרונים בקצב מרתון') },
  { weekStart: "2027-01-25", phase: t("Checkpoint", "נקודת בדיקה"), km: 80, key: t("10 km test at race effort, medium-long 16, long 28", 'מבחן 10 ק"מ במאמץ מרוץ, בינונית-ארוכה 16, ארוכה 28') },
  { weekStart: "2027-02-01", phase: t("Peak", "שיא"), km: 95, key: t("MP 16, medium-long 18, long 34 with last 10 @ MP", "קצב מרתון 16, בינונית-ארוכה 18, ארוכה 34 עם 10 אחרונים בקצב מרתון") },
  { weekStart: "2027-02-08", phase: t("Taper", "טייפר"), km: 72, key: t("5×1 km @ threshold, medium-long 14, long 26 with last 8 @ MP", 'סף 5×1 ק"מ, בינונית-ארוכה 14, ארוכה 26 עם 8 אחרונים בקצב מרתון') },
  { weekStart: "2027-02-15", phase: t("Taper", "טייפר"), km: 52, key: t("MP 8, long 16", "קצב מרתון 8, ארוכה 16") },
  { weekStart: "2027-02-22", phase: t("Race", "מרוץ"), km: 57, key: t("Race Fri 26 Feb", "מרוץ שישי 26 בפברואר") },
];

export const HAIFA_RACE_PLAN = [
  // HR is a sanity check only: the wrist sensor is unreliable for this athlete (10 Nov 2026). Pace + effort lead.
  { km: "1-5", pace: "5:18-5:20", hr: "≤152", cum: "~26:30" },
  { km: "5-21.1", pace: "5:12-5:15", hr: "≤158", cum: "~1:50 @ half" },
  { km: "21-32", pace: "5:10", hr: "≤163", cum: "" },
  { km: "32-42.2", pace: "by feel / push", hr: "-", cum: "3:38-3:41" },
];

const byDate = new Map([...HAIFA_PLAN, ...TLV_PLAN].map((w) => [w.date, w]));

/** Base plan for a date (before overrides). Unknown dates are rest. */
export function basePlanFor(date: string): Workout {
  return byDate.get(date) ?? { date, type: "rest", km: 0, title: t("Rest", "מנוחה"), key: false };
}

/** Apply accepted overrides (date -> workout). */
export function planFor(date: string, overrides: Record<string, Workout>): Workout {
  return overrides[date] ?? basePlanFor(date);
}

export function planWeek(monday: string, overrides: Record<string, Workout>): Workout[] {
  return Array.from({ length: 7 }, (_, i) => planFor(addDays(monday, i), overrides));
}

/** Last 3 weeks before a race: never add load. */
export function isTaper(date: string): boolean {
  return RACES.some((r) => {
    const d = Date.parse(r.date) - Date.parse(date);
    return d >= 0 && d <= 21 * 86400000;
  });
}

/** Race day itself. The Garmin race plan (course + Pace Pro) owns that day, so the app does not push a workout for it. */
export function isRaceDay(date: string): boolean {
  return RACES.some((r) => r.date === date);
}

export function isRaceWeek(date: string): boolean {
  return RACES.some((r) => {
    const d = Date.parse(r.date) - Date.parse(date);
    return d >= 0 && d < 7 * 86400000;
  });
}
