import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import * as db from "@/lib/db";
import { addUserTurn, chatTitle, MAX_BODY_CHARS, MAX_STORED_TURNS, modelHistory, parseIncoming, type StoredTurn } from "@/lib/chat-store";
import { formatContext, runChat } from "@/lib/coach-chat";
import { dbConfigured, loadPlanWeeks } from "@/lib/data";
import { addDays, todayLocal, weekStart } from "@/lib/dates";
import { planWeek } from "@/lib/plan";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** A stored chat and the list of chats: `c` = an id, "new" (an empty one) or the latest. Signed-in only, like POST. */
export async function GET(req: Request) {
  if (!dbConfigured()) return NextResponse.json({ error: "no database" }, { status: 503 });
  const c = new URL(req.url).searchParams.get("c");
  const chats = await db.coachChats(30);
  const id = c === "new" ? null : Number.isSafeInteger(Number(c)) && Number(c) > 0 ? Number(c) : chats[0]?.id ?? null;
  const chat = id ? await db.getCoachChat(id) : null;
  return NextResponse.json({ id: chat?.id ?? null, turns: chat?.turns ?? [], chats });
}

/**
 * Coach chat (signed-in only: not in the proxy's public list). Takes one message (text and up to 3 screenshots)
 * for a stored chat or a new one. The message is saved before the model is called and the reply after it, so a
 * dropped connection loses neither. Sends the plan, day statuses, run summaries and the screenshots to Claude;
 * screenshots are not stored. A proposal is only shown: approving is a separate server action.
 * Off until ANTHROPIC_API_KEY is set.
 */
export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "off" }, { status: 503 });
  if (!dbConfigured()) return NextResponse.json({ error: "no database" }, { status: 503 });
  const raw = await req.text().catch(() => "");
  if (raw.length > MAX_BODY_CHARS) return NextResponse.json({ error: "too large" }, { status: 413 });
  let body: unknown = null;
  try { body = JSON.parse(raw); } catch { /* handled below */ }
  const msg = parseIncoming(body);
  if (!msg) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const chat = msg.chatId ? await db.getCoachChat(msg.chatId) : null;
  if (msg.chatId && !chat) return NextResponse.json({ error: "not found" }, { status: 404 });
  if ((chat?.turns.length ?? 0) >= MAX_STORED_TURNS) return NextResponse.json({ error: "full" }, { status: 409 });

  const asked = addUserTurn(chat?.turns ?? [], msg.text, msg.images.length, new Date().toISOString());
  const title = chat?.title || chatTitle(asked);
  const chatId = chat ? chat.id : await db.createCoachChat(title, asked);
  if (chat) await db.updateCoachChat(chatId, title, asked);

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
    const r = await runChat(modelHistory(asked, msg.images), { today, context, loadWeeks: loadPlanWeeks, create: (p) => client.beta.messages.create(p) });
    const turns: StoredTurn[] = [...asked, { role: "assistant", text: r.text, proposal: r.proposal, at: new Date().toISOString() }];
    await db.updateCoachChat(chatId, title, turns);
    return NextResponse.json({ chatId, turns });
  } catch (e) {
    const status = e instanceof Anthropic.RateLimitError ? 429 : 502;
    console.error("coach chat failed", e instanceof Anthropic.APIError ? `${e.status} ${e.name}` : e);
    // The message stays saved without an answer; sending again joins it.
    return NextResponse.json({ error: status === 429 ? "busy" : "failed", chatId, turns: asked }, { status });
  }
}
