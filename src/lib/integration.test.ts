/**
 * Integration tests against a real, LOCAL Postgres. They delete all rows, so they
 * only ever use TEST_DATABASE_URL and refuse anything that isn't localhost:
 *   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5433/mc_test npx vitest run
 */
import { beforeAll, describe, expect, it, vi } from "vitest";

const TEST_URL = process.env.TEST_DATABASE_URL ?? "";
const RUN = /^postgres(ql)?:\/\/[^@]*@(localhost|127\.0\.0\.1)[:/]/.test(TEST_URL);
if (RUN) {
  process.env.DATABASE_URL = TEST_URL;
  process.env.ENCRYPTION_KEY = "test-key-0123456789";
}
const d = RUN ? describe : describe.skip;

vi.mock("./dates", async (orig) => {
  const m: any = await orig();
  return { ...m, todayLocal: () => "2026-11-04" };
});

function fakeGarmin() {
  const acts = Array.from({ length: 230 }, (_, i) => ({
    activityId: 1000 + i,
    activityName: `Run ${i}`,
    startTimeLocal: `2026-${String(11 - Math.floor(i / 28)).padStart(2, "0")}-${String(28 - (i % 28)).padStart(2, "0")} 05:30:00`,
    activityType: { typeKey: "running" },
    distance: 10000,
    movingDuration: 3100,
    averageHR: 150,
  }));
  const created: any[] = [];
  const deleted: number[] = [];
  let nextId = 1;
  const g: any = {
    refreshed: false,
    tokens: {},
    activities: async (start: number, limit: number) => acts.slice(start, start + limit),
    splits: async () => ({ lapDTOs: [{ distance: 1000, movingDuration: 310, averageHR: 150 }, { distance: 1000, movingDuration: 309, averageHR: 152 }, { distance: 1000, movingDuration: 311, averageHR: 153 }] }),
    profile: async () => ({ displayName: "shaked" }),
    hrv: async () => ({ hrvSummary: { lastNightAvg: 55, status: "BALANCED" } }),
    sleep: async () => ({ dailySleepDTO: { sleepScores: { overall: { value: 80 } } } }),
    bodyBattery: async () => [],
    readiness: async () => [{ score: 70 }],
    trainingStatus: async () => ({ mostRecentTrainingStatus: { latestTrainingStatusData: { "1": { trainingStatusFeedbackPhrase: "PEAKING_1", acuteTrainingLoadDTO: { dailyTrainingLoadAcute: 400, dailyTrainingLoadChronic: 600, dailyAcuteChronicWorkloadRatio: 0.67 } } } } }),
    userSummary: async () => ({ restingHeartRate: 48 }),
    createWorkout: async (w: any) => { created.push(w); return { workoutId: nextId++ }; },
    scheduleWorkout: async () => ({}),
    deleteWorkout: async (id: number) => { deleted.push(id); },
  };
  return { g, created, deleted, acts };
}

