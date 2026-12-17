import { describe, expect, it } from "vitest";
import { extrasFor, mobilityOn } from "./extras";
import { applyMobilityMove, mobilityMoveTargets, type MobilityState } from "./mobility-move";
import { planWeek } from "./plan";

const WK = "2026-12-14"; // runs Mon-Thu and Sat; rest Fri and Sun
const THU = "2026-12-17";
const state = (mov: MobilityState["mov"] = {}, status: MobilityState["status"] = {}): MobilityState => ({ week: planWeek(WK, {}), mov, status });

describe("moving a skipped mobility session (17 Dec 2026)", () => {
  it("offers only later days without mobility of their own, and says when the next day already has one", () => {
    expect(mobilityMoveTargets(THU, THU, state({}, { [`${THU}:mobility`]: "skipped" }))).toEqual({ targets: ["2026-12-18", "2026-12-20"], nextHasOwn: false });
    // Wed skipped: Thursday has its own session after the run.
    expect(mobilityMoveTargets("2026-12-16", "2026-12-16", state({}, { "2026-12-16:mobility": "skipped" }))).toEqual({ targets: ["2026-12-18", "2026-12-20"], nextHasOwn: true });
  });
  it("offers nothing unless it was skipped", () => {
    expect(mobilityMoveTargets(THU, THU, state()).targets).toEqual([]);
    expect(mobilityMoveTargets(THU, THU, state({}, { [`${THU}:mobility`]: "done" })).targets).toEqual([]);
  });
  it("moves it: the skipped day loses it, the rest day gets a 10 min session", () => {
    const s = state({}, { [`${THU}:mobility`]: "skipped" });
    const r = applyMobilityMove(THU, "2026-12-18", THU, s);
    expect(r.block).toBeNull();
    expect(r.writes).toEqual([{ date: THU, on: false }, { date: "2026-12-18", on: true }]);
    const mov = Object.fromEntries(r.writes.map((w) => [w.date, w.on]));
    expect(extrasFor(THU, {}, {}, mov).some((x) => x.kind === "mobility")).toBe(false);
    expect(mobilityOn("2026-12-18", planWeek(WK, {})[4], mov)).toMatchObject({ kind: "mobility", minutes: 10, title: { en: "Mobility (10 min)" } });
    // A second move of the same session is not offered: the skipped day no longer has one.
    expect(mobilityMoveTargets(THU, THU, { ...s, mov }).targets).toEqual([]);
  });
  it("blocks days that already have mobility, earlier days and past days", () => {
    const s = state({}, { "2026-12-16:mobility": "skipped" });
    expect(applyMobilityMove("2026-12-16", THU, "2026-12-16", s).block?.en).toMatch(/can't be moved/);
    expect(applyMobilityMove("2026-12-16", "2026-12-15", "2026-12-16", s).block).not.toBeNull();
    expect(applyMobilityMove("2026-12-16", "2026-12-18", "2026-12-19", s).block).not.toBeNull();
  });
});
