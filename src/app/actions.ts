"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import * as db from "@/lib/db";
import { addDays, todayLocal, weekStart } from "@/lib/dates";
import { strengthOn, strengthSession } from "@/lib/extras";
import { planWeek } from "@/lib/plan";
import { proposeRebalance } from "@/lib/rebalance";
import { parseSkip } from "@/lib/skip";
import { garminClient, persistGarmin, pushWorkouts, syncAll } from "@/lib/sync";
import { applyEdit, parseOp } from "@/lib/edit";
import { applyStrengthEdit, parseStrengthOp } from "@/lib/strength-edit";
import { applyMobilityMove } from "@/lib/mobility-move";
import { checkWeek, parseChoice } from "@/lib/week-plan";
import { isIsoDate } from "@/lib/dayview";
import { getLang } from "@/lib/lang";
import { isValidSession, SESSION_COOKIE } from "@/lib/auth";
import { checkChatChanges, parseChanges, sameCard, weeksTouched } from "@/lib/chat-plan";
import { withDecision } from "@/lib/chat-store";
import { loadPlanWeeks } from "@/lib/data";


/** First line of every action: the coach bubble is in the root layout, which also wraps the public /login page. */
async function requireSession() {
  if (!(await isValidSession((await cookies()).get(SESSION_COOKIE)?.value))) throw new Error("not signed in");
}

function dateParam(form: FormData): string {
  const v = String(form.get("date") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) throw new Error("bad date");
  return v;
}

export async function setLang(form: FormData) {
  await requireSession();
  (await cookies()).set("lang", form.get("lang") === "en" ? "en" : "he", { maxAge: 60 * 60 * 24 * 365, path: "/" });
  revalidatePath("/", "layout");
}

export async function markDone(form: FormData) {
  await requireSession();
  const date = dateParam(form);
  const f = Number(form.get("feel"));
  const feel = Number.isInteger(f) && f >= 1 && f <= 10 ? f : undefined;
  const note = String(form.get("note") ?? "").slice(0, 500) || undefined;
  await db.setStatus({ date, status: "done", feel, note });
  after(repushGarmin);
  revalidatePath("/", "layout");
}

/** Undo a done/skipped mark so the day can be answered again (a mistaken tap). */
export async function clearStatus(form: FormData): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const date = dateParam(form);
  if (date > todayLocal()) return { ok: false };
  await db.clearStatus(date);
  after(repushGarmin);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Skip with a reason -> store status and create a rebalance proposal for approval. */
export async function markSkipped(form: FormData): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const date = dateParam(form);
  const skip = parseSkip(form.get("reason"), form.get("note"));
  if (!skip) return { ok: false, message: (await getLang()) === "he" ? "צריך לכתוב מה קרה." : "Write what happened." };
  const { reason } = skip;
  await db.setStatus({ date, status: "skipped", reason, note: skip.note });
  const ws = weekStart(date);
  const overrides = await db.overridesBetween(ws, addDays(ws, 6));
  const proposal = proposeRebalance(planWeek(ws, overrides), date, reason, todayLocal());
  await db.addProposal(proposal);
  after(repushGarmin);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function decideProposal(form: FormData) {
  await requireSession();
  const id = Number(form.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;
  const accept = form.get("decision") === "accept";
  const p = await db.getProposal(id);
  if (!p || p.status !== "pending") return;
  if (accept) {
    for (const c of p.proposal.changes) await db.setOverride(c.to, `${p.proposal.trigger.reason ?? ""}:${p.proposal.trigger.date}`);
    const g = await garminClient();
    if (g) {
      await pushWorkouts(g).catch(() => null);
      await persistGarmin(g);
    }
  }
  await db.setProposalStatus(id, accept ? "accepted" : "rejected");
  revalidatePath("/", "layout");
}

export async function syncNow(): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const r = await syncAll();
  revalidatePath("/", "layout");
  if (r.skipped) return { ok: true, message: r.skipped };
  if (r.errors.length) return { ok: false, message: r.errors.join("; ") };
  return { ok: true };
}

/** Privacy: wipe everything stored (requires typing DELETE). */
export async function deleteEverything(form: FormData): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  if (form.get("confirm") !== "DELETE") return { ok: false, message: "Type DELETE to confirm / הקלד DELETE לאישור" };
  await db.deleteAllData();
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Strength / mobility: done, skipped, partly done (strength only), or cleared. */
export async function markExtra(form: FormData) {
  await requireSession();
  const date = dateParam(form);
  const kind = String(form.get("kind"));
  if (kind !== "strength" && kind !== "mobility") throw new Error("bad kind");
  const v = String(form.get("status"));
  await db.setExtraStatus(date, kind, v === "done" || v === "skipped" || (v === "partial" && kind === "strength") ? v : null);
  if (kind === "strength") after(repushGarmin);
  revalidatePath("/", "layout");
}

