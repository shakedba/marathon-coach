/**
 * The coach chat: the athlete writes, Claude answers and may propose plan changes through one tool. A proposal is
 * only checked here (chat-plan.ts); it is saved when the athlete taps "Approve" in the app (answerChatProposal).
 * The model call and the database are passed in, so the loop is tested without either.
 */
import type {
  BetaContentBlockParam, BetaMessage, BetaMessageParam, BetaTool, BetaToolResultBlockParam, BetaToolUseBlock, MessageCreateParamsNonStreaming,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { addDays, weekday } from "./dates";
import { checkChatChanges, parseChanges, weeksTouched, CHAT_HORIZON_DAYS, type ChatChange, type ChatCheck } from "./chat-plan";
import { DAY_KINDS, RACES, TLV_OUTLINE } from "./plan";
import type { Activity, DayStatus, Text, Workout } from "./types";


export const CHAT_MODEL = process.env.COACH_CHAT_MODEL || "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 4;

/** A screenshot the athlete attached (base64, shrunk in the browser). Sent once, never stored. */
export interface ChatImage {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  data: string;
}

export interface ChatTurn {
  role: "user" | "assistant";
  text: string;
  /** What became of a proposal shown with this reply (assistant turns), so the next reply knows. */
  note?: string;
  /** Screenshots sent with this message (the newest athlete turn only). */
  images?: ChatImage[];
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const pace = (s: number | undefined) => s == null ? "?" : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

/** The plan, what was done, and recent runs, as plain lines for the model. Summaries only: no GPS, no raw payloads. */
export function formatContext(today: string, days: Workout[], statuses: Record<string, DayStatus>, edited: Record<string, string>, acts: Activity[]): string {
  const runs = new Map<string, Activity[]>();
  for (const a of acts) runs.set(a.date, [...(runs.get(a.date) ?? []), a]);
  const dayLines = days.map((w) => {
    const s = statuses[w.date];
    const ran = (runs.get(w.date) ?? [])
      .filter((a) => a.distanceM > 0)
      .map((a) => `${(a.distanceM / 1000).toFixed(1)} km ${a.sport} @${pace(a.movingS / (a.distanceM / 1000))}/km${a.avgHr ? ` HR ${Math.round(a.avgHr)}` : ""}`);
    return [
      `${w.date} ${DOW[weekday(w.date)]}${w.date === today ? " (TODAY)" : ""}`,
      w.type === "rest" ? "rest" : `${w.type} ${w.km} km "${w.title.en}"${w.key ? " [key]" : ""}`,
      s ? `status: ${s.status}${s.reason ? ` (${s.reason})` : ""}${s.feel ? ` feel ${s.feel}/10` : ""}${s.note ? ` "${s.note.slice(0, 120)}"` : ""}` : "",
      ran.length ? `ran: ${ran.join("; ")}` : "",
      edited[w.date] ? `edited (${edited[w.date]})` : "",
    ].filter(Boolean).join(" | ");
  });
  const outline = TLV_OUTLINE.filter((o) => o.weekStart >= addDays(today, -6)).map((o) => `${o.weekStart} ${o.phase.en} ${o.km} km: ${o.key.en}`);
  const races = RACES.filter((r) => r.date >= today).map((r) => `${r.date} ${r.name.en}, goal ${r.goalTime} (${pace(r.goalPace)}/km)`);
  return [
    `Today: ${today} (${DOW[weekday(today)]}), Israel time.`,
    `Races ahead: ${races.join("; ") || "none"}`,
    "",
    "Plan by day (after edits). Weeks still all rest are not written yet: the athlete writes them in the app.",
    ...dayLines,
    "",
    "Outline (weekly km and key sessions):",
    ...outline,
  ].join("\n");
}

const KIND_HELP = DAY_KINDS.map((k) => `${k.kind}${k.x ? ` (x = ${k.x.en})` : ""}`).join(", ");

export const SYSTEM_PROMPT = `You are the running coach inside the athlete's marathon training app. The athlete trains for the Tel Aviv Marathon (goal 3:35-3:38). They write to you mostly in Hebrew: answer in the language they wrote in, briefly and plainly, like a coach texting.

You can change the plan only by calling propose_changes. Nothing changes when you call it: the app shows the athlete a card with the change and the safety checks, and they tap Approve or Dismiss. So never say a change is done; say what you propose and that it waits for their approval. If the athlete only asks a question, answer it without proposing anything.

How to change days:
- swap: two days trade workouts. Use it to move a session to another day, because it keeps the exact workout (for example the 5 km test or the half marathon long run). A swap with a rest day moves the session and leaves rest behind.
- set: a day becomes a new workout of one kind: ${KIND_HELP}. km is the whole run including warm-up and cool-down; x is the extra number for that kind.
- Only days from today up to ${CHAT_HORIZON_DAYS} days ahead. Race day can't change, and race week only gets easier. Strength and mobility sessions, past days and logged runs can't be changed here: send the athlete to the day page for those.

Coaching rules the plan follows: no two hard days in a row (hard = tempo, threshold, intervals, MP, test, long run); weekly volume rises at most ~10%; the last 3 weeks before a race never add load; a session missed for illness, fever or a niggle is not made up; heart rate from the wrist is unreliable for this athlete, so pace and effort lead. Prefer the smallest change that solves the athlete's problem, and say why in one or two sentences.

The athlete may attach screenshots (usually Garmin: laps, splits, heart rate, training effect). Read them carefully and use the numbers; if something is cut off or unreadable, say so rather than guess. You see a screenshot only in the message it came with, so when it matters later, write the key numbers in your reply (distance, time, pace and heart rate per lap).

The tool answers with the checks. A "block" means the change can't be made: fix it and call again, or explain. "warnings" are allowed but you must tell the athlete about them honestly. Call the tool again only to fix a blocked or wrong proposal: the last successful call is the one the athlete sees. Put every day of one change in a single call.`;

export const PROPOSE_TOOL: BetaTool = {
  name: "propose_changes",
  description: "Propose changes to planned days. Shown to the athlete for approval; nothing is saved by this call. Returns the safety checks (block, warnings) and the days before/after.",
  input_schema: {
    type: "object",
    properties: {
      changes: {
        type: "array",
        description: "Each day at most once across all entries.",
        items: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["set", "swap"] },
            date: { type: "string", description: "YYYY-MM-DD" },
            with: { type: "string", description: "swap only: the other day, YYYY-MM-DD" },
            kind: { type: "string", enum: DAY_KINDS.map((k) => k.kind), description: "set only" },
            km: { type: "number", description: "set only: total km (0 for rest)" },
            x: { type: "number", description: "set only: reps / km at pace / strides, by kind" },
          },
          required: ["action", "date"],
        },
      },
      summary: { type: "string", description: "One line for the approval card, in the athlete's language." },
    },
    required: ["changes", "summary"],
  },
};

