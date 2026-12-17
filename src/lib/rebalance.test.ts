import { describe, expect, it } from "vitest";
import { planFor, planWeek, HAIFA_PLAN } from "./plan";
import { matchWeek, proposeRebalance, weekKm } from "./rebalance";
import type { Activity } from "./types";
import { applyEdit, parseOp, postponeTargets } from "./edit";
import { ORIG_TAPER as O } from "./test-fixtures";
import { isHard } from "./rebalance";

const W5 = "2026-08-17";
const W16 = "2026-11-02";
const W18 = "2026-11-16";

describe("plan", () => {
  it("has 18 weeks ending with the Haifa marathon on Fri 20 Nov", () => {
    expect(HAIFA_PLAN.length).toBe(18 * 7);
    const race = HAIFA_PLAN.find((w) => w.type === "race" && w.km === 42.2);
    expect(race?.date).toBe("2026-11-20");
  });
  it("adjusted W16 (4 Nov): hills Tue, Wed dropped, Thu/Fri easy, long Sat, ~56 km", () => {
    const w = planWeek(W16, {});
    expect(w.map((x) => x.type)).toEqual(["easy", "hills", "rest", "easy", "easy", "long", "rest"]);
    expect(weekKm(w)).toBe(56);
    expect(w[4].km).toBe(6);
  });
  it("taper W16-W18 respects load rules: no back-to-back hard days, nothing hard the day before a long run or race", () => {
    for (const ws of [W16, "2026-11-09", W18]) {
      const w = planWeek(ws, {});
      for (let i = 1; i < w.length; i++) {
        expect(isHard(w[i - 1]) && isHard(w[i]), `${w[i - 1].date}/${w[i].date}`).toBe(false);
      }
    }
    expect(planWeek("2026-11-09", {}).map((x) => x.type)).toEqual(["easy", "mp", "rest", "fast", "easy", "long", "rest"]);
    expect(planFor("2026-11-19", {}).type).toBe("rest"); // race eve stays rest
    expect(planFor("2026-11-18", {}).type).toBe("rest");
  });
});

describe("rebalance", () => {
  it("drops a missed easy run", () => {
    const p = proposeRebalance(planWeek(W5, {}), W5, "time", W5);
    expect(p.changes).toHaveLength(0);
  });

  it("moves a missed key session once to a later easy day, shortened, without raising the week", () => {
    const week = planWeek(W5, {});
    const p = proposeRebalance(week, "2026-08-18", "time", "2026-08-18");
    expect(p.changes).toHaveLength(1);
    const c = p.changes[0];
    expect(c.date).toBe("2026-08-19");
    expect(c.to.type).toBe("tempo");
    expect(c.to.km).toBeLessThan(week[1].km);
    const after = week.map((w) => (w.date === c.date ? c.to : w.date === "2026-08-18" ? { ...w, km: 0 } : w));
    expect(weekKm(after)).toBeLessThanOrEqual(weekKm(week));
  });

  it("rule 7: weather and 'other' are handled exactly like no time (key session moved, easy run dropped)", () => {
    const week = planWeek(W5, {});
    const asTime = proposeRebalance(week, "2026-08-18", "time", "2026-08-18");
    for (const r of ["rain", "heat", "wind", "weather", "other"] as const) {
      const p = proposeRebalance(week, "2026-08-18", r, "2026-08-18");
      expect(p.changes, r).toEqual(asTime.changes);
      expect(p.summary, r).toEqual(asTime.summary);
      expect(p.trigger.reason).toBe(r);
      expect(proposeRebalance(week, W5, r, W5).changes, r).toHaveLength(0);
    }
  });

  it("never creates back-to-back hard days (missed Fri MP before Sat long -> dropped)", () => {
    const p = proposeRebalance(planWeek(W5, {}), "2026-08-21", "time", "2026-08-21");
    expect(p.changes).toHaveLength(0);
  });

  it("taper: missed key sessions are dropped", () => {
    const p = proposeRebalance(planWeek(W16, O), "2026-11-04", "time", "2026-11-04");
    expect(p.changes).toHaveLength(0);
    expect(p.summary.en).toMatch(/Taper/);
  });

  it("ill: next 2 days easy and the long run cut ~25%", () => {
    const p = proposeRebalance(planWeek(W16, O), W16, "ill", W16);
    const tue = p.changes.find((c) => c.date === "2026-11-03");
    const wed = p.changes.find((c) => c.date === "2026-11-04");
    const sat = p.changes.find((c) => c.date === "2026-11-07");
    expect(tue?.to.type).toBe("easy");
    expect(wed?.to.type).toBe("easy");
    expect(sat?.to.km).toBe(18);
  });

  it("ill reported late: only days within 2 days of the illness change; today's long run is only cut 25%", () => {
    const W15 = "2026-10-26";
    const p = proposeRebalance(planWeek(W15, {}), "2026-10-28", "ill", "2026-10-31");
    expect(p.changes).toHaveLength(1);
    expect(p.changes[0].date).toBe("2026-10-31");
    expect(p.changes[0].to.type).toBe("long");
    expect(p.changes[0].to.km).toBe(26.5);
  });

  it("fever: rest 2 days", () => {
    const p = proposeRebalance(planWeek(W16, O), W16, "fever", W16);
    expect(p.changes.slice(0, 2).every((c) => c.to.type === "rest")).toBe(true);
  });

  it("niggle: no quality left in the week", () => {
    const p = proposeRebalance(planWeek(W16, O), W16, "niggle", W16);
    expect(p.changes.every((c) => c.to.type === "easy")).toBe(true);
    expect(p.changes.length).toBeGreaterThanOrEqual(3);
  });

  it("race week is locked", () => {
    const p = proposeRebalance(planWeek(W18, O), W18, "ill", W18);
    expect(p.changes).toHaveLength(0);
  });
});