/**
 * Push changed days to Garmin; a failure is reported but never undoes the saved change (next sync retries).
 * Runs after every answer about a day too (in `after`, so the tap isn't held up): a niggle changes the TRX of the next days.
 */
async function repushGarmin(): Promise<boolean> {
  const g = await garminClient().catch(() => null);
  if (!g) return true;
  try {
    await pushWorkouts(g);
    return true;
  } catch (e) {
    console.error("garmin push failed", e);
    return false;
  } finally {
    await persistGarmin(g).catch(() => null);
  }
}

export async function editWorkout(form: FormData): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const lang = await getLang();
  const date = String(form.get("date") ?? "");
  const op = parseOp(String(form.get("op") ?? ""));
  if (!isIsoDate(date) || !op) return { ok: false };
  const ws = weekStart(date);
  const week = planWeek(ws, await db.overridesBetween(ws, addDays(ws, 6)));
  const r = applyEdit(week, date, op, todayLocal());
  if (r.block) return { ok: false, message: r.block[lang] };
  for (const x of r.writes) await db.setOverride(x.w, x.reason);
  // Moving a skipped session answers the skip: the coach's pending suggestion for it is withdrawn.
  if (op.kind === "postpone") await db.withdrawProposals(date);
  const pushed = await repushGarmin();
  revalidatePath("/", "layout");
  return pushed ? { ok: true } : { ok: true, message: lang === "he" ? "נשמר. השעון יתעדכן בסנכרון הבא." : "Saved. The watch will update at the next sync." };
}

/** Add, remove or bring a missed strength session to a day; re-sends the calendar to the watch. */
export async function editStrength(form: FormData): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const lang = await getLang();
  const date = String(form.get("date") ?? "");
  const op = parseStrengthOp(String(form.get("op") ?? ""));
  if (!isIsoDate(date) || !op) return { ok: false };
  const ws = weekStart(date);
  const we = addDays(ws, 6);
  const [overrides, sov, status] = await Promise.all([db.overridesBetween(ws, we), db.strengthOverridesBetween(ws, we), db.extraStatusesBetween(ws, we)]);
  const r = applyStrengthEdit(date, op, todayLocal(), { week: planWeek(ws, overrides), sov, status });
  if (r.block) return { ok: false, message: r.block[lang] };
  for (const x of r.writes) await db.setStrengthOverride(x.date, x.id);
  const pushed = await repushGarmin();
  revalidatePath("/", "layout");
  return pushed ? { ok: true } : { ok: true, message: lang === "he" ? "נשמר. השעון יתעדכן בסנכרון הבא." : "Saved. The watch will update at the next sync." };
}

/** Move a skipped mobility session to a later day without one (mobility stays in the app: nothing to send to the watch). */
export async function moveMobility(form: FormData): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const lang = await getLang();
  const from = String(form.get("date") ?? "");
  const to = String(form.get("to") ?? "");
  if (!isIsoDate(from) || !isIsoDate(to)) return { ok: false };
  const ws = weekStart(from);
  const we = addDays(ws, 6);
  const [overrides, mov, status] = await Promise.all([db.overridesBetween(ws, we), db.mobilityOverridesBetween(ws, we), db.extraStatusesBetween(ws, we)]);
  const r = applyMobilityMove(from, to, todayLocal(), { week: planWeek(ws, overrides), mov, status });
  if (r.block) return { ok: false, message: r.block[lang] };
  for (const x of r.writes) await db.setMobilityOverride(x.date, x.on);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Approve a week written in the app: same checks as the preview, then save and re-send to the watch. */
