import { describe, expect, it } from "vitest";
import type { BetaMessage, MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { formatContext, runChat, type ChatDeps } from "./coach-chat";
import { planWeek } from "./plan";

const TODAY = "2026-12-21";

describe("formatContext", () => {
  it("lists the plan, statuses and runs (no GPS), and marks today", () => {
    const days = planWeek("2026-12-21", {});
    const ctx = formatContext(TODAY, days, { "2026-12-21": { date: "2026-12-21", status: "done", feel: 3 } }, { "2026-12-22": "swap:2026-12-23" }, [
      { id: "garmin:1", source: "garmin", startLocal: "2026-12-21T07:00:00", date: "2026-12-21", sport: "running", name: "Run", distanceM: 10300, movingS: 3390, avgHr: 152 },
    ]);
    expect(ctx).toMatch(/2026-12-21 Mon \(TODAY\) \| easy 10 km .* \| status: done feel 3\/10 \| ran: 10\.3 km running @5:29\/km HR 152/);
    expect(ctx).toMatch(/2026-12-22 Tue .*edited \(swap:2026-12-23\)/);
    expect(ctx).toMatch(/Tel Aviv Marathon, goal/);
  });
});

/** A fake model: returns the queued replies in order and records each request. */
function fake(replies: Partial<BetaMessage>[]) {
  const calls: MessageCreateParamsNonStreaming[] = [];
  const deps: ChatDeps = {
    today: TODAY,
    context: "ctx",
    loadWeeks: async (mondays) => Object.fromEntries(mondays.map((m) => [m, planWeek(m, {})])),
    create: async (p) => {
      calls.push(structuredClone(p));
      const r = replies.shift();
      if (!r) throw new Error("no more replies");
      return { stop_reason: "end_turn", content: [], ...r } as BetaMessage;
    },
  };
  return { deps, calls };
}
const text = (t: string) => ({ type: "text", text: t, citations: null }) as const;
const propose = (id: string, changes: unknown[], summary = "s") => ({ type: "tool_use", id, name: "propose_changes", input: { changes, summary } }) as const;
const ASK = [{ role: "user" as const, text: "אין לי רצועה מחר" }];

describe("runChat", () => {
  it("a plain answer: one call, no proposal, Opus with server-side fallbacks and a cached system prompt", async () => {
    const { deps, calls } = fake([{ content: [text("שלום")] as never }]);
    expect(await runChat(ASK, deps)).toEqual({ text: "שלום", proposal: null });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ model: "claude-opus-5-5", fallbacks: "default", betas: ["server-side-fallback-2026-07-01"], output_config: { effort: "medium" } });
    expect((calls[0].system as { cache_control?: unknown }[])[0].cache_control).toEqual({ type: "ephemeral" });
  });

  it("screenshots go to the model as image blocks before the text, and the prompt says how to use them", async () => {
    const { deps, calls } = fake([{ content: [text("5 ק\"מ ב-22:07")] as never }]);
    await runChat([{ role: "user", text: "", images: [{ mediaType: "image/jpeg", data: "QUJD" }] }], deps);
    const content = calls[0].messages[0].content as { type: string; source?: unknown; text?: string }[];
    expect(content.map((b) => b.type)).toEqual(["image", "text"]);
    expect(content[0].source).toEqual({ type: "base64", media_type: "image/jpeg", data: "QUJD" });
    expect(content[1].text).toMatch(/screenshot/);
    expect((calls[0].system as { text: string }[])[0].text).toMatch(/screenshots/);
  });

  it("a proposal is checked, returned for approval and its checks are sent back to the model", async () => {
    const { deps, calls } = fake([
      { stop_reason: "tool_use", content: [text("bodek"), propose("t1", [{ action: "swap", date: "2026-12-22", with: "2026-12-23" }], "החלפה")] as never },
      { content: [text("הצעתי להחליף. מחכה לאישור שלך.")] as never },
    ]);
    const r = await runChat(ASK, deps);
    expect(r.text).toBe("הצעתי להחליף. מחכה לאישור שלך.");
    expect(r.proposal).toMatchObject({ summary: "החלפה", changes: [{ action: "swap", date: "2026-12-22", with: "2026-12-23" }] });
    expect(r.proposal!.lines).toHaveLength(2);
    const back = calls[1].messages.at(-1)!.content as { type: string; content: string }[];
    expect(back[0].type).toBe("tool_result");
    expect(JSON.parse(back[0].content)).toMatchObject({ ok: true, block: null, shown_to_athlete: true });
  });

  it("a blocked proposal isn't shown; the fixed one is", async () => {
    const { deps, calls } = fake([
      { stop_reason: "tool_use", content: [propose("t1", [{ action: "set", date: "2026-12-20", kind: "easy", km: 8 }])] as never },
      { stop_reason: "tool_use", content: [propose("t2", [{ action: "set", date: "2026-12-22", kind: "easy", km: 8 }])] as never },
      { content: [text("ok")] as never },
    ]);
    const r = await runChat(ASK, deps);
    const first = (calls[1].messages.at(-1)!.content as { content: string }[])[0];
    expect(JSON.parse(first.content)).toMatchObject({ ok: false, shown_to_athlete: false });
    expect(r.proposal?.changes).toEqual([{ action: "set", date: "2026-12-22", kind: "easy", km: 8 }]);
  });

  it("malformed tool input is an error result, not a proposal", async () => {
    const { deps, calls } = fake([
      { stop_reason: "tool_use", content: [propose("t1", [{ action: "delete", date: "2026-12-22" }])] as never },
      { content: [text("sorry")] as never },
    ]);
    const r = await runChat(ASK, deps);
    expect(r.proposal).toBeNull();
    expect((calls[1].messages.at(-1)!.content as { is_error?: boolean }[])[0].is_error).toBe(true);
  });

  it("stops after a bounded number of tool rounds; the last round can't call the tool", async () => {
    const loop = Array.from({ length: 4 }, (_, i) => ({ stop_reason: "tool_use", content: [propose(`t${i}`, [{ action: "set", date: "2026-12-20", kind: "easy", km: 8 }])] }));
    const { deps, calls } = fake([...loop, { content: [text("enough")] }] as never);
    const r = await runChat(ASK, deps);
    expect(calls).toHaveLength(5);
    expect(calls[4].tool_choice).toEqual({ type: "none" });
    expect(r).toEqual({ text: "enough", proposal: null });
  });

  it("a refusal returns no proposal", async () => {
    const { deps } = fake([{ stop_reason: "refusal", content: [] }]);
    expect((await runChat(ASK, deps)).proposal).toBeNull();
  });
});