describe("matchWeek", () => {
  const act = (date: string, km: number): Activity => ({
    id: "garmin:" + date, source: "garmin", startLocal: date + "T05:30:00", date, sport: "running", name: "Run", distanceM: km * 1000, movingS: km * 310,
  });
  it("classifies done / partial / missed / extra / future", () => {
    const week = planWeek(W16, O);
    const m = matchWeek(week, [act("2026-11-02", 10), act("2026-11-03", 3), act("2026-11-05", 6)], {}, "2026-11-06");
    expect(m.map((d) => d.state)).toEqual(["done", "partial", "missed", "extra", "today", "future", "future"]);
  });
  it("a session run on the next (rest) day counts as moved", () => {
    const week = planWeek(W16, O);
    const m = matchWeek(week, [act("2026-11-05", 12)], {}, "2026-11-06");
    expect(m[2].state).toBe("moved");
    expect(m[3].state).toBe("moved");
  });
});

describe("manual edits (checkEdit / applyEdit)", () => {
  const W17 = "2026-11-09";
  it("warns when a move creates two hard days in a row", () => {
    const r = applyEdit(planWeek(W16, O), "2026-11-04", { kind: "move", to: "2026-11-02" }, "2026-11-02");
    expect(r.block).toBeNull();
    expect(r.warnings.some((w) => w.en.includes("Two hard days"))).toBe(true);
    expect(r.writes.map((x) => [x.w.date, x.w.type, x.reason])).toEqual([
      ["2026-11-02", "mp", "swap:2026-11-04"],
      ["2026-11-04", "easy", "swap:2026-11-02"],
    ]);
    expect(r.writes[0].w.notes?.en.startsWith("Moved from 2026-11-04")).toBe(true);
  });
  it("blocks past days, other weeks and race day", () => {
    expect(applyEdit(planWeek(W16, O), "2026-11-04", { kind: "move", to: "2026-11-02" }, "2026-11-03").block?.en).toMatch(/Past/);
    expect(applyEdit(planWeek(W16, O), "2026-11-07", { kind: "move", to: "2026-11-09" }, "2026-11-02").block?.en).toMatch(/same week/);
    expect(applyEdit(planWeek(W18, O), "2026-11-20", { kind: "rest" }, "2026-11-16").block).not.toBeNull();
    expect(applyEdit(planWeek(W18, O), "2026-11-18", { kind: "move", to: "2026-11-20" }, "2026-11-16").block).not.toBeNull();
  });
  it("race week: only easier/shorter/rest", () => {
    expect(applyEdit(planWeek(W18, O), "2026-11-16", { kind: "move", to: "2026-11-17" }, "2026-11-16").block?.en).toMatch(/Race week/);
    expect(applyEdit(planWeek(W18, O), "2026-11-17", { kind: "add", km: 6 }, "2026-11-16").block?.en).toMatch(/Race week/);
    const r = applyEdit(planWeek(W18, O), "2026-11-16", { kind: "short" }, "2026-11-16");
    expect(r.block).toBeNull();
    expect(r.writes[0].w.km).toBe(6);
  });
  it("adding a run in the taper warns (>10% and taper)", () => {
    const r = applyEdit(planWeek(W17, O), "2026-11-12", { kind: "add", km: 10 }, "2026-11-09");
    expect(r.block).toBeNull();
    expect(r.writes[0].w).toMatchObject({ type: "easy", km: 10, date: "2026-11-12" });
    expect(r.warnings.map((w) => w.en).join(" ")).toMatch(/more than 10%.*Taper/);
  });
  it("resting a key session warns; making it easy keeps it under 10 km", () => {
    const rest = applyEdit(planWeek(W16, O), "2026-11-07", { kind: "rest" }, "2026-11-02");
    expect(rest.warnings.some((w) => w.en.includes("key session"))).toBe(true);
    const easy = applyEdit(planWeek(W16, O), "2026-11-07", { kind: "easy" }, "2026-11-02");
    expect(easy.writes[0].w).toMatchObject({ type: "easy", km: 10, hrCap: 145 });
  });
  it("warns when moving a session that was already moved", () => {
    const first = applyEdit(planWeek(W16, O), "2026-11-07", { kind: "move", to: "2026-11-06" }, "2026-11-02");
    const ov = Object.fromEntries(first.writes.map((x) => [x.w.date, x.w]));
    const again = applyEdit(planWeek(W16, { ...O, ...ov }), "2026-11-06", { kind: "move", to: "2026-11-08" }, "2026-11-02");
    expect(again.warnings.some((w) => w.en.includes("already moved"))).toBe(true);
  });
  it("a run day can become an easy run of a chosen distance (warns when it drops a key session)", () => {
    const r = applyEdit(planWeek(W16, O), "2026-11-07", { kind: "add", km: 8 }, "2026-11-02");
    expect(r.block).toBeNull();
    expect(r.writes).toEqual([expect.objectContaining({ reason: "edit:easy-km", w: expect.objectContaining({ type: "easy", km: 8, date: "2026-11-07" }) })]);
    expect(r.warnings.some((w) => w.en.includes("key session"))).toBe(true);
    // 4 Dec 2026: Friday 10 km easy after a skipped Thursday is offered and passes without a block.
    const fri = applyEdit(planWeek("2026-11-30", {}), "2026-12-05", { kind: "add", km: 12 }, "2026-12-04");
    expect(fri.block).toBeNull();
    expect(fri.writes[0].w).toMatchObject({ type: "easy", km: 12 });
    expect(applyEdit(planWeek("2026-11-30", {}), "2026-12-04", { kind: "add", km: 10 }, "2026-12-04").block?.en).toMatch(/already/);
  });
  it("parses only valid ops", () => {
    expect(parseOp("add-8")).toEqual({ kind: "add", km: 8 });
    expect(parseOp("add-20")).toBeNull();
    expect(parseOp("move-2026-11-03")).toEqual({ kind: "move", to: "2026-11-03" });
    expect(parseOp("move-x")).toBeNull();
    expect(parseOp("postpone-2026-12-18")).toEqual({ kind: "postpone", to: "2026-12-18" });
    expect(parseOp("postpone-2026-12")).toBeNull();
    expect(parseOp("drop table")).toBeNull();
  });
});