export async function saveWeek(form: FormData): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const lang = await getLang();
  const ws = String(form.get("w") ?? "");
  if (!isIsoDate(ws) || weekStart(ws) !== ws) return { ok: false };
  const today = todayLocal();
  // Days before today keep what they were: their fields are not sent.
  const choices = Array.from({ length: 7 }, (_, i) => (addDays(ws, i) < today ? null : parseChoice(form.get(`t${i}`), form.get(`k${i}`), form.get(`x${i}`))));
  const [prevOv, curOv] = await Promise.all([db.overridesBetween(addDays(ws, -7), addDays(ws, -1)), db.overridesBetween(ws, addDays(ws, 6))]);
  const r = checkWeek(ws, choices, planWeek(addDays(ws, -7), prevOv), planWeek(ws, curOv), today);
  if (r.block) return { ok: false, message: r.block[lang] };
  await db.savePlanWeek(ws, choices, r.week, today);
  // TRX made lighter with the week, as shown and approved: only on days that have a session.
  const sov = await db.strengthOverridesBetween(ws, addDays(ws, 6));
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    const v = form.get(`s${i}`);
    if (d < today || typeof v !== "string" || !strengthOn(d, sov)) continue;
    if (v === "none" || strengthSession(d, v)) await db.setStrengthOverride(d, v === "none" ? null : v);
  }
  const pushed = await repushGarmin();
  revalidatePath("/", "layout");
  return pushed ? { ok: true } : { ok: true, message: lang === "he" ? "השבוע נשמר. השעון יתעדכן בסנכרון הבא." : "Week saved. The watch will update at the next sync." };
}

export async function revertDay(form: FormData): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const lang = await getLang();
  const date = String(form.get("date") ?? "");
  if (!isIsoDate(date)) return { ok: false };
  if (date < todayLocal()) return { ok: false, message: lang === "he" ? "אי אפשר לשנות ימים שעברו." : "Past days can't be changed." };
  const ov = await db.getOverride(date);
  if (!ov) return { ok: true };
  await db.deleteOverride(date);
  // A swap or a postpone is two rows pointing at each other: revert both, or the week would hold the same session twice.
  const [, kind, partner] = /^(swap|postpone):(\d{4}-\d{2}-\d{2})$/.exec(ov.reason) ?? [];
  if (partner && partner >= todayLocal()) {
    const p = await db.getOverride(partner);
    if (p?.reason === `${kind}:${date}`) await db.deleteOverride(partner);
  }
  const pushed = await repushGarmin();
  revalidatePath("/", "layout");
  return pushed ? { ok: true } : { ok: true, message: lang === "he" ? "חזר לתוכנית. השעון יתעדכן בסנכרון הבא." : "Back to plan. The watch will update at the next sync." };
}

/**
 * The athlete's answer to a proposal in a stored coach chat. Approve applies the proposal as it was stored, checked
 * again against the plan as it is now (the chat may be old), saved as day edits and sent to the watch; "Back to plan"
 * on a day undoes it. Dismiss only records the answer. Approving counts as the athlete's approval.
 */
export async function answerChatProposal(chatId: number, index: number, approve: boolean): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const lang = await getLang();
  if (!Number.isSafeInteger(chatId) || !Number.isSafeInteger(index)) return { ok: false };
  const chat = await db.getCoachChat(chatId);
  const turns = chat ? withDecision(chat.turns, index, approve ? "approved" : "dismissed") : null;
  if (!chat || !turns) return { ok: false };
  let message: string | undefined;
  if (approve) {
    const shown = chat.turns[index].proposal!;
    const changes = parseChanges(shown.changes);
    if (!changes) return { ok: false };
    const r = checkChatChanges(changes, await loadPlanWeeks(weeksTouched(changes)), todayLocal());
    if (r.block) return { ok: false, message: r.block[lang] };
    if (!sameCard(shown, r)) return { ok: false, message: lang === "he" ? "התוכנית השתנתה מאז ההצעה. לבקש מהמאמן הצעה חדשה." : "The plan changed since this proposal. Ask the coach for a new one." };
    for (const x of r.writes) await db.setOverride(x.w, x.reason);
    const pushed = await repushGarmin();
    revalidatePath("/", "layout");
    if (!pushed) message = lang === "he" ? "נשמר. השעון יתעדכן בסנכרון הבא." : "Saved. The watch will update at the next sync.";
  }
  await db.updateCoachChat(chat.id, chat.title, turns);
  return { ok: true, message };
}

