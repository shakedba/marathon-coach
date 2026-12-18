import { describe, expect, it } from "vitest";
import { strengthFor, strengthOn } from "./extras";
import { planWeek } from "./plan";
import { addChoices, applyStrengthEdit, missedStrength, parseStrengthOp, strengthMoveTargets, strengthOpKey, type StrengthState } from "./strength-edit";

const state = (ws: string, sov: StrengthState["sov"] = {}, status: StrengthState["status"] = {}): StrengthState => ({ week: planWeek(ws, {}), sov, status });

describe("strength schedule changes", () => {
  it("4 Dec 2026: Thursday's session moved to Friday (approved by the athlete)", () => {
    expect(strengthFor("2026-12-03")).toBeNull();
    expect(strengthFor("2026-12-04")?.id).toBe("A");
    expect(strengthFor("2026-12-01")?.id).toBe("A");
  });
  it("the athlete's own change wins over the schedule", () => {
    expect(strengthOn("2026-12-08", {})?.id).toBe("B");
    expect(strengthOn("2026-12-08", { "2026-12-08": null })).toBeNull();
    expect(strengthOn("2026-12-09", { "2026-12-09": "C" })?.id).toBe("C");
  });
});

describe("applyStrengthEdit", () => {
  const WS = "2026-12-07"; // Tue B, Thu C
  it("brings a missed session from earlier in the week to today", () => {
    const s = state(WS);
    expect(missedStrength("2026-12-11", "2026-12-11", s)).toEqual(["2026-12-08", "2026-12-10"]);
    const r = applyStrengthEdit("2026-12-11", { kind: "bring", from: "2026-12-10" }, "2026-12-11", s);
    expect(r.block).toBeNull();
    expect(r.writes).toEqual([{ date: "2026-12-10", id: null }, { date: "2026-12-11", id: "C" }]);
  });
  it("a session done in part counts as done: not missed, nothing to bring", () => {
    const s = state(WS, {}, { "2026-12-08:strength": "partial", "2026-12-10:strength": "skipped" });
    expect(missedStrength("2026-12-11", "2026-12-11", s)).toEqual(["2026-12-10"]);
  });
  it("a session skipped today can go to a later day; one not answered yet can't", () => {
    const skipped = state(WS, {}, { "2026-12-10:strength": "skipped" });
    // Tuesday's B is past and was never done, so it stays on the list too.
    expect(missedStrength("2026-12-11", "2026-12-10", skipped)).toEqual(["2026-12-08", "2026-12-10"]);
    expect(missedStrength("2026-12-11", "2026-12-10", state(WS))).toEqual(["2026-12-08"]);
    const r = applyStrengthEdit("2026-12-11", { kind: "bring", from: "2026-12-10" }, "2026-12-10", skipped);
    expect(r.block).toBeNull();
    expect(r.writes).toEqual([{ date: "2026-12-10", id: null }, { date: "2026-12-11", id: "C" }]);
  });
  it("offers the later days of the week after a skip, flagging warnings (17 Dec 2026)", () => {
    // Thu 10 Dec: C skipped. Friday: no warning (C has no heavy leg work); Saturday is the long run (strength after it).
    expect(strengthMoveTargets("2026-12-10", "2026-12-10", state(WS, {}, { "2026-12-10:strength": "skipped" }))).toEqual([
      { date: "2026-12-11", warn: false },
      { date: "2026-12-12", warn: true },
      { date: "2026-12-13", warn: false },
    ]);
    // Tue 8 Dec: B skipped. Wed is next to Thursday's C (two days in a row); Fri is the day before the long run.
    const tue = strengthMoveTargets("2026-12-08", "2026-12-08", state(WS, {}, { "2026-12-08:strength": "skipped" }));
    expect(tue.map((x) => x.date)).toEqual(["2026-12-09", "2026-12-11", "2026-12-12", "2026-12-13"]);
    expect(tue.find((x) => x.date === "2026-12-09")?.warn).toBe(true);
    expect(tue.find((x) => x.date === "2026-12-11")?.warn).toBe(true);
    // Nothing to offer unless it was skipped.
    expect(strengthMoveTargets("2026-12-08", "2026-12-08", state(WS))).toEqual([]);
    expect(strengthMoveTargets("2026-12-08", "2026-12-08", state(WS, {}, { "2026-12-08:strength": "done" }))).toEqual([]);
  });
  it("a session that was done is not missed", () => {
    expect(missedStrength("2026-12-11", "2026-12-11", state(WS, {}, { "2026-12-10:strength": "done" }))).toEqual(["2026-12-08"]);
  });
  it("adds and removes, blocks past days, doubles and the last 10 days before a race", () => {
    const s = state(WS);
    expect(applyStrengthEdit("2026-12-09", { kind: "add", id: "A" }, "2026-12-09", s).writes).toEqual([{ date: "2026-12-09", id: "A" }]);
    expect(applyStrengthEdit("2026-12-08", { kind: "remove" }, "2026-12-08", s).writes).toEqual([{ date: "2026-12-08", id: null }]);
    expect(applyStrengthEdit("2026-12-08", { kind: "remove" }, "2026-12-09", s).block?.en).toMatch(/Past/);
    expect(applyStrengthEdit("2026-12-08", { kind: "add", id: "A" }, "2026-12-08", s).block?.en).toMatch(/already/);
    expect(applyStrengthEdit("2027-02-20", { kind: "add", id: "C" }, "2027-02-20", state("2027-02-15")).block?.en).toMatch(/10 days/);
  });
  it("warns on strength two days in a row and on leg work the day before a long run", () => {
    const wed = applyStrengthEdit("2026-12-09", { kind: "add", id: "C" }, "2026-12-09", state(WS));
    expect(wed.warnings.some((w) => w.en.includes("two days in a row"))).toBe(true);
    const fri = applyStrengthEdit("2026-12-11", { kind: "add", id: "B" }, "2026-12-11", state(WS, { "2026-12-10": null }));
    expect(fri.warnings.some((w) => w.en.includes("Tomorrow is"))).toBe(true);
  });
  it("offers this week's sessions, and parses only valid ops", () => {
    expect(addChoices("2026-12-11", state(WS))).toEqual(["B", "C"]);
    expect(addChoices("2026-11-29", state("2026-11-23"))).toEqual(["A"]);
    for (const k of ["remove", "add-B+P", "bring-2026-12-10"]) expect(strengthOpKey(parseStrengthOp(k)!)).toBe(k);
    expect(parseStrengthOp("add-Z")).toBeNull();
    expect(parseStrengthOp("bring-x")).toBeNull();
  });
});
