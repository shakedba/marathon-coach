import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { DEFAULTS, LIMITS, PREP, REGRIP, REPS_MAX_SEC, SESSIONS, TRX, adviceFor, clockSec, customSession, itemDose, legLimit, legSets, noLegs, parseItems, parseTrxLog, progressAt, roundsCap, sideWork, suggestWork, timeline, totalSec, trxActivity, trxLogSummary, type LoggedTrx, type Session } from "./trx";
import { FLOOR, LEN, lerpPose, repPhase, skeleton, solve, type Pt } from "./trx-figure";

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const exOf = (s: Session) => s.items.map((x) => x.ex);

describe("TRX figure", () => {
  it("IK keeps limb lengths", () => {
    for (const target of [[10, 40], [5, 5], [100, 0], [0, 0.5]] as Pt[]) {
      const { joint, end } = solve([0, 0], target, LEN.thigh, LEN.shin, 1);
      expect(dist([0, 0], joint)).toBeCloseTo(LEN.thigh, 5);
      expect(dist(joint, end)).toBeCloseTo(LEN.shin, 5);
    }
  });

  it("every pose of every exercise stays in the box and above the floor", () => {
    const bad: string[] = [];
    for (const [id, e] of Object.entries(TRX)) {
      const poses = e.rig.b ? [0, 0.25, 0.5, 0.75, 1].map((t) => lerpPose(e.rig.a, e.rig.b!, t)) : [e.rig.a];
      for (const p of poses) {
        const s = skeleton(p, e.rig);
        const all = [s.head, s.neck, s.hip, ...s.near.leg, ...s.near.arm, ...s.far.leg, ...s.far.arm];
        if (all.some(([x, y]) => x < 0 || x > 200 || y < 0 || y > FLOOR + 1)) bad.push(id);
        if (s.head[1] + LEN.headR > FLOOR + 1) bad.push(`${id}: head under the floor`);
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it("standing feet stay planted through the movement", () => {
    for (const id of ["squat", "row", "chest-press", "y-fly"]) {
      const e = TRX[id];
      const a = skeleton(e.rig.a, e.rig).near.leg[2];
      const b = skeleton(e.rig.b!, e.rig).near.leg[2];
      expect(dist(a, b), id).toBeLessThan(0.5);
    }
  });

  it("a rep holds at both ends", () => {
    expect(repPhase(0)).toBe(0);
    expect(repPhase(1600 + 100)).toBe(1);
    expect(repPhase(3200)).toBe(0);
  });
});

describe("TRX content", () => {
  it("every exercise has a full how-to in both languages", () => {
    for (const [id, e] of Object.entries(TRX)) {
      for (const x of [e.name, e.target, e.setup, e.cue, e.mistake, e.easier, e.harder, ...e.steps]) {
        expect(x.he.length, id).toBeGreaterThan(1);
        expect(x.en.length, id).toBeGreaterThan(1);
      }
      expect(e.rig.b || e.hold, `${id}: needs a movement or be a hold`).toBeTruthy();
    }
  });

  it("abs (knee tuck) and the strap-assisted sit-up are in every preset session", () => {
    for (const s of SESSIONS) {
      expect(exOf(s), s.id).toContain("knee-tuck");
      expect(exOf(s), s.id).toContain("situp");
    }
  });

  it("every preset does the handles first and goes to the foot cradles once a round", () => {
    for (const s of SESSIONS) {
      const hands = exOf(s).map((id) => TRX[id].rig.strapTo === "hands");
      expect(hands, s.id).toEqual([...hands].sort((a, b) => Number(b) - Number(a)));
      expect(new Set(exOf(s)).size, s.id).toBe(s.items.length);
    }
  });

  it("full body A and B are both full sessions of about the same length", () => {
    const a = SESSIONS.find((s) => s.id === "full")!, b = SESSIONS.find((s) => s.id === "full-b")!;
    const len = (s: typeof a) => totalSec(timeline(s, DEFAULTS));
    expect(Math.abs(len(a) - len(b))).toBeLessThan(120);
    for (const area of ["legs", "upper", "core"]) expect(exOf(b).some((id) => TRX[id].area === area), area).toBe(true);
  });

  it("sessions only use known exercises; every session has leg work", () => {
    for (const s of SESSIONS) {
      for (const id of exOf(s)) expect(TRX[id], id).toBeDefined();
      expect(exOf(s).some((id) => TRX[id].area === "legs"), s.id).toBe(true);
    }
  });

  it("the upper-body day keeps its legs light: no more than 2 leg exercises, none of the hard single-leg ones", () => {
    const legs = exOf(SESSIONS.find((s) => s.id === "upper")!).filter((id) => TRX[id].area === "legs");
    expect(legs.length).toBeLessThanOrEqual(2);
    for (const id of ["bulgarian", "single-leg-squat", "sprinter-start", "hamstring-curl"]) expect(legs).not.toContain(id);
  });

  it("the lunge is a forward lunge with the back to the anchor", () => {
    const l = TRX.lunge.rig;
    expect(l.anchor[0]).toBeLessThan(l.a.hip[0]); // anchor behind (figure faces +x)
    expect(l.b!.footN[0]).toBeGreaterThan(l.a.footN[0] + 20); // front foot steps forward
  });
});

describe("timer timeline", () => {
  const light = SESSIONS.find((s) => s.id === "light")!;

  it("prep, then work/rest per exercise, both sides for one-side exercises, round rest between rounds only", () => {
    const set = { ...DEFAULTS, rounds: 2 };
    const b = timeline(light, set);
    expect(b[0]).toMatchObject({ kind: "prep", sec: PREP, ex: "squat" });
    const work = b.filter((x) => x.kind === "work");
    // 8 exercises (with the sit-up), side plank twice, 2 rounds
    expect(work).toHaveLength(18);
    expect(b.filter((x) => x.kind === "switch")).toHaveLength(2);
    expect(b.filter((x) => x.kind === "round-rest")).toHaveLength(1);
    expect(b[b.length - 1]).toMatchObject({ kind: "work", ex: "side-plank", side: 2, round: 2 });
    const sides = b.filter((x) => x.ex === "side-plank" && x.kind === "work");
    expect(sides.every((x) => x.sec === sideWork(set.work))).toBe(true);
    // rest blocks name the next exercise
    const firstRest = b.find((x) => x.kind === "rest")!;
    expect(firstRest.ex).toBe("row");
  });

  it("total time adds up", () => {
    const set = { rounds: 1, work: 40, rest: 20, roundRest: 90 };
    const moves = exOf(light).slice(1).filter((id, k) => (TRX[id].rig.strapTo === "hands") !== (TRX[exOf(light)[k]].rig.strapTo === "hands")).length;
    // 7 x 40 + 2 x 30 (side plank) + its side change + 7 rests (longer to and from the cradles) + prep
    expect(totalSec(timeline(light, set))).toBe(PREP + 7 * 40 + 2 * 30 + 15 + 7 * 20 + moves * (REGRIP - 20));
  });
});

describe("weekly advice follows the Tel Aviv outline", () => {
  it("recovery: light twice", () => expect(adviceFor("2026-12-01")).toMatchObject({ session: "light", perWeek: 2 }));
  it("build: full body, 3 rounds", () => expect(adviceFor("2026-12-22")).toMatchObject({ session: "full", perWeek: 2, rounds: 3 }));
  it("cutback and taper: once, light", () => {
    expect(adviceFor("2027-01-12")).toMatchObject({ session: "light", perWeek: 1 });
    expect(adviceFor("2027-02-09")).toMatchObject({ session: "light", perWeek: 1 });
  });
  it("nothing in the last 10 days before Tel Aviv", () => {
    for (let d = addDays("2027-02-26", -9); d <= "2027-02-26"; d = addDays(d, 1)) expect(adviceFor(d).session).toBeNull();
  });
});

describe("TRX as an alternative to planned strength", () => {
  it("every planned strength day from now to Tel Aviv offers a TRX alternative of the right kind", async () => {
    const { strengthFor } = await import("./extras");
    const { trxAlternative } = await import("./trx");
    let n = 0;
    for (let d = "2026-11-30"; d <= "2027-02-26"; d = addDays(d, 1)) {
      const x = strengthFor(d);
      if (!x) continue;
      n++;
      const alt = trxAlternative(x)!;
      expect(alt, d).not.toBeNull();
      if (x.id === "C") expect(alt.session).toBe("upper"); // C keeps the legs light
      if (x.id.startsWith("A")) expect(alt.session).toBe("light");
      if (x.id.startsWith("B")) expect(["full", "full-b"]).toContain(alt.session);
      expect(alt.rounds).toBeGreaterThanOrEqual(1);
      expect(alt.rounds).toBeLessThanOrEqual(3);
    }
    expect(n).toBeGreaterThan(20);
  });

  it("B in a taper week gets the shorter full-body version", async () => {
    const { strengthFor } = await import("./extras");
    const { trxAlternative } = await import("./trx");
    expect(trxAlternative(strengthFor("2027-02-09")!)).toEqual({ session: "full-b", rounds: 2 });
    expect(trxAlternative(strengthFor("2026-12-22")!)).toEqual({ session: "full", rounds: 3 });
  });

  it("full body A and B alternate week by week on B days", async () => {
    const { fullFor } = await import("./trx");
    expect(fullFor("2026-12-08")).toBe("full");
    expect(fullFor("2026-12-15")).toBe("full-b");
    expect(fullFor("2026-12-22")).toBe("full");
    expect(fullFor("2026-12-29")).toBe("full-b");
    expect(fullFor("2026-12-01")).toBe("full-b"); // before the build: still alternates, never throws
  });

  it("no scheduled exercise needs a mini band (the athlete has none)", async () => {
    const { strengthFor } = await import("./extras");
    const { GUIDE } = await import("./exercise-guide");
    for (let d = "2026-11-30"; d <= "2027-02-26"; d = addDays(d, 1)) {
      for (const e of strengthFor(d)?.exercises ?? []) {
        expect(GUIDE[e.id].fig.band, e.id).toBeUndefined();
        expect(e.name.en.replace("(no band)", ""), e.id).not.toMatch(/\bband\b/i);
      }
    }
  });
});

describe("coaches' rules (1 Jan 2027)", () => {
  it("leg limit: a hard run soon, then cutback and taper weeks, then the usual; none when there's no strength", () => {
    expect(legLimit("2027-01-07", true)?.max).toBe(4);
    expect(legLimit("2027-01-12", true)?.max).toBe(4); // the strictest wins
    expect(legLimit("2027-01-12", false)?.max).toBe(6);
    expect(legLimit("2027-02-10", false)?.max).toBe(6);
    expect(legLimit("2027-01-05", false)?.max).toBe(12);
    expect(legLimit("2027-02-18", true)).toBeNull();
  });

  it("leg load: both sides count once, repeats each time; the planned full body is within it", () => {
    expect(legSets(parseItems(["squat", "squat", "lunge", "row", "plank"]), 7)).toBe(21);
    for (const s of SESSIONS) expect(legSets(s.items, s.rounds), s.id).toBeLessThanOrEqual(12);
  });

  it("with a niggle, upper body + core has no leg exercise left", () => {
    const upper = SESSIONS.find((s) => s.id === "upper")!, s = noLegs(upper);
    expect(s.id).toBe("upper");
    expect(upper.items.length - s.items.length).toBe(2);
    expect(exOf(s).some((id) => TRX[id].area === "legs")).toBe(false);
  });

  it("no added rounds from 1 February until the marathon; an own workout keeps what was finished lately", () => {
    const full = SESSIONS.find((s) => s.id === "full")!, own = customSession(["squat"]);
    const log = (date: string, rounds: number, stopped = false): LoggedTrx => ({ date, session: "custom", exercises: 1, rounds, work: 40, rest: 20, minutes: 20, rpe: null, ...(stopped && { stopped: { pct: 50, round: 2, plannedMinutes: 30, reason: null } }) });
    expect(roundsCap("2027-01-31", full, 3, [], "he")).toBeNull();
    expect(roundsCap("2027-02-27", full, 3, [], "he")).toBeNull();
    expect(roundsCap("2027-02-09", full, 2, [], "he")).toBe(2);
    expect(roundsCap("2027-02-02", own, 2, [], "he")).toBe(3);
    expect(roundsCap("2027-02-02", own, 2, [log("2027-01-26", 7), log("2027-01-28", 9, true), log("2027-01-05", 10)], "he")).toBe(7);
    expect(roundsCap("2027-02-02", own, 2, [{ ...log("2027-01-26", 7), workout: { name: "אחר", items: [] } }], "he")).toBe(3);
  });
});

describe("own workout and rounds", () => {
  it("keeps the chosen order and repeats, adds nothing, and drops unknown ids", () => {
    const s = customSession(["row", "nope", "squat", "row", "row", 5, "toString", "plank"], 3);
    expect(s).toMatchObject({ id: "custom", items: [{ ex: "row" }, { ex: "squat" }, { ex: "row" }, { ex: "row" }, { ex: "plank" }], rounds: 3 });
    expect(customSession("garbage").items).toEqual([]);
  });

  it("items: one dose each, in range, and seconds only for a hold", () => {
    expect(parseItems([{ ex: "row", reps: 8 }, { ex: "row", sec: 45 }, { ex: "row", reps: 8, sec: 45 }, { ex: "plank", reps: 8 }, { ex: "plank", sec: 60 }, { ex: "row", reps: 0 }, { ex: "row", sec: 5 }, null]))
      .toEqual([{ ex: "row", reps: 8 }, { ex: "row", sec: 45 }, { ex: "row", reps: 8 }, { ex: "plank" }, { ex: "plank", sec: 60 }, { ex: "row" }, { ex: "row" }]);
    expect(parseItems(Array(40).fill("row"))).toHaveLength(LIMITS.items);
  });

  it("5 exercises x 7 rounds, with the same one back to back: every block knows its place", () => {
    const b = timeline(customSession(["row", "row", "squat", "plank", "situp"], 7), { ...DEFAULTS, rounds: 7 });
    const work = b.filter((x) => x.kind === "work");
    expect(work).toHaveLength(35);
    expect(work.slice(0, 5).map((x) => x.item)).toEqual([0, 1, 2, 3, 4]);
    expect(work[34].round).toBe(7);
    expect(b.filter((x) => x.kind === "round-rest")).toHaveLength(6);
  });

  it("a reps item isn't timed: its length is an estimate, its clock only a cap; own seconds are per side as written", () => {
    const b = timeline(customSession([{ ex: "row", reps: 10 }, { ex: "pike", reps: 8 }, { ex: "lunge", reps: 8 }, { ex: "side-plank", sec: 45 }], 1), { ...DEFAULTS, rounds: 1 });
    const work = b.filter((x) => x.kind === "work");
    expect(work.map((x) => [x.ex, x.sec, x.reps, x.side])).toEqual([
      ["row", 40, 10, undefined], ["pike", 40, 8, undefined], ["lunge", 32, 8, 1], ["lunge", 32, 8, 2], ["side-plank", 45, undefined, 1], ["side-plank", 45, undefined, 2],
    ]);
    expect(clockSec(work[0])).toBe(REPS_MAX_SEC);
    expect(clockSec(work[4])).toBe(45);
  });

  it("more rest between the handles and the cradles, and a longer side change with a foot in the cradle", () => {
    const b = timeline(customSession(["row", "squat", "plank", "bulgarian", "lunge"], 1), { ...DEFAULTS, rounds: 1 });
    expect(b.filter((x) => x.kind === "rest").map((x) => x.sec)).toEqual([20, REGRIP, REGRIP, REGRIP]); // plank -> suspended lunge joins the cradles
    expect(b.filter((x) => x.kind === "switch").map((x) => [x.ex, x.sec])).toEqual([["bulgarian", 15], ["lunge", 8]]);
    expect(b[0].sec).toBe(PREP);
    expect(timeline(customSession(["plank"]), DEFAULTS)[0].sec).toBe(REGRIP); // starts in the cradles
    expect(timeline(customSession(["bulgarian"]), DEFAULTS)[0].sec).toBe(REGRIP);
  });

  it("the dose reads right in Hebrew", () => {
    expect(itemDose({ ex: "row", reps: 8 }, "he")).toBe("8 חזרות");
    expect(itemDose({ ex: "row", reps: 1 }, "he")).toBe("חזרה אחת");
    expect(itemDose({ ex: "lunge", reps: 8 }, "he")).toBe("8 חזרות לכל צד");
    expect(itemDose({ ex: "mountain-climber", reps: 10 }, "he")).toBe("10 חזרות לכל צד");
    expect(itemDose({ ex: "mountain-climber", sec: 30 }, "he")).toBe("30 שנ'");
    expect(itemDose({ ex: "plank", sec: 60 }, "he")).toBe("60 שנ' החזקה");
    expect(itemDose({ ex: "row" }, "he")).toBe("");
  });

  it("an empty custom workout has no timeline", () => {
    expect(timeline(customSession([]), DEFAULTS)).toEqual([]);
  });

  it("round rest names the round that is about to start", () => {
    const b = timeline(customSession(["squat", "row"], 3), { ...DEFAULTS, rounds: 3 });
    const rr = b.filter((x) => x.kind === "round-rest");
    expect(rr.map((x) => x.round)).toEqual([2, 3]);
    expect(rr.every((x) => x.ex === "squat")).toBe(true);
  });
});

describe("TRX log and progression", () => {
  const base = { session: "full", exercises: 10, rounds: 3, work: 40, rest: 20, minutes: 30 };

  it("accepts a valid finished workout and rejects bad or out-of-range input", async () => {
    const { parseTrxLog } = await import("./trx");
    expect(parseTrxLog({ ...base, date: "2026-12-22", rpe: 6, markStrength: true }, "2026-12-22")).toEqual({ log: { ...base, date: "2026-12-22", rpe: 6 }, markStrength: true });
    expect(parseTrxLog({ ...base, date: "2026-12-22", rpe: null }, "2026-12-22")?.log.rpe).toBeNull();
    expect(parseTrxLog({ ...base, date: "2026-12-23" }, "2026-12-22")).toBeNull(); // future
    expect(parseTrxLog({ ...base, date: "2026-11-01" }, "2026-12-22")).toBeNull(); // too old
    expect(parseTrxLog({ ...base, date: "2026-12-22", rpe: 11 }, "2026-12-22")).toBeNull();
    expect(parseTrxLog({ ...base, date: "2026-12-22", session: "drop table" }, "2026-12-22")).toBeNull();
    expect(parseTrxLog({ ...base, date: "2026-12-22", work: 40.5 }, "2026-12-22")).toBeNull();
    expect(parseTrxLog("x", "2026-12-22")).toBeNull();
  });

  const log = (date: string, work: number, rpe: number | null) => ({ ...base, date, work, rpe });

  it("two easy workouts in a build week -> one step up", async () => {
    const { suggestWork } = await import("./trx");
    const s = suggestWork([log("2026-12-24", 40, 4), log("2026-12-22", 40, 5)], 40, "2026-12-26");
    expect(s).toMatchObject({ work: 45, dir: "up" });
  });

  it("no step up in recovery or taper weeks, or if the easy ones were at another work time", async () => {
    const { suggestWork } = await import("./trx");
    expect(suggestWork([log("2026-12-01", 40, 3), log("2026-11-30", 40, 3)], 40, "2026-12-02")).toBeNull(); // recovery
    expect(suggestWork([log("2027-02-10", 40, 3), log("2027-02-09", 40, 3)], 40, "2027-02-11")).toBeNull(); // taper
    expect(suggestWork([log("2026-12-24", 35, 4), log("2026-12-22", 35, 4)], 40, "2026-12-26")).toBeNull();
  });

  it("a very hard workout -> one step down, in any phase; old ratings are ignored", async () => {
    const { suggestWork } = await import("./trx");
    expect(suggestWork([log("2027-02-10", 45, 9)], 45, "2027-02-11")).toMatchObject({ work: 40, dir: "down" });
    expect(suggestWork([log("2026-11-01", 45, 9)], 45, "2026-12-26")).toBeNull();
    expect(suggestWork([log("2026-12-24", 30, 9)], 30, "2026-12-26")).toBeNull(); // already at the bottom
  });
});

describe("TRX is the default strength workout (18 Dec 2026)", () => {
  it("Tuesday B -> full body 3 rounds, Thursday C -> upper + core 1 round", async () => {
    const { asTrx, strengthFor } = await import("./extras");
    const tue = asTrx(strengthFor("2026-12-22")!);
    expect(tue.trx).toMatchObject({ session: "full", rounds: 3, work: 40, rest: 20 });
    expect(tue.title.he).toBe("TRX · כל הגוף A (3 סבבים)");
    expect(tue.minutes).toBe(41);
    expect(tue.classic?.id).toBe("B"); // the classic session stays one tap away
    const thu = asTrx(strengthFor("2026-12-24")!);
    expect(thu.trx).toMatchObject({ session: "upper", rounds: 1 });
    expect(thu.title.he).toBe("TRX · עליון + ליבה (סבב אחד)");
    expect(thu.minutes).toBe(12);
    expect(thu.trx?.href).toContain("2026-12-24");
  });

  it("B+P keeps the plyometrics, before the TRX, once", async () => {
    const { asTrx, PLYO, PLYO_MINUTES, strengthFor } = await import("./extras");
    const { toGarminStrength } = await import("./garmin/mappers");
    const x = asTrx(strengthFor("2027-01-05")!);
    expect(x.classic?.id).toBe("B+P");
    expect(x.pre).toEqual(PLYO);
    expect(x.minutes).toBe(41 + PLYO_MINUTES);
    const steps = toGarminStrength(x).workoutSegments[0].workoutSteps;
    expect(steps.slice(0, PLYO.length).map((s: { type: string }) => s.type)).toEqual(PLYO.map(() => "ExecutableStepDTO"));
    expect(steps[PLYO.length].type).toBe("RepeatGroupDTO");
    expect(steps.map((s: { stepOrder: number }) => s.stepOrder)).toEqual([...PLYO.map((_, i) => i + 1), PLYO.length + 1]);
    expect(asTrx(strengthFor("2026-12-22")!).pre).toBeUndefined();
  });

  it("every planned day has a TRX version; per-side and hold doses read right", async () => {
    const { asTrx, extrasFor, strengthFor } = await import("./extras");
    for (let d = "2026-11-30"; d <= "2027-02-26"; d = addDays(d, 1)) {
      const x = strengthFor(d);
      if (!x) continue;
      const t = asTrx(x);
      expect(t.trx, d).toBeDefined();
      expect(extrasFor(d, {}).find((e) => e.kind === "strength")?.title).toEqual(t.title);
      for (const e of t.exercises) {
        expect(TRX[e.id], `${d} ${e.id}`).toBeDefined();
        if (TRX[e.id].perSide) expect(e.dose.he).toBe("30 שנ' לכל צד");
        else if (TRX[e.id].hold) expect(e.dose.he).toBe("40 שנ' החזקה");
        else expect(e.dose.he).toBe("40 שנ'");
      }
    }
  });

  it("with a niggle: upper body + core without legs, at most 2 rounds, no hops, no dumbbell session instead", async () => {
    const { asTrx, strengthFor } = await import("./extras");
    const { toGarminStrength } = await import("./garmin/mappers");
    const tue = asTrx(strengthFor("2027-01-05")!, true);
    expect(tue.title.he).toBe("TRX · עליון + ליבה, בלי רגליים (2 סבבים)");
    expect(tue.trx).toMatchObject({ session: "upper", rounds: 2 });
    expect(tue.pre).toBeUndefined();
    expect(tue.classic).toBeUndefined();
    expect(tue.exercises.some((e) => TRX[e.id].area === "legs")).toBe(false);
    const steps = toGarminStrength(tue).workoutSegments[0].workoutSteps;
    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ type: "RepeatGroupDTO", numberOfIterations: 2 });
    expect(steps[0].workoutSteps).toHaveLength(9);
    expect(asTrx(strengthFor("2027-01-07")!, true).title.he).toBe("TRX · עליון + ליבה, בלי רגליים (סבב אחד)");
  });

  it("a niggle covers 3 days, also next to an illness; not the workout it came from", async () => {
    const { hasNiggle, strengthCaution } = await import("./extras");
    const sun = [{ date: "2027-01-03", reason: "niggle" }, { date: "2027-01-04", reason: "ill" }];
    expect(["2027-01-02", "2027-01-03", "2027-01-05", "2027-01-06", "2027-01-07"].map((d) => hasNiggle(sun, d))).toEqual([false, true, true, true, false]);
    expect(strengthCaution(sun, "2027-01-05")?.en).toMatch(/skip strength/);
    expect(hasNiggle(sun, "2027-01-03", true)).toBe(false);
    expect(hasNiggle(sun, "2027-01-05", true)).toBe(true);
  });

  it("a niggle caution says the legs need rest", async () => {
    const { strengthCaution } = await import("./extras");
    expect(strengthCaution([{ date: "2026-12-22", reason: "niggle" }], "2026-12-24")?.legs).toBe(true);
    expect(strengthCaution([{ date: "2026-12-22", reason: "ill" }], "2026-12-24")?.legs).toBeUndefined();
  });
});

describe("stopping a TRX workout early", () => {
  const blocks = () => timeline(SESSIONS.find((s) => s.id === "full")!, DEFAULTS);

  it("nothing done yet -> 0%, so there is nothing to save", async () => {
    const { progressAt } = await import("./trx");
    const b = blocks();
    expect(b[0].kind).toBe("prep");
    expect(progressAt(b, 0, b[0].sec * 500).pct).toBe(0);
  });

  it("counts work done, names the round, and caps below 100", async () => {
    const { progressAt } = await import("./trx");
    const b = blocks();
    const work = b.filter((x) => x.kind === "work");
    const total = work.reduce((a, x) => a + x.sec, 0);
    // Stopped at the start of round 2 (in the round rest): all of round 1 is done.
    const rr = b.findIndex((x) => x.kind === "round-rest");
    const r1 = work.filter((x) => x.round === 1).reduce((a, x) => a + x.sec, 0);
    const p = progressAt(b, rr, b[rr].sec * 1000);
    expect(p.pct).toBe(Math.round((r1 / total) * 100));
    expect(p.round).toBe(1);
    expect(p.plannedMinutes).toBe(41);
    expect(p.minutes).toBe(Math.round(b.slice(0, rr).reduce((a, x) => a + x.sec, 0) / 60));
    // Halfway through the last work block: still under 100.
    const last = b.map((x) => x.kind).lastIndexOf("work");
    const q = progressAt(b, last, (b[last].sec / 2) * 1000);
    expect(q.round).toBe(3);
    expect(q.pct).toBeLessThanOrEqual(99);
    expect(q.pct).toBeGreaterThan(90);
    // A sliver of work counts as 1%, not 0.
    const first = b.findIndex((x) => x.kind === "work");
    expect(progressAt(b, first, b[first].sec * 1000 - 1000).pct).toBe(1);
  });

  const base = { date: "2026-12-22", session: "full", exercises: 10, rounds: 3, work: 40, rest: 20, minutes: 14, rpe: 6 };
  const stopped = { pct: 33, round: 2, plannedMinutes: 39, reason: "time" };

  it("the log keeps a valid stop, and rejects a bad one whole", async () => {
    const { parseTrxLog } = await import("./trx");
    expect(parseTrxLog({ ...base, stopped }, "2026-12-22")?.log.stopped).toEqual(stopped);
    expect(parseTrxLog({ ...base, stopped: { ...stopped, reason: null } }, "2026-12-22")?.log.stopped?.reason).toBeNull();
    expect(parseTrxLog({ ...base, stopped: null }, "2026-12-22")?.log.stopped).toBeUndefined();
    for (const bad of [
      { ...stopped, pct: 0 }, { ...stopped, pct: 100 }, { ...stopped, pct: 33.5 },
      { ...stopped, round: 4 }, { ...stopped, round: 0 },
      { ...stopped, plannedMinutes: 0 },
      { ...stopped, reason: "bored" }, "x",
    ]) expect(parseTrxLog({ ...base, stopped: bad }, "2026-12-22"), JSON.stringify(bad)).toBeNull();
  });

  it("a slow workout stopped early can take longer than planned", () => {
    const log = parseTrxLog({ ...base, minutes: 45, stopped }, "2026-12-22")!.log;
    expect(trxLogSummary(log, "he")).toBe("נעצר אחרי 45 דק' (סבב 2/3) · מאמץ 6/10 · זמן");
  });

  it("the time really spent wins over the estimate; a reps block done slowly never counts as more than itself", () => {
    const b = timeline(customSession([{ ex: "row", reps: 10 }, "squat"], 1), { ...DEFAULTS, rounds: 1 });
    const p = progressAt(b, 1, 100_000, 7 * 60_000); // 200 s into 10 reps
    expect(p.minutes).toBe(7);
    expect(p.pct).toBe(50);
    expect(progressAt(b, 1, REPS_MAX_SEC * 1000).pct).toBe(0);
  });

  it("a stopped workout never counts as easy, but a very hard one still steps down", async () => {
    const { suggestWork } = await import("./trx");
    const l = (date: string, rpe: number, s?: typeof stopped) => ({ ...base, date, minutes: 30, rpe, stopped: s ? { ...s, reason: s.reason as "time" } : null });
    expect(suggestWork([l("2026-12-24", 4), l("2026-12-22", 4)], 40, "2026-12-26")).toMatchObject({ dir: "up" });
    expect(suggestWork([l("2026-12-24", 4, stopped), l("2026-12-22", 4)], 40, "2026-12-26")).toBeNull();
    expect(suggestWork([l("2026-12-24", 9, stopped)], 40, "2026-12-26")).toMatchObject({ work: 35, dir: "down" });
  });

  it("the day card summary says where it stopped, the effort and the reason", async () => {
    const { trxLogSummary } = await import("./trx");
    const l = { ...base, stopped: { ...stopped, reason: "pain" as const } };
    expect(trxLogSummary(l, "he")).toBe("נעצר אחרי 14 מתוך 39 דק' (סבב 2/3) · מאמץ 6/10 · כאב");
    expect(trxLogSummary({ ...base, minutes: 39 }, "he")).toBe("TRX · כל הגוף A · 39 דק' · מאמץ 6/10");
    expect(trxLogSummary({ ...base, minutes: 39, rpe: null }, "en")).toBe("TRX · Full body A · 39 min");
  });
});

describe("an own workout in the log (1 Jan 2027)", () => {
  const items = [{ ex: "row", reps: 8 }, { ex: "row", reps: 8 }, { ex: "squat" }];
  const raw = { date: "2026-12-22", session: "custom", exercises: 3, rounds: 7, work: 40, rest: 20, minutes: 30, rpe: 4, exIds: ["row", "row", "squat"], workout: { name: "  קצר ", items } };

  it("keeps its name, doses and repeats, so later edits don't change the past", () => {
    const log = parseTrxLog(raw, "2026-12-22")!.log;
    expect(log).toMatchObject({ rounds: 7, exIds: ["row", "row", "squat"], workout: { name: "קצר", items } });
    expect(trxLogSummary(log, "he")).toBe("TRX · קצר · 30 דק' · מאמץ 4/10");
    const a = trxActivity(log, "2026-12-22T07:00:00", "he");
    expect(a.name).toBe("TRX · קצר");
    expect(a.description).toContain("חתירה TRX 8 חזרות · חתירה TRX 8 חזרות · סקוואט TRX");
    expect(a.description).not.toContain("40 שנ'"); // it has its own doses
    expect(parseTrxLog({ ...raw, session: "full" }, "2026-12-22")!.log.workout).toBeUndefined();
  });

  it("the log takes everything the player allows, and nothing beyond", () => {
    expect(parseTrxLog({ ...raw, exercises: LIMITS.items, rounds: LIMITS.rounds, minutes: LIMITS.minutes }, "2026-12-22")).not.toBeNull();
    expect(parseTrxLog({ ...raw, rounds: LIMITS.rounds + 1 }, "2026-12-22")).toBeNull();
  });

  it("says nothing about the work time when it has reps or own times", () => {
    const l = (date: string, workout: typeof raw.workout | null) => ({ ...raw, date, workout });
    expect(suggestWork([l("2026-12-24", raw.workout), l("2026-12-22", raw.workout)], 40, "2026-12-26")).toBeNull();
    expect(suggestWork([l("2026-12-24", null), l("2026-12-22", null)], 40, "2026-12-26")).toMatchObject({ dir: "up" });
  });
});