export async function rateEffort(form: FormData): Promise<{ ok: boolean; message?: string }> {
  await requireSession();
  const date = String(form.get("date") ?? "");
  const f = Number(form.get("feel"));
  if (!isIsoDate(date) || !Number.isInteger(f) || f < 1 || f > 10) return { ok: false };
  if (date > todayLocal()) return { ok: false };
  // Only a day with a synced run can be rated: setFeel would otherwise mark a day without a run as "done".
  if ((await db.activitiesBetween(date, date)).length === 0) return { ok: false };
  await db.setFeel(date, f);
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------- TRX ----------

/**
 * Save a TRX workout (with optional session RPE); optionally marks the planned strength session it was for:
 * done, or partly done when it was stopped early.
 */
export async function logTrx(input: unknown): Promise<{ ok: boolean; id?: number }> {
  await requireSession();
  const { parseTrxLog } = await import("@/lib/trx");
  const v = parseTrxLog(input, todayLocal());
  if (!v) return { ok: false };
  const id = await db.addTrxLog(v.log);
  if (v.markStrength) await db.setExtraStatus(v.log.date, "strength", v.log.stopped ? "partial" : "done");
  if (v.log.stopped?.reason === "pain") after(repushGarmin);
  revalidatePath("/", "layout");
  return { ok: true, id };
}

export type PushResult = { target: "garmin" | "strava"; ok: boolean; id?: string; message?: string };

/**
 * Sends a logged TRX workout to Garmin Connect and/or Strava as a manual strength activity
 * (for sessions done without starting the watch). Each target is sent at most once.
 */
export async function pushTrx(input: unknown): Promise<{ ok: boolean; results: PushResult[] }> {
  await requireSession();
  const { parseStartLocal, trxActivity } = await import("@/lib/trx");
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const id = Number(o.id);
  const targets = (Array.isArray(o.targets) ? o.targets : []).filter((t): t is "garmin" | "strava" => t === "garmin" || t === "strava");
  if (!Number.isInteger(id) || id < 1 || !targets.length) return { ok: false, results: [] };
  const log = await db.getTrxLog(id);
  if (!log) return { ok: false, results: [] };
  const today = todayLocal();
  const now = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Jerusalem" }).replace(" ", "T").slice(0, 19);
  const start = parseStartLocal(o.startLocal, today, now) ?? log.startLocal;
  if (!start || start.slice(0, 10) !== log.date) return { ok: false, results: [{ target: targets[0], ok: false, message: "start time must be on the workout's day" }] };
  if (start !== log.startLocal) await db.setTrxStart(id, start);
  const draft = trxActivity(log, start, await getLang());
  const results: PushResult[] = [];

  if (targets.includes("garmin")) {
    if (log.garminId) results.push({ target: "garmin", ok: true, id: log.garminId, message: "already sent" });
    else {
      const g = await garminClient();
      if (!g) results.push({ target: "garmin", ok: false, message: "Garmin not connected" });
      else {
        try {
          const { garminManualActivity } = await import("@/lib/garmin/mappers");
          const r = await g.createManualActivity(garminManualActivity(draft));
          const gid = r?.activityId != null ? String(r.activityId) : "";
          if (!gid) throw new Error("Garmin: unexpected response");
          await db.setTrxPushed(id, "garmin", gid);
          results.push({ target: "garmin", ok: true, id: gid });
        } catch (e) {
          results.push({ target: "garmin", ok: false, message: e instanceof Error ? e.message : "Garmin error" });
        } finally {
          await persistGarmin(g);
        }
      }
    }
  }

  if (targets.includes("strava")) {
    if (log.stravaId) results.push({ target: "strava", ok: true, id: log.stravaId, message: "already sent" });
    else {
      const { stravaClient } = await import("@/lib/sync");
      const { canWrite } = await import("@/lib/strava/client");
      const { encrypt } = await import("@/lib/crypto");
      const s = await stravaClient();
      if (!s) results.push({ target: "strava", ok: false, message: "Strava not connected" });
      else if (!canWrite(await db.kvGet<string>("strava_scope"))) results.push({ target: "strava", ok: false, message: "reconnect Strava in Settings to allow adding workouts" });
      else {
        try {
          const sid = await s.createActivity(draft);
          await db.setTrxPushed(id, "strava", sid);
          results.push({ target: "strava", ok: true, id: sid });
        } catch (e) {
          results.push({ target: "strava", ok: false, message: e instanceof Error ? e.message : "Strava error" });
        } finally {
          if (s.refreshed) await db.kvSet("strava_tokens", encrypt(s.tokens));
        }
      }
    }
  }
  revalidatePath("/trx");
  return { ok: results.every((r) => r.ok), results };
}

/** "My workout" is kept in the account so it shows on every device. */
export async function saveTrxCustom(ids: unknown): Promise<{ ok: boolean }> {
  await requireSession();
  const { parseItems } = await import("@/lib/trx");
  await db.kvSet("trx_custom", parseItems(ids).map((x) => x.ex));
  return { ok: true };
}
