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

describe("Tel Aviv weeks (approved 30 Nov 2026)", () => {
  it("first two weeks: 5 runs, rest Wed + Sun, long run Saturday, totals match the outline", async () => {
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
    expect(TLV_PLAN.length).toBe(14);
  });

  it("recovery week is easy only; every run has an HR cap and a pace", async () => {
    const { TLV_PLAN } = await import("./plan");
    for (const w of TLV_PLAN.filter((x) => x.type !== "rest")) {
      expect(w.hrCap, w.date).toBeGreaterThan(0);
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
