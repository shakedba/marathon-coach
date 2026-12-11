import { describe, expect, it } from "vitest";
import { buildDay, choiceError, DAY_KINDS, planWeek, type DayChoice } from "./plan";
import { isHard } from "./rebalance";
import { checkWeek, parseChoice, suggestWeek } from "./week-plan";

const W28 = "2026-12-28"; // outline: 70 km, "5×1 km @ threshold, medium-long 14, long 26 with last 8 @ MP"
const prev = planWeek("2026-12-21", {}); // 63 km, longest 23 (half marathon)
const empty = planWeek(W28, {});
const ok = (cs: (DayChoice | null)[], today = "2026-12-27") => checkWeek(W28, cs, prev, empty, today);
const base = (): DayChoice[] => [
  { kind: "easy", km: 10 }, { kind: "intervals", km: 12, x: 6 }, { kind: "rest", km: 0 },
  { kind: "strides", km: 10, x: 6 }, { kind: "recovery", km: 6 }, { kind: "longmp", km: 26, x: 6 }, { kind: "rest", km: 0 },
];

describe("weeks written in the app", () => {
  it("the suggestion follows the outline: 6 runs, cruise reps, medium-long Thursday, long 26 with last 8 @ MP, total 70", () => {
    const s = suggestWeek(W28, prev);
    expect(s[5]).toEqual({ kind: "longmp", km: 26, x: 8 });
    expect(s[1]).toEqual({ kind: "cruise", km: 12, x: 5 });
    expect(s[3]).toEqual({ kind: "easy", km: 14 });
    expect(s.map((c) => c.kind).filter((k) => k === "rest")).toHaveLength(1);
    expect(s[6].kind).toBe("rest");
    for (const c of s) expect(choiceError(c), JSON.stringify(c)).toBeNull();
    expect(s.reduce((a, c) => a + c.km, 0)).toBe(70);
    expect(suggestWeek("2027-01-04", prev)[1]).toEqual({ kind: "mp", km: 18, x: 14 });
  });
  it("a sound week passes; its days are built with steps that add up", () => {
    const r = ok(base());
    expect(r.block).toBeNull();
    expect(r.km).toBe(64);
    expect(r.week.map((w) => w.date)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(r.week[5]).toMatchObject({ type: "long", km: 26, key: true });
  });
  it("blocks weeks in code, race weeks, finished weeks and bad days; past days keep what they were", () => {
    expect(checkWeek("2026-12-14", base(), prev, planWeek("2026-12-14", {}), "2026-12-10").block?.en).toMatch(/approved plan/);
    expect(checkWeek("2027-02-22", base(), prev, planWeek("2027-02-22", {}), "2027-02-20").block?.en).toMatch(/Race week/);
    expect(ok(base(), "2027-01-04").block?.en).toMatch(/over/);
    const mid = ok(base(), "2026-12-30");
    expect(mid.block).toBeNull();
    expect(mid.week.slice(0, 2)).toEqual(empty.slice(0, 2));
    expect(mid.week[2].date).toBe("2026-12-30");
    expect(ok([null, null, ...base().slice(2)], "2026-12-30").block).toBeNull();
    expect(ok([...base().slice(0, 6), null]).block?.en).toMatch(/Pick a workout/);
    const bad = base();
    bad[1] = { kind: "intervals", km: 8, x: 8 };
    expect(ok(bad).block?.en).toMatch(/Too short/);
  });
  it("warns: off the outline, +10% on last week, long +3 km and over 35%, hard back to back, too many hard days, no rest", () => {
    const cs = base();
    cs[0] = { kind: "tempo", km: 14, x: 6 };
    cs[2] = { kind: "easy", km: 8 };
    cs[6] = { kind: "mp", km: 12, x: 8 };
    cs[5] = { kind: "long", km: 30 };
    const w = ok(cs).warnings.map((x) => x.en).join(" | ");
    expect(w).toMatch(/outline/);
    expect(w).toMatch(/Up \d+ km on last week/);
    expect(w).toMatch(/Longest run 30 km, 7 km more/);
    expect(w).toMatch(/Two hard days in a row \(28\/12, 29\/12\)/);
    expect(w).toMatch(/4 hard days/);
    expect(w).toMatch(/No rest day/);
    const short = base();
    short[0] = { kind: "easy", km: 5 }; short[3] = { kind: "strides", km: 5, x: 6 };
    expect(ok(short).warnings.map((x) => x.en).join(" ")).toMatch(/over 35%/);
  });
  it("taper weeks must not go up", () => {
    const tp = checkWeek("2027-02-08", base(), planWeek("2027-02-01", {}), planWeek("2027-02-08", {}), "2027-02-07");
    expect(tp.warnings.map((x) => x.en).join(" ")).toMatch(/Taper/);
  });
  it("reads form fields strictly", () => {
    expect(parseChoice("rest", "", "")).toEqual({ kind: "rest", km: 0 });
    expect(parseChoice("tempo", "12", "5")).toEqual({ kind: "tempo", km: 12, x: 5 });
    expect(parseChoice("sprint", "5", "")).toBeNull();
    expect(choiceError(parseChoice("easy", "", "")!)).not.toBeNull();
    expect(choiceError({ kind: "easy", km: 8.5 })).not.toBeNull();
    expect(buildDay("2026-12-28", { kind: "mp", km: 18, x: 14 }).steps!.reduce((a, s: any) => a + (s.distM ?? 0), 0)).toBe(18000);
  });
  it("every valid day is built with steps that add up to its distance (timed reps and strides at ~5:00/km)", () => {
    const est = (steps: any[]): number => steps.reduce((a, st) => a + (st.kind === "repeat" ? st.times * est(st.steps) : (st.distM ?? 0) + (st.timeS ? (st.timeS / 300) * 1000 : 0)), 0);
    let checked = 0;
    for (const { kind } of DAY_KINDS) {
      if (kind === "rest") continue;
      for (let x = 2; x <= 20; x++) for (let km = 3; km <= 38; km++) {
        const c: DayChoice = { kind, km, x };
        if (choiceError(c)) continue;
        const w = buildDay("2026-12-28", c);
        expect(w.km).toBe(km);
        if (w.steps) expect(Math.abs(est(w.steps) - km * 1000), `${kind} ${km} km x${x}`).toBeLessThanOrEqual(150);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(500);
  });
  it("quality days and long runs count as hard; easy, recovery and strides don't", () => {
    const hard = DAY_KINDS.filter((k) => k.kind !== "rest").filter((k) => isHard(buildDay("2026-12-28", { kind: k.kind, km: 20 }))).map((k) => k.kind);
    expect(hard.sort()).toEqual(["cruise", "intervals", "long", "longmp", "mp", "tempo", "threshold"]);
  });
});
