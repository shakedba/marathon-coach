import { describe, expect, it } from "vitest";
import { addUserTurn, chatTitle, MAX_IMAGE_CHARS, MODEL_WINDOW, modelHistory, parseIncoming, withDecision, type StoredTurn } from "./chat-store";
import type { ChatProposal } from "./coach-chat";

const AT = "2026-12-23T06:00:00.000Z";
const IMG = { mediaType: "image/jpeg", data: "QUJDRA==" };
const proposal = { changes: [{ action: "swap", date: "2026-12-24", with: "2026-12-25" }], summary: "s", lines: [{ date: "2026-12-24", before: { en: "a", he: "a" }, after: { en: "b", he: "b" } }], warnings: [], weeks: [] } as unknown as ChatProposal;

describe("parseIncoming", () => {
  it("takes text, screenshots or both, for a new or an existing chat", () => {
    expect(parseIncoming({ text: " hi " })).toEqual({ chatId: null, text: "hi", images: [] });
    expect(parseIncoming({ chatId: 7, text: "", images: [IMG] })).toEqual({ chatId: 7, text: "", images: [IMG] });
  });
  it("rejects an empty message, bad ids, oversized text, too many or malformed images", () => {
    expect(parseIncoming({ text: "  " })).toBeNull();
    expect(parseIncoming({ chatId: -1, text: "x" })).toBeNull();
    expect(parseIncoming({ chatId: "abc", text: "x" })).toBeNull();
    expect(parseIncoming({ text: "x".repeat(4001) })).toBeNull();
    expect(parseIncoming({ text: "x", images: [IMG, IMG, IMG, IMG] })).toBeNull();
    expect(parseIncoming({ text: "x", images: [{ ...IMG, mediaType: "image/svg+xml" }] })).toBeNull();
    expect(parseIncoming({ text: "x", images: [{ ...IMG, data: "not base64!" }] })).toBeNull();
    expect(parseIncoming({ text: "x", images: [{ ...IMG, data: "A".repeat(MAX_IMAGE_CHARS + 4) }] })).toBeNull();
    expect(parseIncoming(null)).toBeNull();
  });
});

describe("addUserTurn", () => {
  it("appends after an answer", () => {
    const t = addUserTurn([{ role: "user", text: "a" }, { role: "assistant", text: "b" }], "c", 1, AT);
    expect(t).toEqual([{ role: "user", text: "a" }, { role: "assistant", text: "b" }, { role: "user", text: "c", images: 1, at: AT }]);
  });
  it("joins a message that never got an answer, so turns keep alternating", () => {
    expect(addUserTurn([{ role: "user", text: "a", images: 1 }], "b", 2, AT)).toEqual([{ role: "user", text: "a\n\nb", images: 3, at: AT }]);
  });
  it("sending the same text again (a retry) does not repeat it", () => {
    expect(addUserTurn([{ role: "user", text: "a", images: 1 }], "a", 1, AT)).toEqual([{ role: "user", text: "a", images: 1, at: AT }]);
  });
});

describe("modelHistory", () => {
  it("attaches this request's screenshots to the newest message only, and says older ones are gone", () => {
    const turns: StoredTurn[] = [
      { role: "user", text: "old run", images: 1 },
      { role: "assistant", text: "nice", proposal, decision: "dismissed" },
      { role: "user", text: "today's run", images: 1 },
    ];
    const h = modelHistory(turns, [IMG as never]);
    expect(h[0]).toEqual({ role: "user", text: "old run\n[1 screenshot(s) were sent here; you can no longer see them]" });
    expect(h[1]).toEqual({ role: "assistant", text: "nice", note: "Your proposal (2026-12-24 -> b): dismissed." });
    expect(h[2]).toEqual({ role: "user", text: "today's run", images: [IMG] });
  });
  it("a resent message whose screenshots are lost says so", () => {
    expect(modelHistory([{ role: "user", text: "", images: 2 }], [])).toEqual([{ role: "user", text: "[2 screenshot(s) were sent here; you can no longer see them]" }]);
  });
  it("keeps the most recent turns, starting with the athlete", () => {
    const turns: StoredTurn[] = Array.from({ length: 51 }, (_, i) => ({ role: i % 2 ? "assistant" : "user", text: String(i) }));
    const h = modelHistory(turns, []);
    expect(h.length).toBeLessThanOrEqual(MODEL_WINDOW);
    expect(h[0].role).toBe("user");
    expect(h.at(-1)).toEqual({ role: "user", text: "50" });
  });
});

describe("chatTitle and withDecision", () => {
  it("titles a chat by its first line, shortened", () => {
    expect(chatTitle([{ role: "user", text: "מבחן 5 ק\"מ\nפרטים" }])).toBe('מבחן 5 ק"מ');
    expect(chatTitle([{ role: "user", text: "x".repeat(80) }])).toHaveLength(60);
    expect(chatTitle([{ role: "user", text: "", images: 1 }])).toBe("📷");
  });
  it("records one answer per proposal, only on a reply that has one", () => {
    const turns: StoredTurn[] = [{ role: "user", text: "a" }, { role: "assistant", text: "b", proposal }];
    const answered = withDecision(turns, 1, "approved");
    expect(answered?.[1].decision).toBe("approved");
    expect(withDecision(answered!, 1, "dismissed")).toBeNull();
    expect(withDecision(turns, 0, "approved")).toBeNull();
    expect(withDecision(turns, 5, "approved")).toBeNull();
  });
});