// 17 Dec 2026 (athlete): after a skip, offer to move the session to the next day or another day.
describe("postponing a skipped session (applyEdit postpone / postponeTargets)", () => {
  const WK = "2026-12-14"; // Mon 8 easy, Tue tempo, Wed 6 recovery, Thu 10 easy + strides, Fri rest, Sat 20 long (4 @ MP), Sun rest
  const THU = "2026-12-17";
  const pp = (from: string, to: string, today: string, ov = {}) => applyEdit(planWeek(WK, ov), from, { kind: "postpone", to }, today);
  const en = (r: { warnings: { en: string }[] }) => r.warnings.map((w) => w.en).join(" | ");

  it("moves the session to the next day, the skipped day turns to rest, and the week never grows", () => {
    const week = planWeek(WK, {});
    const r = pp(THU, "2026-12-18", THU);
    expect(r.block).toBeNull();
    expect(r.writes.map((x) => [x.w.date, x.w.type, x.reason])).toEqual([
      [THU, "rest", "postpone:2026-12-18"],
      ["2026-12-18", "easy", "postpone:2026-12-17"],
    ]);
    const moved = r.writes[1].w;
    expect(moved).toMatchObject({ km: week[3].km, title: week[3].title, steps: week[3].steps });
    expect(moved.notes?.en.startsWith(`Moved from ${THU} by you.`)).toBe(true);
    expect(moved.notes?.en).toContain(week[3].notes!.en); // the workout's own cues stay
    expect(weekKm(r.after)).toBeLessThanOrEqual(weekKm(week));
    // Friday was the rest day before Saturday's long run.
    expect(en(r)).toMatch(/18\/12 was the rest day before 20 km/);
  });

  it("warns when the target day's own run is dropped, louder for a key session", () => {
    const tue = "2026-12-15";
    expect(en(pp(tue, "2026-12-16", tue))).toMatch(/6 km recovery \(16\/12\) is dropped/);
    expect(en(pp(THU, "2026-12-19", THU))).toMatch(/drops a key session \(20 km/);
  });

  it("a day already past keeps what it was: only the target day is written", () => {
    const r = pp("2026-12-16", THU, THU);
    expect(r.block).toBeNull();
    expect(r.writes.map((x) => [x.w.date, x.w.type, x.reason])).toEqual([[THU, "easy", "postpone:2026-12-16"]]);
    expect(r.after.find((w) => w.date === "2026-12-16")?.type).toBe("rest");
    expect(weekKm(r.after)).toBeLessThan(weekKm(planWeek(WK, {})));
  });

  it("blocks earlier or past days, other weeks, rest days and race week", () => {
    expect(pp(THU, "2026-12-16", "2026-12-15").block?.en).toMatch(/later day in the same week/);
    expect(pp("2026-12-14", "2026-12-16", THU).block?.en).toMatch(/Past/);
    expect(applyEdit(planWeek("2026-12-21", {}), "2026-12-26", { kind: "postpone", to: "2026-12-28" }, "2026-12-26").block?.en).toMatch(/same week/);
    expect(pp("2026-12-18", "2026-12-19", "2026-12-18").block?.en).toMatch(/Nothing to move/);
    expect(applyEdit(planWeek(W18, O), "2026-11-16", { kind: "postpone", to: "2026-11-17" }, "2026-11-16").block?.en).toMatch(/Race week/);
  });

  it("taper and a session that was already moved get a warning", () => {
    const tue = "2026-11-10";
    expect(en(applyEdit(planWeek("2026-11-09", O), tue, { kind: "postpone", to: "2026-11-11" }, tue))).toMatch(/Taper: a missed session/);
    const first = pp(THU, "2026-12-18", THU);
    const ov = Object.fromEntries(first.writes.map((x) => [x.w.date, x.w]));
    expect(en(pp("2026-12-18", "2026-12-20", "2026-12-18", ov))).toMatch(/already moved once/);
  });

  it("offers the later days of the week, flagging the ones with a warning", () => {
    const week = planWeek(WK, {});
    expect(postponeTargets(week, THU, "time", THU)).toEqual([
      { date: "2026-12-18", warn: true }, // rest day before the long run
      { date: "2026-12-19", warn: true }, // drops the long run
      { date: "2026-12-20", warn: false },
    ]);
    expect(postponeTargets(week, "2026-12-16", "rain", THU).map((x) => x.date)).toEqual([THU, "2026-12-18", "2026-12-19", "2026-12-20"]);
  });

  it("offers nothing after ill / fever / niggle, for a run that happened, or once the session was moved", () => {
    const week = planWeek(WK, {});
    for (const r of ["ill", "fever", "niggle"] as const) expect(postponeTargets(week, THU, r, THU)).toEqual([]);
    expect(postponeTargets(week, THU, "time", THU, true)).toEqual([]);
    expect(postponeTargets(week, THU, undefined, THU)).toEqual([]);
    expect(postponeTargets(week, "2026-12-20", "time", "2026-12-20")).toEqual([]); // Sunday: no later day this week
    const r = pp("2026-12-16", THU, THU);
    const moved = planWeek(WK, Object.fromEntries(r.writes.map((x) => [x.w.date, x.w])));
    expect(postponeTargets(moved, "2026-12-16", "time", THU)).toEqual([]);
    // A key session the rebalance proposal already moved is not offered again either.
    const p = proposeRebalance(week, "2026-12-15", "time", "2026-12-15");
    const accepted = planWeek(WK, Object.fromEntries(p.changes.map((c) => [c.date, c.to])));
    expect(p.changes.length).toBe(1);
    expect(postponeTargets(accepted, "2026-12-15", "time", "2026-12-15")).toEqual([]);
  });
});
