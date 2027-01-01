import { describe, expect, it } from "vitest";
import { checkChatChanges, sameCard, parseChanges, weeksTouched, type ChatChange } from "./chat-plan";
import { planWeek } from "./plan";

const TODAY = "2026-12-21"; // Monday
const load = (changes: ChatChange[]) => Object.fromEntries(weeksTouched(changes).map((ws) => [ws, planWeek(ws, {})]));
const check = (changes: ChatChange[], today = TODAY) => checkChatChanges(changes, load(changes), today);

describe("parseChanges", () => {
  it("reads set and swap entries", () => {
    expect(parseChanges([{ action: "set", date: "2026-12-22", kind: "easy", km: "8" }, { action: "swap", date: "2026-12-23", with: "2026-12-24" }])).toEqual([
      { action: "set", date: "2026-12-22", kind: "easy", km: 8 },
      { action: "swap", date: "2026-12-23", with: "2026-12-24" },
    ]);
    expect(parseChanges([{ action: "set", date: "2026-12-22", kind: "rest" }])).toEqual([{ action: "set", date: "2026-12-22", kind: "rest", km: 0 }]);
  });
  it("rejects anything malformed", () => {
    expect(parseChanges([])).toBeNull();
    expect(parseChanges("x")).toBeNull();
    expect(parseChanges([{ action: "delete", date: "2026-12-22" }])).toBeNull();
    expect(parseChanges([{ action: "set", date: "2026-12-22", kind: "sprint", km: 8 }])).toBeNull();
    expect(parseChanges([{ action: "set", date: "22/12", kind: "easy", km: 8 }])).toBeNull();
    expect(parseChanges([{ action: "set", date: "2026-12-22", kind: "easy", km: "lots" }])).toBeNull();
    expect(parseChanges([{ action: "swap", date: "2026-12-22" }])).toBeNull();
    expect(parseChanges(Array.from({ length: 11 }, (_, i) => ({ action: "set", date: `2027-01-${String(i + 1).padStart(2, "0")}`, kind: "rest" })))).toBeNull();
  });
});

describe("checkChatChanges", () => {
  it("swap inside a week: both days change, saved as a pair that 'back to plan' reverts together", () => {
    const r = check([{ action: "swap", date: "2026-12-22", with: "2026-12-23" }]);
    expect(r.block).toBeNull();
    expect(r.writes.map((x) => [x.w.date, x.reason])).toEqual([
      ["2026-12-22", "swap:2026-12-23"],
      ["2026-12-23", "swap:2026-12-22"],
    ]);
    const before = planWeek("2026-12-21", {});
    expect(r.writes[0].w.type).toBe(before[2].type);
    expect(r.writes[1].w.type).toBe(before[1].type);
    expect(r.lines.map((l) => l.date)).toEqual(["2026-12-22", "2026-12-23"]);
    expect(r.weeks).toEqual([{ weekStart: "2026-12-21", before: 62, after: 62 }]);
  });

  it("set builds the same workout as a week written in the app", () => {
    const r = check([{ action: "set", date: "2026-12-30", kind: "cruise", km: 12, x: 5 }]);
    expect(r.block).toBeNull();
    expect(r.writes[0]).toMatchObject({ reason: "chat:set", w: { date: "2026-12-30", type: "tempo", km: 12, key: true } });
  });

  it("set to rest", () => {
    const r = check([{ action: "set", date: "2026-12-24", kind: "rest", km: 0 }]);
    expect(r.block).toBeNull();
    expect(r.writes[0].w).toMatchObject({ type: "rest", km: 0 });
  });

  it("warns like a change by hand: a hard day next to the half marathon", () => {
    const r = check([{ action: "set", date: "2026-12-24", kind: "tempo", km: 10, x: 5 }]);
    expect(r.block).toBeNull();
    expect(r.warnings.map((w) => w.en).join(" ")).toMatch(/Two hard days in a row/);
  });

  it("swap across weeks checks both weeks", () => {
    const r = check([{ action: "swap", date: "2026-12-26", with: "2026-12-29" }]);
    expect(r.block).toBeNull();
    expect(r.weeks.map((w) => w.weekStart)).toEqual(["2026-12-21", "2026-12-28"]);
    expect(r.writes.find((x) => x.w.date === "2026-12-29")!.w.km).toBe(6);
    expect(r.writes.find((x) => x.w.date === "2026-12-26")!.w.type).toBe("rest");
  });

  it("blocks past days, days beyond the horizon, race day, race week moves, invalid workouts and repeated days", () => {
    expect(check([{ action: "set", date: "2026-12-20", kind: "easy", km: 8 }]).block?.en).toMatch(/past/);
    expect(check([{ action: "set", date: "2027-02-20", kind: "easy", km: 8 }]).block?.en).toMatch(/days ahead/);
    expect(check([{ action: "set", date: "2027-02-26", kind: "easy", km: 8 }], "2027-02-22").block?.en).toMatch(/Race day/);
    expect(check([{ action: "set", date: "2027-02-23", kind: "easy", km: 8 }], "2027-02-22").block?.en).toMatch(/Race week/);
    expect(check([{ action: "set", date: "2026-12-22", kind: "easy", km: 2 }]).block?.en).toMatch(/3-38 km/);
    expect(check([{ action: "set", date: "2026-12-22", kind: "easy", km: 8 }, { action: "swap", date: "2026-12-22", with: "2026-12-24" }]).block?.en).toMatch(/only once/);
    expect(check([{ action: "swap", date: "2026-12-22", with: "2026-12-22" }]).block).not.toBeNull();
    expect(check([{ action: "swap", date: "2027-01-01", with: "2027-01-02" }]).block?.en).toMatch(/both rest/);
  });

  it("nothing is checked against a week that wasn't loaded", () => {
    expect(checkChatChanges([{ action: "set", date: "2026-12-30", kind: "easy", km: 8 }], {}, TODAY).block?.en).toMatch(/not loaded/);
  });

  it("sameCard: a changed day or warning makes the card outdated; key order and other days of the week don't", () => {
    const change = [{ action: "set" as const, date: "2026-12-24", kind: "tempo" as const, km: 10, x: 5 }];
    const shown = check(change);
    const stored = { lines: shown.lines.map((l) => ({ after: { he: l.after.he, en: l.after.en }, before: l.before, date: l.date })), warnings: shown.warnings };
    expect(sameCard(stored, check(change))).toBe(true);
    expect(sameCard({ ...stored, warnings: [] }, check(change))).toBe(false);
    expect(sameCard({ ...stored, lines: [{ ...stored.lines[0], before: { en: "x", he: "אחר" } }] }, check(change))).toBe(false);
  });
});
