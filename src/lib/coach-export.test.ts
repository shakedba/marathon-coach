import { describe, expect, it } from "vitest";
import { buildExport, exportAuthorized, exportRange } from "./coach-export";
import { planFor } from "./plan";

const TOKEN = "x".repeat(32);

describe("coach export", () => {
  it("needs the exact bearer token, and is off without a long enough token", () => {
    expect(exportAuthorized(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(exportAuthorized(`Bearer ${TOKEN}y`, TOKEN)).toBe(false);
    expect(exportAuthorized(TOKEN, TOKEN)).toBe(false);
    expect(exportAuthorized(null, TOKEN)).toBe(false);
    expect(exportAuthorized("Bearer short", "short")).toBe(false);
    expect(exportAuthorized("Bearer ", undefined)).toBe(false);
  });
  it("range: defaults to 21 days back and a week ahead; rejects bad dates, reversed and over 120 days", () => {
    expect(exportRange(null, null, "2026-12-12")).toEqual({ from: "2026-11-21", to: "2026-12-19" });
    expect(exportRange("2026-12-01", "2026-12-07", "2026-12-12")).toEqual({ from: "2026-12-01", to: "2026-12-07" });
    expect(exportRange("2026-12-07", "2026-12-01", "2026-12-12")).toBeNull();
    expect(exportRange("2026-13-01", null, "2026-12-12")).toBeNull();
    expect(exportRange("2026-12-01'; drop", null, "2026-12-12")).toBeNull();
    expect(exportRange("2026-01-01", "2026-12-12", "2026-12-12")).toBeNull();
  });
  it("summaries only: pace and km per activity, laps kept, no unknown provider fields", () => {
    const act = { id: "garmin:1", source: "garmin", startLocal: "2026-12-08T06:00:00", date: "2026-12-08", sport: "running", name: "Run", distanceM: 10000, movingS: 3000, avgHr: 141.4, laps: [{ distanceM: 1000, movingS: 300 }], polyline: "secret" } as any;
    const out = buildExport({ from: "2026-12-08", to: "2026-12-08" }, [planFor("2026-12-08", {})], [act], {}, []);
    expect(out.activities[0]).toMatchObject({ km: 10, paceSPerKm: 300, avgHr: 141.4, laps: [{ distanceM: 1000, movingS: 300 }] });
    expect(JSON.stringify(out)).not.toContain("secret");
    expect(out.days[0]).toMatchObject({ date: "2026-12-08", km: 10, status: null });
  });
});
