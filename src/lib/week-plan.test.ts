import { describe, expect, it } from "vitest";
import { addDays } from "./dates";
import { buildDay, choiceError, DAY_KINDS, planWeek, TLV_OUTLINE, type DayChoice } from "./plan";
import { isHard, matchWeek } from "./rebalance";
import type { Activity, DayStatus } from "./types";
import { adaptWeek, checkWeek, draftMonday, parseChoice, projectWeek, suggestWeek } from "./week-plan";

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
    expect(w).toMatch(/Up \d+ km on the week before/);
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

describe("the draft fits the week before it", () => {
  const W4 = "2027-01-04"; // outline 78: MP 14, medium-long 16, long 30
  const plan = [10, 12, 6, 14, 6, 26].map((km, i) => buildDay(addDays(W28, i), i === 1 ? { kind: "cruise", km, x: 5 } : i === 5 ? { kind: "longmp", km, x: 8 } : { kind: "easy", km }));
  plan[0] = buildDay(W28, { kind: "easy", km: 6 }); // 70 km
  plan.push(buildDay(addDays(W28, 6), { kind: "rest", km: 0 }));
  const run = (i: number, km: number): Activity => ({ id: `garmin:${i}-${km}`, source: "garmin", startLocal: `${addDays(W28, i)}T06:00:00`, date: addDays(W28, i), sport: "running", name: "", distanceM: km * 1000, movingS: km * 330 });
  const status = (i: number, s: Partial<DayStatus>): Record<string, DayStatus> => ({ [addDays(W28, i)]: { date: addDays(W28, i), status: "done", ...s } });
  const draft = (kms: number[], st: Record<string, DayStatus> = {}, today = W4, monday = W4) =>
    adaptWeek(monday, suggestWeek(monday, plan), matchWeek(plan, kms.flatMap((km, i) => (km ? [run(i, km)] : [])), st, today), today);
  const total = (cs: DayChoice[]) => cs.reduce((a, c) => a + c.km, 0);
  const full = [6, 12, 6, 14, 6, 26];

  it("is the next week from Friday, the current one until Thursday", () => {
    expect(draftMonday("2026-12-31")).toBe(W28);
    for (const d of ["2027-01-01", "2027-01-02", "2027-01-03", W4]) expect(draftMonday(d)).toBe(W4);
  });
  it("the suggestion itself meets the outline", () => {
    for (const [m, km] of [[W4, 78], ["2027-01-11", 65], ["2027-01-18", 86], ["2027-02-08", 72]] as const) expect(total(suggestWeek(m, plan))).toBe(km);
  });
  it("on Friday, with everything run so far, nothing changes: the rest of the week counts as planned", () => {
    const d = draft(full.slice(0, 4), {}, "2027-01-01");
    expect(d.reasons).toEqual([]);
    expect(total(d.choices)).toBe(78);
    expect(projectWeek(matchWeek(plan, [run(0, 6)], {}, "2027-01-01"), "2027-01-01").pendingKm).toBe(32);
  });
  it("a short week lowers the next to the same share of the outline, keeps the quality session, and never raises", () => {
    const d = draft([6, 12, 0, 12, 6, 26]); // 62 of 70
    expect(total(d.choices)).toBe(69);
    expect(d.choices[1]).toEqual({ kind: "mp", km: 18, x: 14 });
    expect(total(draft([12, 15, 12, 16, 10, 30]).choices)).toBe(78);
    // No cliff: one more km run moves the next week by 4 km at most.
    const at = Array.from({ length: 31 }, (_, i) => total(draft([6, 12, 6, i / 2, 6, 26]).choices));
    at.slice(1).forEach((km, i) => expect(km - at[i]).toBeLessThanOrEqual(4));
  });
  it("is judged against the outline, so a week already cut doesn't bounce back", () => {
    const cut = plan.map((w) => ({ ...w, km: w.km / 2 }));
    const days = matchWeek(cut, full.map((km, i) => run(i, km / 2)), {}, W4);
    expect(total(adaptWeek(W4, suggestWeek(W4, cut), days, W4).choices)).toBeLessThanOrEqual(46);
  });
  it("after a short cutback week the next one keeps the same share", () => {
    const cutback = Array.from({ length: 7 }, (_, i) => buildDay(addDays("2027-01-11", i), i === 5 ? { kind: "long", km: 22 } : i === 6 ? { kind: "rest", km: 0 } : { kind: "easy", km: 8 }));
    const days = matchWeek(cutback, [], {}, "2027-01-18").map((d, i) => ({ ...d, actualKm: [8, 8, 8, 8, 0, 20, 0][i] })); // 52 of 65
    expect(total(adaptWeek("2027-01-18", suggestWeek("2027-01-18", cutback), days, "2027-01-18").choices)).toBe(68);
  });
  it("far too little running: easy only, and a long run at most 3 km over the longest", () => {
    const d = draft([6, 0, 0, 14, 0, 0]);
    expect(d.choices.every((c) => ["rest", "easy", "recovery", "long"].includes(c.kind))).toBe(true);
    expect(d.choices[5].km).toBeLessThanOrEqual(17);
    expect(total(d.choices)).toBeLessThanOrEqual(25);
  });
  it("ill, fever and niggle: easy only, within their limits; two days of rest after a fever", () => {
    for (const [reason, max] of [["ill", 58], ["fever", 54], ["niggle", 66]] as const) {
      const d = draft(full, status(6, { status: "skipped", reason }));
      expect(total(d.choices)).toBeLessThanOrEqual(max);
      expect(d.choices.some((c) => ["mp", "longmp", "strides"].includes(c.kind))).toBe(false);
      if (reason === "fever") expect(d.choices.slice(0, 2).map((c) => c.kind)).toEqual(["rest", "rest"]);
      expect(d.choices[5].km).toBeLessThanOrEqual(reason === "fever" ? 21 : reason === "ill" ? 22 : 25);
    }
  });
  it("two signs of fatigue take 10% off, one doesn't", () => {
    expect(total(draft(full, status(0, { feel: 7 })).choices)).toBe(78);
    expect(total(draft(full, { ...status(0, { feel: 7 }), ...status(5, { feel: 9 }) }).choices)).toBe(70);
  });
  it("a long run cut short holds the next one; done early it isn't counted twice; done without a file counts as planned", () => {
    expect(draft([6, 12, 6, 14, 6, 19]).choices[5]).toMatchObject({ kind: "long" });
    expect(draft([6, 12, 6, 14, 6, 19]).choices[5].km).toBeLessThanOrEqual(22);
    // The same when the athlete first edited the long run down, also before it is run.
    const edited = plan.map((w, i) => (i === 5 ? { ...w, km: 15 } : w));
    const thu = [6, 12, 6, 14].map((km, i) => run(i, km));
    const before = matchWeek(edited, thu, {}, "2027-01-01");
    expect(adaptWeek(W4, suggestWeek(W4, edited), before, "2027-01-01").choices[5].km).toBeLessThanOrEqual(18);
    expect(projectWeek(before, "2027-01-01").week[5].km).toBe(15); // Thursday's planned 14 isn't "the long run, early"
    const early = projectWeek(matchWeek(plan, [run(4, 26)], {}, "2027-01-01"), "2027-01-01");
    expect(early.week[5].km).toBe(0);
    expect(draft(full.slice(0, 5), status(5, {})).reasons).toEqual([]);
  });
  it("every outline week stays valid at any share, and a week cut on purpose isn't warned for being short", () => {
    for (const o of TLV_OUTLINE.filter((x) => x.weekStart >= W4 && x.weekStart < "2027-02-22")) {
      for (let pct = 0; pct <= 100; pct += 5) {
        const d = draft(full.map((km) => (km * pct) / 100), {}, W4, o.weekStart);
        for (const c of d.choices) expect(choiceError(c), `${o.weekStart} ${pct}% ${JSON.stringify(c)}`).toBeNull();
        expect(total(d.choices)).toBeLessThanOrEqual(o.km);
      }
    }
    const d = draft([6, 12, 0, 0, 6, 26]);
    const check = (adapted: boolean) => checkWeek(W4, d.choices, plan, planWeek(W4, {}), W4, adapted).warnings.some((x) => /outline/.test(x.en));
    expect([check(true), check(false)]).toEqual([false, true]);
  });

  // Expert review, 1 Jan 2027: each case below is one a coach wouldn't have signed.
  it("keeps a real long run in a short week: 35 of 70 km, and a missed long run", () => {
    const half = draft([3, 6, 3, 7, 3, 13]);
    expect(total(half.choices)).toBeLessThanOrEqual(39);
    expect(half.choices[5].km).toBe(13);
    const missed = draft([6, 12, 6, 14, 6, 0]);
    expect(missed.choices[5].km).toBe(17);
    for (let pct = 30; pct <= 100; pct += 5) {
      const d = draft(full.map((km) => (km * pct) / 100));
      expect(d.choices[5].km, `${pct}%`).toBe(Math.max(...d.choices.map((c) => c.km)));
    }
  });
  it("after an illness, a fever or pain the other days are short too; after a fever the long run is 16 at most", () => {
    for (const [reason, max] of [["ill", 10], ["niggle", 10], ["fever", 8]] as const) {
      const d = draft(full, status(6, { status: "skipped", reason }));
      expect(Math.max(...d.choices.filter((_, i) => i !== 5).map((c) => c.km)), reason).toBeLessThanOrEqual(max);
      if (reason === "fever") expect(d.choices[5].km).toBeLessThanOrEqual(16);
    }
    expect(draft(full, status(6, { status: "skipped", reason: "ill" })).reasons.map((r) => r.en).join(" ")).toMatch(/24 hours without symptoms/);
  });
  it("within 21 days of the race the week never goes over what was run", () => {
    for (const [monday, kms] of [["2027-02-08", [10, 12, 0, 14, 0, 24]], ["2027-02-15", [6, 8, 0, 8, 0, 18]]] as const) {
      expect(total(draft([...kms], {}, monday, monday).choices), monday).toBeLessThanOrEqual(kms.reduce((a: number, b) => a + b, 0));
    }
  });
  it("a week with no runs gives a small easy week, not an empty one", () => {
    const d = draft([0, 0, 0, 0, 0, 0]);
    expect(total(d.choices)).toBeGreaterThan(15);
    expect(total(d.choices)).toBeLessThanOrEqual(23);
    expect(d.choices.every((c) => ["rest", "easy", "recovery", "long"].includes(c.kind))).toBe(true);
    expect(d.reasons[0].en).toMatch(/sync first/);
  });
  it("looks back three weeks: a normal cutback after a low week doesn't release the full build week", () => {
    const cut = suggestWeek("2027-01-11", plan).map((c, i) => buildDay(addDays("2027-01-11", i), c));
    const days = matchWeek(cut, [], {}, "2027-01-18").map((d, i) => ({ ...d, actualKm: cut[i].km }));
    const after = (km: number, longest: number) => adaptWeek("2027-01-18", suggestWeek("2027-01-18", cut), days, "2027-01-18", [{ monday: W28, km: 70, longest: 26 }, { monday: W4, km, longest }]);
    expect(total(after(78, 30).choices)).toBe(86);
    expect(after(78, 30).reasons).toEqual([]);
    const low = after(50, 20);
    expect(total(low.choices)).toBeLessThanOrEqual(78); // 12% over 70
    expect(low.choices[5].km).toBeLessThanOrEqual(29); // 3 km over 26
    expect(low.reasons.map((r) => r.en).join(" ")).toMatch(/last 3 weeks was 70 km/);
  });
  it("one bad week doesn't cost the build: run as drafted, the weeks climb back", () => {
    const chain = (kms: number[], st: Record<string, DayStatus> = {}, firstShare = 1) => {
      const past = [{ monday: "2026-12-14", km: 56, longest: 20 }, { monday: "2026-12-21", km: 63, longest: 23 }];
      let days = matchWeek(plan, kms.flatMap((km, i) => (km ? [run(i, km)] : [])), st, W4);
      return TLV_OUTLINE.filter((o) => o.weekStart >= W4 && o.weekStart < "2027-02-22").map(({ weekStart: m }, n) => {
        const d = adaptWeek(m, suggestWeek(m, []), days, m, past.slice(-2));
        const p = projectWeek(days, m);
        past.push({ monday: days[0].date, km: p.week.reduce((a, w) => a + w.km, 0), longest: p.longest });
        days = matchWeek(d.choices.map((c, i) => buildDay(addDays(m, i), c)), [], {}, m).map((x) => ({ ...x, actualKm: x.plan.km * (n === 0 ? firstShare : 1), state: "done" as const }));
        return { km: total(d.choices), long: d.choices[5].km, quality: d.choices.some((c) => ["mp", "cruise", "intervals", "tempo"].includes(c.kind)) };
      });
    };
    const ok = chain(full);
    expect(ok.map((w) => w.km)).toEqual([78, 65, 86, 80, 95, 72, 52]);
    const missed = chain([6, 12, 6, 14, 6, 0]);
    const fever = chain(full, status(6, { status: "skipped", reason: "fever" }));
    const none = chain([0, 0, 0, 0, 0, 0]);
    const nearly = chain([6, 12, 6, 14, 6, 0], {}, 0.88); // then one short run missed in the cut week: no cliff
    if (process.env.SHOW) for (const [n, c] of Object.entries({ ok, missed, nearly, fever, none })) console.log(n, c.map((w) => `${w.km}/${w.long}${w.quality ? "q" : ""}`).join(" "));
    expect(Math.max(...missed.map((w) => w.km))).toBeGreaterThanOrEqual(80);
    expect(nearly[1].quality).toBe(true);
    expect(nearly[4].km).toBeGreaterThanOrEqual(65);
    expect(fever[2].quality).toBe(true);
    expect(none[4].km).toBeGreaterThanOrEqual(40);
    for (const c of [missed, fever, none]) c.slice(1, 5).forEach((w, i) => expect(w.km, `week ${i + 1}`).toBeGreaterThanOrEqual(Math.min(c[i].km, ok[i + 1].km)));
  });
  it("says why only when something is lower than the outline", () => {
    const cut = suggestWeek(W4, plan).map((c, i) => buildDay(addDays(W4, i), c));
    const days = matchWeek(cut, [], {}, "2027-01-11").map((d, i) => ({ ...d, actualKm: [5, 18, 5, 16, 4, 27][i] ?? 0 })); // 75 of 78
    expect(adaptWeek("2027-01-11", suggestWeek("2027-01-11", cut), days, "2027-01-11").reasons).toEqual([]);
  });
  it("the 10 km test of 25 Jan is in the week, named as the test", () => {
    const c = suggestWeek("2027-01-25", plan);
    expect(c[1]).toEqual({ kind: "tempo", km: 14, x: 10 });
    expect(total(c)).toBe(80);
    expect(buildDay("2027-01-26", c[1]).title.en).toBe("10 km test");
    expect(buildDay("2027-02-02", c[1]).title.en).toMatch(/tempo/);
  });
  it("TRX gets lighter with the week, never heavier", () => {
    const tue = "2027-01-05";
    const thu = "2027-01-07";
    expect(draft(full).strength).toEqual({});
    expect(draft([6, 12, 0, 12, 6, 26]).strength).toEqual({}); // a small cut
    expect(draft([6, 0, 0, 14, 0, 0]).strength).toEqual({ [tue]: "A" });
    expect(draft(full, status(3, { status: "skipped", reason: "ill" })).strength).toEqual({ [tue]: "A1" });
    expect(draft(full, status(6, { status: "skipped", reason: "fever" })).strength).toEqual({ [tue]: null });
    expect(draft(full, status(6, { status: "skipped", reason: "niggle" })).strength).toEqual({ [tue]: null, [thu]: null });
    const fine = matchWeek(plan, full.map((km, i) => run(i, km)), {}, W4);
    expect(adaptWeek(W4, suggestWeek(W4, plan), fine, W4, [], {}, true).strength).toEqual({ [tue]: null, [thu]: null }); // TRX stopped for pain
    const days = matchWeek(plan, full.map((km, i) => run(i, km)), status(6, { status: "skipped", reason: "ill" }), W4);
    expect(adaptWeek(W4, suggestWeek(W4, plan), days, W4, [], { [tue]: null }).strength).toEqual({});
  });
  it("the outline's own build weeks don't warn about their size or their long run's share", () => {
    const w = checkWeek(W4, draft(full).choices, plan, planWeek(W4, {}), W4).warnings.map((x) => x.en).join(" ");
    expect(w).not.toMatch(/Up |over 35%/);
  });
});
