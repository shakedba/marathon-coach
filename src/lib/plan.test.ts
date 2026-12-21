import { describe, expect, it } from "vitest";
import { isRaceDay, planFor } from "./plan";

describe("isRaceDay", () => {
  it("is true only on race dates", () => {
    expect(isRaceDay("2026-11-20")).toBe(true);
    expect(isRaceDay("2027-02-26")).toBe(true);
    expect(isRaceDay("2026-11-19")).toBe(false);
    expect(isRaceDay("2026-11-21")).toBe(false);
  });

  it("the plan still shows the marathon on race day (only the Garmin push skips it)", () => {
    expect(planFor("2026-11-20", {}).type).toBe("race");
  });
});

describe("Tel Aviv weeks (approved 30 Nov and 5 Dec 2026)", () => {
  it("weeks of 14 and 21 Dec (11 Dec 2026, more ambitious): 5 km test, Wednesday runs, half marathon as the long run", async () => {
    const { basePlanFor } = await import("./plan");
    const dist = (steps: any[]): number => steps.reduce((a, s) => a + (s.kind === "repeat" ? s.times * dist(s.steps) : s.distM ?? 0), 0);
    const est = (steps: any[]): number => steps.reduce((a, s) => a + (s.kind === "repeat" ? s.times * est(s.steps) : (s.distM ?? 0) + (s.timeS ? (s.timeS / 300) * 1000 : 0)), 0);
    // 13 Dec 2026 (athlete: no chest strap yet): tempo on 15 Dec, the 5 km test moved to 22 Dec.
    // 21 Dec 2026 (athlete: strap only from Wednesday): easy 6 on Tue 22 Dec, the test on Wed 23 Dec.
    expect(basePlanFor("2026-12-15")).toMatchObject({ type: "tempo", km: 12, key: true });
    expect(dist(basePlanFor("2026-12-15").steps!)).toBe(12000);
    expect(basePlanFor("2026-12-22")).toMatchObject({ type: "easy", km: 6 });
    const test = basePlanFor("2026-12-23");
    expect(test).toMatchObject({ type: "fast", km: 11, key: true });
    expect(test.steps!.some((s) => s.kind === "active" && s.distM === 5000)).toBe(true);
    expect(Math.abs(est(test.steps!) - 11000)).toBeLessThanOrEqual(150);
    expect(basePlanFor("2026-12-16").type).toBe("easy"); // Wednesdays are free now
    expect(basePlanFor("2026-12-19")).toMatchObject({ type: "long", km: 20 });
    // Half marathon Fri 25 Dec: a long run, not a race (no taper, no race-week lock), lap button at the start line.
    const hm = basePlanFor("2026-12-25");
    expect(hm).toMatchObject({ type: "long", km: 23, key: true });
    expect(hm.steps!.filter((s) => !("distM" in s) && !("timeS" in s) && s.kind !== "repeat")).toHaveLength(1);
    expect(dist(hm.steps!)).toBe(23100);
    expect(basePlanFor("2026-12-26")).toMatchObject({ type: "easy", km: 6 });
    expect(basePlanFor("2026-12-14").type).toBe("easy");
    expect(basePlanFor("2026-12-28").type).toBe("rest");
  });
  it("strides are watch steps inside the run's distance, not after it (11 Dec 2026: the watch never prompted them)", async () => {
    const { TLV_PLAN } = await import("./plan");
    const est = (steps: any[]): number => steps.reduce((a, s) => a + (s.kind === "repeat" ? s.times * est(s.steps) : (s.distM ?? 0) + (s.timeS ? (s.timeS / 300) * 1000 : 0)), 0);
    const strides = TLV_PLAN.filter((w) => w.date >= "2026-12-14" && w.steps?.some((s: any) => s.kind === "repeat" && s.steps[0].timeS === 20) && w.type === "easy");
    expect(strides.length).toBeGreaterThan(0);
    for (const w of strides) {
      expect((w.steps![0] as any).distM, w.date).toBeLessThan(w.km * 1000 - 1500);
      expect(w.steps!.at(-1)!.kind, w.date).toBe("cooldown");
      expect(Math.abs(est(w.steps!) - w.km * 1000), w.date).toBeLessThanOrEqual(150);
    }
  });
  it("8 Dec threshold minutes: 6 reps and the cool-down fill the planned 10 km (5 Dec 2026, approved)", async () => {
    const { basePlanFor } = await import("./plan");
    const w = basePlanFor("2026-12-08");
    expect(w).toMatchObject({ type: "fast", km: 10, key: true });
    // timed reps at ~5:00/km: 6 × (1 + 2 min) ≈ 3.6 km
    const est = (steps: any[]): number => steps.reduce((a, s) => a + (s.kind === "repeat" ? s.times * est(s.steps) : (s.distM ?? 0) + (s.timeS ? (s.timeS / 300) * 1000 : 0)), 0);
    expect(est(w.steps!)).toBe(10000);
    expect(w.steps!.find((s) => s.kind === "cooldown")).toMatchObject({ distM: 3400 });
  });
  it("weeks in code: rest Sunday, totals match the outline; 5 runs with Wed rest until 13 Dec, 5 runs on 14 Dec (rest Fri after the test), 6 on 21 Dec", async () => {
    const { TLV_PLAN, TLV_OUTLINE, basePlanFor } = await import("./plan");
    for (const monday of ["2026-11-30", "2026-12-07"]) {
      const days = Array.from({ length: 7 }, (_, i) => basePlanFor(new Date(Date.parse(monday) + i * 864e5).toISOString().slice(0, 10)));
      expect(days.filter((d) => d.type !== "rest")).toHaveLength(5);
      expect(days[2].type, `${monday} Wed`).toBe("rest");
      expect(days[6].type, `${monday} Sun`).toBe("rest");
      const sat = days[5];
      expect(Math.max(...days.map((d) => d.km))).toBe(sat.km);
      const total = days.reduce((a, d) => a + d.km, 0);
      // 4 Dec 2026 (athlete): Thu 8 km skipped, Fri 5 -> 10 km easy. Planned 46, actually run 38 (under the outline's 41).
      const changed = monday === "2026-11-30" ? 5 : 0;
      expect(total).toBe(TLV_OUTLINE.find((w) => w.weekStart === monday)!.km + changed);
    }
    for (const [monday, runs] of [["2026-12-14", 5], ["2026-12-21", 6]] as const) {
      const days = Array.from({ length: 7 }, (_, i) => basePlanFor(new Date(Date.parse(monday) + i * 864e5).toISOString().slice(0, 10)));
      expect(days.filter((d) => d.type !== "rest"), monday).toHaveLength(runs);
      expect(days[6].type, `${monday} Sun`).toBe("rest");
      expect(days.reduce((a, d) => a + d.km, 0), monday).toBe(TLV_OUTLINE.find((w) => w.weekStart === monday)!.km);
    }
    expect(TLV_PLAN.length).toBe(28);
  });

  it("recovery week is easy only; every run has an HR cap and a pace", async () => {
    const { TLV_PLAN } = await import("./plan");
    for (const w of TLV_PLAN.filter((x) => x.type !== "rest")) {
      if (w.date !== "2026-12-23") expect(w.hrCap, w.date).toBeGreaterThan(0); // the 5 km test is all-out
      expect(w.pace, w.date).toBeDefined();
      if (w.date <= "2026-12-06") expect(w.type, w.date).toBe("easy");
    }
  });

  it("stride and threshold-minute sessions convert to Garmin workouts with repeat groups", async () => {
    const { TLV_PLAN } = await import("./plan");
    const { toGarminWorkout } = await import("./garmin/mappers");
    for (const w of TLV_PLAN.filter((x) => x.steps?.some((s) => s.kind === "repeat"))) {
      const g = toGarminWorkout(w);
      const steps = g.workoutSegments[0].workoutSteps;
      expect(steps.some((s: { type: string }) => s.type === "RepeatGroupDTO"), w.date).toBe(true);
    }
  });

  it("Tel Aviv goal is set: 3:36 at 5:07/km", async () => {
    const { RACES } = await import("./plan");
    expect(RACES.find((r) => r.id === "tlv-2027")).toMatchObject({ goalPace: 307, goalTime: "3:36:00" });
  });
});
