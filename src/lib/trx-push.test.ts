import { describe, expect, it } from "vitest";
import { garminManualActivity } from "./garmin/mappers";
import { canWrite, STRAVA_SCOPE } from "./strava/client";
import { parseStartLocal, parseTrxLog, trxActivity, TRX } from "./trx";
import { FORM } from "./trx-form";

const base = { session: "full", exercises: 11, rounds: 3, work: 40, rest: 20, minutes: 38 };

describe("coach's form cues", () => {
  it("every TRX exercise has at least 5 cues, including breathing, in both languages", () => {
    for (const id of Object.keys(TRX)) {
      const f = FORM[id];
      expect(f, id).toBeDefined();
      expect(f.length, id).toBeGreaterThanOrEqual(5);
      expect(f.some((x) => x.part === "breath"), id).toBe(true);
      for (const x of f) { expect(x.cue.he.length, id).toBeGreaterThan(5); expect(x.cue.en.length, id).toBeGreaterThan(5); }
      expect(new Set(f.map((x) => x.part)).size, `${id}: one cue per body part`).toBe(f.length);
    }
    for (const id of Object.keys(FORM)) expect(TRX[id], id).toBeDefined();
  });
});

describe("sending a TRX workout to Garmin / Strava", () => {
  it("start time: local, on a valid day, not in the future, at most 2 weeks back", () => {
    expect(parseStartLocal("2026-11-30T07:05", "2026-11-30")).toBe("2026-11-30T07:05:00");
    expect(parseStartLocal("2026-11-30T07:05:09", "2026-11-30")).toBe("2026-11-30T07:05:09");
    expect(parseStartLocal("2026-11-30T09:00", "2026-11-30", "2026-11-30T08:00:00")).toBeNull(); // future
    expect(parseStartLocal("2026-12-01T07:00", "2026-11-30")).toBeNull();
    expect(parseStartLocal("2026-11-01T07:00", "2026-11-30")).toBeNull();
    expect(parseStartLocal("2026-11-30T25:00", "2026-11-30")).toBeNull();
    expect(parseStartLocal("2026-11-30 07:00", "2026-11-30")).toBeNull();
    expect(parseStartLocal(5, "2026-11-30")).toBeNull();
  });

  it("the log keeps a start time only on the workout's day, and only known exercise ids, repeats kept", () => {
    const v = parseTrxLog({ ...base, date: "2026-11-30", startLocal: "2026-11-30T07:00:00", exIds: ["squat", "nope", "squat", "situp"] }, "2026-11-30")!;
    expect(v.log.startLocal).toBe("2026-11-30T07:00:00");
    expect(v.log.exIds).toEqual(["squat", "squat", "situp"]);
    expect(parseTrxLog({ ...base, date: "2026-11-29", startLocal: "2026-11-30T07:00:00" }, "2026-11-30")!.log.startLocal).toBeUndefined();
  });

  it("builds a strength activity: name, description with the exercises, length from the log", () => {
    const a = trxActivity({ ...base, date: "2026-11-30", rpe: 7, exIds: ["squat", "situp"] }, "2026-11-30T07:00:00", "he");
    expect(a.name).toBe("TRX · כל הגוף A");
    expect(a.durationSec).toBe(38 * 60);
    expect(a.description).toContain("RPE 7/10");
    expect(a.description).toContain("סקוואט TRX");
    expect(a.description).toContain("כפיפות בטן בעזרת הרצועה");
    expect(a.description).not.toContain("נעצר");
  });

  it("a workout stopped early goes up with the minutes actually done and says so", () => {
    const stopped = { pct: 33, round: 2, plannedMinutes: 39, reason: "tired" as const };
    const he = trxActivity({ ...base, date: "2026-11-30", minutes: 14, rpe: null, stopped }, "2026-11-30T07:00:00", "he");
    expect(he.durationSec).toBe(14 * 60);
    expect(he.description).toContain("נעצר מוקדם: כ-33% מהאימון (סבב 2 מתוך 3) · עייפות");
    const en = trxActivity({ ...base, date: "2026-11-30", minutes: 14, rpe: null, stopped: { ...stopped, reason: null } }, "2026-11-30T07:00:00", "en");
    expect(en.description).toContain("Stopped early: about 33% of the workout (round 2 of 3)");
  });

  it("Garmin payload is a private manual strength_training activity in Israel time", () => {
    const p = garminManualActivity({ name: "TRX", description: "d", startLocal: "2026-11-30T07:00:00", durationSec: 1800 });
    expect(p.activityTypeDTO.typeKey).toBe("strength_training");
    expect(p.accessControlRuleDTO.typeKey).toBe("private");
    expect(p.timeZoneUnitDTO.unitKey).toBe("Asia/Jerusalem");
    expect(p.summaryDTO).toEqual({ startTimeLocal: "2026-11-30T07:00:00.0", distance: 0, duration: 1800 });
  });

  it("Strava: asks for write access, and knows when it was granted", () => {
    expect(STRAVA_SCOPE).toContain("activity:write");
    expect(canWrite("read,activity:read_all,activity:write")).toBe(true);
    expect(canWrite("read,activity:read_all")).toBe(false);
    expect(canWrite(null)).toBe(false);
  });
});
