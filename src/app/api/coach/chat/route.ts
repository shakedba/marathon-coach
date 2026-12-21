import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import * as db from "@/lib/db";
import { formatContext, parseHistory, runChat } from "@/lib/coach-chat";
import { dbConfigured, loadPlanWeeks } from "@/lib/data";
import { addDays, todayLocal, weekStart } from "@/lib/dates";
import { planWeek } from "@/lib/plan";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Coach chat (signed-in only: not in the proxy's public list). Sends the plan, day statuses and run summaries to
 * Claude; returns the reply and, at most, one proposal. Saves nothing: approving is a separate server action.
 * Off until ANTHROPIC_API_KEY is set.
 */
export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "off" }, { status: 503 });
  if (!dbConfigured()) return NextResponse.json({ error: "no database" }, { status: 503 });
  const body = (await req.json().catch(() => null)) as { messages?: unknown } | null;
  const history = parseHistory(body?.messages);
  if (!history) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const today = todayLocal();
  const from = addDays(weekStart(today), -7);
  const to = addDays(weekStart(today), 7 * 5 - 1); // last week, this week and the next three
  const [overrides, statuses, edited, acts] = await Promise.all([
    db.overridesBetween(from, to), db.statusesBetween(from, to), db.editedDatesBetween(from, to), db.activitiesBetween(addDays(today, -21), today),
  ]);
  const days = Array.from({ length: 5 }, (_, i) => planWeek(addDays(from, 7 * i), overrides)).flat();
  const context = formatContext(today, days, statuses, Object.fromEntries([...edited].map((d) => [d, "changed from the plan"])), acts);

  const client = new Anthropic();
  try {
    const r = await runChat(history, { today, context, loadWeeks: loadPlanWeeks, create: (p) => client.beta.messages.create(p) });
    return NextResponse.json(r);
  } catch (e) {
    const status = e instanceof Anthropic.RateLimitError ? 429 : 502;
    console.error("coach chat failed", e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : e);
    return NextResponse.json({ error: status === 429 ? "busy" : "failed" }, { status });
  }
}