d("integration (postgres)", () => {
  let db: typeof import("./db");
  let sync: typeof import("./sync");
  beforeAll(async () => {
    db = await import("./db");
    sync = await import("./sync");
    await db.q("SELECT 1");
    await db.deleteAllData();
  });

  it("TRX log roundtrip, newest first; delete-all clears it", async () => {
    await db.addTrxLog({ date: "2026-12-22", session: "full", exercises: 10, rounds: 3, work: 40, rest: 20, minutes: 31, rpe: 6 });
    await db.addTrxLog({ date: "2026-12-24", session: "upper", exercises: 6, rounds: 2, work: 40, rest: 20, minutes: 15, rpe: null });
    const l = await db.recentTrxLogs(5);
    expect(l.map((x) => [x.date, x.session, x.rpe])).toEqual([["2026-12-24", "upper", null], ["2026-12-22", "full", 6]]);
    const id = await db.addTrxLog({ date: "2026-12-25", session: "custom", exercises: 3, rounds: 2, work: 40, rest: 20, minutes: 12, rpe: 5, startLocal: "2026-12-25T07:00:00", exIds: ["row", "situp"] });
    expect(await db.getTrxLog(id)).toMatchObject({ startLocal: "2026-12-25T07:00:00", exIds: ["row", "situp"], garminId: null, stravaId: null });
    expect(await db.setTrxPushed(id, "garmin", "111")).toBe(true);
    expect(await db.setTrxPushed(id, "garmin", "222")).toBe(false); // sent once, first id kept
    expect(await db.setTrxPushed(id, "strava", "12345678901234567890")).toBe(true);
    expect(await db.getTrxLog(id)).toMatchObject({ garminId: "111", stravaId: "12345678901234567890" });
    // A workout stopped early keeps where it stopped; finished ones have none.
    const stopped = { pct: 33, round: 2, plannedMinutes: 39, reason: "pain" as const };
    const sid = await db.addTrxLog({ date: "2026-12-29", session: "full-b", exercises: 10, rounds: 3, work: 40, rest: 20, minutes: 14, rpe: 7, stopped });
    expect((await db.getTrxLog(sid))?.stopped).toEqual(stopped);
    expect((await db.getTrxLog(id))?.stopped).toBeNull();
    // An own workout is kept as it was done; the others have none.
    const workout = { name: "קצר", items: [{ ex: "row", reps: 8 }, { ex: "row" }] };
    const wid = await db.addTrxLog({ date: "2026-12-20", session: "custom", exercises: 2, rounds: 7, work: 40, rest: 20, minutes: 14, rpe: 5, workout });
    expect((await db.getTrxLog(wid))?.workout).toEqual(workout);
    expect((await db.getTrxLog(id))?.workout).toBeNull();
    const between = await db.trxLogsBetween("2026-12-24", "2026-12-29");
    expect(between.map((x) => [x.date, x.stopped?.reason ?? null])).toEqual([["2026-12-29", "pain"], ["2026-12-25", null], ["2026-12-24", null]]);
    await db.deleteAllData();
    expect(await db.recentTrxLogs(5)).toEqual([]);
  });

  it("kv + encryption roundtrip", async () => {
    const { encrypt, decrypt } = await import("./crypto");
    await db.kvSet("t", encrypt({ a: 1 }));
    expect(decrypt<{ a: number }>((await db.kvGet<string>("t"))!)).toEqual({ a: 1 });
  });

  it("imports full Garmin history across pages, with laps, idempotently", async () => {
    const { g, acts } = fakeGarmin();
    const deadline = { ok: () => true, left: () => 1e9 } as any;
    const r1 = await sync.syncGarminActivities(g, deadline);
    expect(r1.historyDone).toBe(true);
    const r2 = await sync.syncGarminActivities(g, deadline);
    expect(r2.historyDone).toBe(true);
    const c = await db.activityCount();
    expect(c.find((x) => x.source === "garmin")?.n).toBe(acts.length);
    const a = await db.activitiesBetween("2026-11-01", "2026-11-30");
    expect(a[0].date >= "2026-11-01").toBe(true);
    expect(a[0].startLocal).toMatch(/T05:30:00$/);
  });

  it("wellness: recent days + backfill cursor moves back", async () => {
    const { g } = fakeGarmin();
    const deadline = { ok: () => true } as any;
    const r = await sync.syncGarminWellness(g, deadline);
    expect(r.days).toBe(17);
    const r2 = await sync.syncGarminWellness(g, deadline);
    expect(r2.backTo < r.backTo).toBe(true);
    const w = await db.wellnessBetween("2026-11-04", "2026-11-04");
    expect(w[0]).toMatchObject({ hrvAvg: 55, sleepScore: 80, readiness: 70, restingHr: 48 });
    expect(w.some((x) => x.loadRatio === 0.67 && x.trainingStatus === "PEAKING")).toBe(true);
  });

  it("pushes 7 days of workouts once, and replaces only changed days", async () => {
    const { g, created, deleted } = fakeGarmin();
    const first = await sync.pushWorkouts(g);
    expect(first.length).toBe(created.length);
    expect(created.length).toBeGreaterThan(3);
    const again = await sync.pushWorkouts(g);
    expect(again).toEqual([]);
    const { planFor } = await import("./plan");
    await db.setOverride({ ...planFor("2026-11-06", {}), km: 5, title: { en: "5 km easy", he: "5 קל" } }, "test");
    const third = await sync.pushWorkouts(g);
    expect(third).toEqual([{ date: "2026-11-06", action: "updated" }]);
    expect(deleted.length).toBe(1);
  });

  it("a niggle takes the legs off the watch's TRX, its undo brings them back; an answered day stays; parallel pushes leave one workout", async () => {
    const { g, created, deleted } = fakeGarmin();
    const names = () => created.slice(-1).map((w) => w.workoutName);
    await db.setStatus({ date: "2026-11-04", status: "skipped", reason: "niggle" });
    const two = await Promise.all([sync.pushWorkouts(g), sync.pushWorkouts(g)]);
    expect(two.flat()).toEqual([{ date: "2026-11-05", action: "strength updated" }]);
    expect(names()[0]).toContain("no legs");
    await db.setExtraStatus("2026-11-05", "strength", "done");
    await db.clearStatus("2026-11-04");
    expect(await sync.pushWorkouts(g)).toEqual([]);
    await db.setExtraStatus("2026-11-05", "strength", null);
    expect(await sync.pushWorkouts(g)).toEqual([{ date: "2026-11-05", action: "strength updated" }]);
    expect(names()[0]).not.toContain("no legs");
    expect([created.length, deleted.length]).toEqual([2, 2]);
  });

  it("the niggles can't be read: the strength on the watch isn't touched", async () => {
    const { g, created } = fakeGarmin();
    await db.setStatus({ date: "2026-11-04", status: "skipped", reason: "niggle" });
    const spy = vi.spyOn(db, "recentSkips").mockRejectedValue(new Error("down"));
    await expect(sync.pushWorkouts(g)).rejects.toThrow("down");
    expect(created).toEqual([]);
    spy.mockRestore();
    expect(await db.tryLock("push", 1000)).toBe(true); // released after a failure
    await db.unlock("push");
    await db.clearStatus("2026-11-04");
  });

  it("skip -> proposal -> accept writes overrides", async () => {
    const { proposeRebalance } = await import("./rebalance");
    const { planWeek } = await import("./plan");
    const p = proposeRebalance(planWeek("2026-11-02", {}), "2026-11-04", "ill", "2026-11-04");
    const id = await db.addProposal(p);
    expect((await db.pendingProposals()).map((x) => x.id)).toContain(id);
    for (const c of p.changes) await db.setOverride(c.to, "ill");
    await db.setProposalStatus(id, "accepted");
    const o = await db.overridesBetween("2026-11-02", "2026-11-08");
    expect(o["2026-11-07"].km).toBe(18);
    expect((await db.pendingProposals()).length).toBe(0);
  });

  it("lock is exclusive until released", async () => {
    expect(await db.tryLock("x", 60_000)).toBe(true);
    expect(await db.tryLock("x", 60_000)).toBe(false);
    await db.unlock("x");
    expect(await db.tryLock("x", 60_000)).toBe(true);
    await db.unlock("x");
  });

  it("login throttle locks after 5 failures", async () => {
    for (let i = 0; i < 5; i++) await db.recordLogin(false);
    expect(await db.loginBlocked()).toBe(true);
    await db.recordLogin(true);
    expect(await db.loginBlocked()).toBe(false);
  });

  it("strava copies of garmin runs are marked duplicates and hidden", async () => {
    const { isSameRun } = await import("./sync");
    const base = { id: "garmin:1", source: "garmin", startLocal: "2026-11-01T05:30:00", date: "2026-11-01", sport: "running", name: "", distanceM: 10000, movingS: 3000 } as const;
    expect(isSameRun(base as any, { ...base, id: "strava:1", source: "strava", startLocal: "2026-11-01T05:30:40", distanceM: 10040 } as any)).toBe(true);
    expect(isSameRun(base as any, { ...base, startLocal: "2026-11-01T17:30:00" } as any)).toBe(false);
  });

  it("strength/mobility status roundtrip and strength pushed to Garmin", async () => {
    await db.setExtraStatus("2026-11-03", "strength", "done");
    await db.setExtraStatus("2026-11-03", "mobility", "skipped");
    expect(await db.extraStatusesBetween("2026-11-03", "2026-11-03")).toEqual({ "2026-11-03:strength": "done", "2026-11-03:mobility": "skipped" });
    await db.setExtraStatus("2026-11-04", "strength", "partial");
    expect((await db.extraStatusesBetween("2026-11-04", "2026-11-04"))["2026-11-04:strength"]).toBe("partial");
    await db.setExtraStatus("2026-11-04", "strength", null);
    await db.setExtraStatus("2026-11-03", "mobility", null);
    expect(Object.keys(await db.extraStatusesBetween("2026-11-03", "2026-11-03"))).toEqual(["2026-11-03:strength"]);
    const pushed = await db.extraPushesBetween("2026-11-04", "2026-11-10");
    expect(Object.keys(pushed).sort()).toEqual(["2026-11-05:strength", "2026-11-10:strength"]);
  });

  it("strength overrides: add, remove and read back (null = no session that day)", async () => {
    await db.setStrengthOverride("2026-11-06", "C");
    await db.setStrengthOverride("2026-11-05", null);
    expect(await db.strengthOverridesBetween("2026-11-02", "2026-11-08")).toEqual({ "2026-11-05": null, "2026-11-06": "C" });
    await db.setStrengthOverride("2026-11-06", "A");
    await db.deleteStrengthOverride("2026-11-05");
    expect(await db.strengthOverridesBetween("2026-11-02", "2026-11-08")).toEqual({ "2026-11-06": "A" });
  });

  it("undoing a mark clears the day and withdraws the pending proposal of that skip only", async () => {
    const { proposeRebalance } = await import("./rebalance");
    const { planWeek } = await import("./plan");
    await db.setStatus({ date: "2026-11-11", status: "skipped", reason: "time" });
    await db.addProposal(proposeRebalance(planWeek("2026-11-09", {}), "2026-11-11", "time", "2026-11-11"));
    await db.setStatus({ date: "2026-11-03", status: "done", feel: 4 });
    await db.clearStatus("2026-11-03");
    expect(await db.statusesBetween("2026-11-03", "2026-11-03")).toEqual({});
    expect((await db.pendingProposals()).map((p) => p.proposal.trigger.date)).toContain("2026-11-11");
    await db.clearStatus("2026-11-11");
    expect(await db.statusesBetween("2026-11-11", "2026-11-11")).toEqual({});
    expect((await db.pendingProposals()).map((p) => p.proposal.trigger.date)).not.toContain("2026-11-11");
  });

  it("a week written in the app becomes the plan; day edits sit on top; rewriting drops day edits from today on", async () => {
    const { buildDay } = await import("./plan");
    const { addDays } = await import("./dates");
    const ws = "2027-01-04";
    const week = Array.from({ length: 7 }, (_, i) => buildDay(addDays(ws, i), i === 5 ? { kind: "long", km: 26 } : { kind: "easy", km: 8 }));
    await db.savePlanWeek(ws, [{ kind: "easy", km: 8 }], week, "2026-11-04");
    const ov = await db.overridesBetween("2027-01-08", "2027-01-12");
    expect(Object.keys(ov).sort()).toEqual(["2027-01-08", "2027-01-09", "2027-01-10"]);
    expect(ov["2027-01-09"]).toMatchObject({ type: "long", km: 26 });
    await db.setOverride({ ...week[1], km: 5 }, "edit:easy-km");
    expect((await db.overridesBetween(ws, "2027-01-10"))["2027-01-05"].km).toBe(5);
    expect([...(await db.editedDatesBetween(ws, "2027-01-10"))]).toEqual(["2027-01-05"]);
    expect((await db.planWeekChoices(ws))?.choices).toEqual([{ kind: "easy", km: 8 }]);
    const { proposeRebalance } = await import("./rebalance");
    const { planWeek } = await import("./plan");
    await db.addProposal(proposeRebalance(planWeek(ws, await db.overridesBetween(ws, "2027-01-10")), "2027-01-05", "time", "2027-01-05"));
    await db.addProposal(proposeRebalance(planWeek("2026-11-09", {}), "2026-11-11", "time", "2026-11-11"));
    await db.savePlanWeek(ws, [], week, "2026-11-04");
    const pending = (await db.pendingProposals()).map((p) => p.proposal.weekStart);
    expect(pending).not.toContain(ws);
    expect(pending).toContain("2026-11-09");
    expect((await db.overridesBetween(ws, "2027-01-10"))["2027-01-05"].km).toBe(8);
    expect((await db.editedDatesBetween(ws, "2027-01-10")).size).toBe(0);
    expect(await db.planWeekChoices("2027-01-11")).toBeNull();
  });

  it("a hard run in the next two days: from the outline until the week is written, then from the week itself", async () => {
    const { hardSoon } = await import("./data");
    const week = ["2027-01-18", "2027-01-19", "2027-01-20", "2027-01-21", "2027-01-22", "2027-01-23", "2027-01-24"];
    expect(await Promise.all(week.map(hardSoon))).toEqual([true, false, false, true, true, false, true]);
    await db.setOverride({ date: "2027-01-23", type: "rest", km: 0, title: { en: "Rest", he: "מנוחה" }, key: false }, "test");
    expect(await hardSoon("2027-01-21")).toBe(false);
  });

  it("next week's draft: offered from Friday until approved, again when a run is missed after that, never after the last race", async () => {
    const { loadDefaultDraft, loadWeekDraft } = await import("./data");
    const { addDays } = await import("./dates");
    const ws = "2027-01-18";
    const fri = "2027-01-15";
    const run = (date: string, km: number) => db.upsertActivity({ id: `garmin:${date}`, source: "garmin", startLocal: `${date}T06:00:00`, date, sport: "running", name: "", distanceM: km * 1000, movingS: km * 330 });
    for (const [i, km] of [5, 18, 5, 16, 4, 30].entries()) await run(addDays("2027-01-04", i), km);
    // The week of 11 Jan was never written: it is judged against its own suggestion (65 km).
    for (const [i, km] of [6, 12, 7, 14].entries()) await run(addDays("2027-01-11", i), km);
    expect(await loadDefaultDraft("2027-01-14")).toMatchObject({ ws: "2027-01-11" });
    const d = await loadDefaultDraft(fri);
    expect(d).toMatchObject({ ws, saved: null, reasons: [], pendingKm: 26 });
    expect(d!.check.km).toBe(86);
    await db.savePlanWeek(ws, d!.choices, d!.check.week, fri);
    expect(await loadDefaultDraft(fri)).toBeNull();
    // Further ahead, weeks not written yet count as their outline, not as 0 km.
    expect((await loadWeekDraft("2027-02-01", fri)).check.km).toBe(95);
    // A hard rating after the approval is the second sign of fatigue.
    await db.setStatus({ date: fri, status: "done", feel: 7 });
    await db.setStatus({ date: "2027-01-16", status: "skipped", reason: "tired" });
    expect(await loadDefaultDraft("2027-01-17")).toMatchObject({ ws, lower: true });
    await db.clearStatus("2027-01-16");
    await db.clearStatus(fri);
    await run(fri, 6);
    expect(await loadDefaultDraft("2027-01-16")).toBeNull();
    // TRX stopped for pain after the approval.
    await db.addTrxLog({ date: "2027-01-16", session: "full", exercises: 9, rounds: 1, work: 40, rest: 20, minutes: 9, rpe: null, stopped: { pct: 30, round: 1, plannedMinutes: 28, reason: "pain" } });
    expect(await loadDefaultDraft("2027-01-16")).toMatchObject({ ws, lower: true });
    await db.q("DELETE FROM trx_log WHERE date = $1", ["2027-01-16"]);
    // The long run was cut short after the approval: 19 of 22 km.
    await run("2027-01-16", 19);
    expect(await loadDefaultDraft("2027-01-17")).toMatchObject({ ws, lower: true });
    await db.setStatus({ date: "2027-01-16", status: "skipped", reason: "ill" });
    const lower = await loadDefaultDraft("2027-01-17");
    expect(lower).toMatchObject({ ws, lower: true, currentKm: 86 });
    expect(lower!.check.km).toBeLessThan(65);
    expect(await loadDefaultDraft("2027-02-26")).toBeNull();
    expect((await loadWeekDraft("2027-03-01", "2027-02-27")).outlined).toBe(false);
  });

  it("coach chats: create, update, list newest first, read back", async () => {
    const a = await db.createCoachChat("first", [{ role: "user", text: "a", images: 1 }]);
    const b = await db.createCoachChat("second", [{ role: "user", text: "b" }]);
    await db.updateCoachChat(a, "first", [{ role: "user", text: "a", images: 1 }, { role: "assistant", text: "ok", proposal: null }]);
    expect((await db.coachChats()).map((c) => c.id)).toEqual([a, b]);
    expect(await db.getCoachChat(a)).toEqual({ id: a, title: "first", turns: [{ role: "user", text: "a", images: 1 }, { role: "assistant", text: "ok", proposal: null }] });
    expect(await db.getCoachChat(b + 1000)).toBeNull();

    // What the bubble loads: the latest chat, one by id, or an empty one; always with the list.
    const { GET } = await import("@/app/api/coach/chat/route");
    const get = async (c: string) => (await GET(new Request(`http://localhost/api/coach/chat${c}`))).json();
    expect(await get("?c=latest")).toMatchObject({ id: a, turns: [{ text: "a" }, { text: "ok" }], chats: [{ id: a }, { id: b }] });
    expect(await get(`?c=${b}`)).toMatchObject({ id: b, turns: [{ text: "b" }] });
    expect(await get("?c=new")).toMatchObject({ id: null, turns: [], chats: [{ id: a }, { id: b }] });
    expect(await get(`?c=${b + 1000}`)).toMatchObject({ id: null, turns: [] });
  });

  it("delete all data wipes everything", async () => {
    await db.deleteAllData();
    expect(await db.coachChats()).toEqual([]);
    expect(await db.activityCount()).toEqual([]);
    expect(await db.kvGet("t")).toBeNull();
    expect(await db.planWeekChoices("2027-01-04")).toBeNull();
  });
});