export interface ChatProposal {
  changes: ChatChange[];
  summary: string;
  lines: ChatCheck["lines"];
  warnings: Text[];
  weeks: ChatCheck["weeks"];
}

export interface ChatDeps {
  today: string;
  context: string;
  /** Monday -> the week's 7 workouts with overrides applied. */
  loadWeeks: (mondays: string[]) => Promise<Record<string, Workout[]>>;
  create: (params: MessageCreateParamsNonStreaming) => Promise<BetaMessage>;
}

function toMessages(history: ChatTurn[]): BetaMessageParam[] {
  return history.map((h): BetaMessageParam => {
    const text = h.note ? `${h.text}\n\n[${h.note}]` : h.text;
    if (!h.images?.length) return { role: h.role, content: text };
    const blocks: BetaContentBlockParam[] = h.images.map((im) => ({ type: "image", source: { type: "base64", media_type: im.mediaType, data: im.data } }));
    blocks.push({ type: "text", text: text || "(screenshot attached, no text)" });
    return { role: h.role, content: blocks };
  });
}

/** One reply: loops over propose_changes calls (at most MAX_TOOL_ROUNDS), returns the text and the last valid proposal. */
export async function runChat(history: ChatTurn[], deps: ChatDeps): Promise<{ text: string; proposal: ChatProposal | null }> {
  const messages = toMessages(history);
  let proposal: ChatProposal | null = null;
  const texts: string[] = [];
  for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
    const res = await deps.create({
      model: CHAT_MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium" },
      system: [
        { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
        { type: "text", text: deps.context },
      ],
      tools: [PROPOSE_TOOL],
      // Last round: answer in words only (the tool stays declared, since earlier turns hold its calls).
      ...(round === MAX_TOOL_ROUNDS ? { tool_choice: { type: "none" as const } } : {}),
      messages,
    });
    for (const b of res.content) if (b.type === "text" && b.text.trim()) texts.push(b.text.trim());
    if (res.stop_reason === "refusal") {
      return { text: texts.join("\n\n") || "I can't help with that one.", proposal: null };
    }
    if (res.stop_reason !== "tool_use") break;
    const calls = res.content.filter((b): b is BetaToolUseBlock => b.type === "tool_use");
    messages.push({ role: "assistant", content: res.content as BetaContentBlockParam[] });
    const results: BetaToolResultBlockParam[] = [];
    for (const call of calls) {
      const input = (call.input ?? {}) as Record<string, unknown>;
      const changes = call.name === "propose_changes" ? parseChanges(input.changes) : null;
      if (!changes) {
        results.push({ type: "tool_result", tool_use_id: call.id, is_error: true, content: "Malformed changes: check action, dates (YYYY-MM-DD), kind and km; at most 10 entries." });
        continue;
      }
      const check = checkChatChanges(changes, await deps.loadWeeks(weeksTouched(changes)), deps.today);
      if (!check.block) {
        const summary = typeof input.summary === "string" ? input.summary.slice(0, 300) : "";
        proposal = { changes, summary, lines: check.lines, warnings: check.warnings, weeks: check.weeks };
      }
      results.push({
        type: "tool_result",
        tool_use_id: call.id,
        content: JSON.stringify({
          ok: !check.block,
          block: check.block?.en ?? null,
          warnings: check.warnings.map((w) => w.en),
          days: check.lines.map((l) => `${l.date}: ${l.before.en} -> ${l.after.en}`),
          weekKm: check.weeks,
          shown_to_athlete: !check.block,
        }),
      });
    }
    messages.push({ role: "user", content: results });
    texts.length = 0; // keep only the text after the last tool round: earlier text is the model thinking aloud
  }
  return { text: texts.join("\n\n"), proposal };
}
