import { describe, expect, it } from "vitest";
import { strengthFor, strengthOn } from "./extras";
import { planWeek } from "./plan";
import { addChoices, applyStrengthEdit, missedStrength, parseStrengthOp, strengthOpKey, type StrengthState } from "./strength-edit";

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
