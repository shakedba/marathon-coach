/**
 * Coach chat conversations kept in the database (table coach_chats), so a chat survives the phone closing the tab.
 * The server owns the stored turns: it appends the athlete's message before calling the model and the reply after,
 * and records Approve / Dismiss on the stored proposal. Screenshots are sent to the model with the message they came
 * with and are never stored: a turn keeps only how many there were.
 * Pure functions here; the database calls are in db.ts.
 */
import type { ChatImage, ChatProposal, ChatTurn } from "./coach-chat";

export interface StoredTurn {
  role: "user" | "assistant";
  text: string;
  /** Screenshots sent with this message (not stored). */
  images?: number;
  proposal?: ChatProposal | null;
  decision?: "approved" | "dismissed";
  /** ISO time the turn was saved. */
  at?: string;
}

export interface ChatSummary {
  id: number;
  title: string;
  updatedAt: string;
}

export const MAX_TEXT = 4000;
export const MAX_IMAGES = 3;
/** Base64 characters per image (~1 MB of JPEG), so three still fit under MAX_BODY_CHARS (Vercel's 4.5 MB limit). */
export const MAX_IMAGE_CHARS = 1_400_000;
/** Vercel takes request bodies up to 4.5 MB. */
export const MAX_BODY_CHARS = 4_400_000;
/** Turns sent to the model: the most recent ones, starting with the athlete. */
export const MODEL_WINDOW = 40;
/** A chat this long asks for a new one (keeps rows and requests bounded). */
export const MAX_STORED_TURNS = 200;

const MEDIA = new Set(["image/jpeg", "image/png", "image/webp"]);
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;

/** The browser's request: an existing chat (or none), the new message and its screenshots. Null if anything is off. */
export function parseIncoming(input: unknown): { chatId: number | null; text: string; images: ChatImage[] } | null {
  const o = input as Record<string, unknown> | null;
  if (!o || typeof o !== "object") return null;
  const chatId = o.chatId == null ? null : Number(o.chatId);
  if (chatId !== null && (!Number.isSafeInteger(chatId) || chatId <= 0)) return null;
  const text = typeof o.text === "string" ? o.text.trim() : "";
  if (text.length > MAX_TEXT) return null;
  const raw = o.images ?? [];
  if (!Array.isArray(raw) || raw.length > MAX_IMAGES) return null;
  const images: ChatImage[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    if (!r || typeof r.mediaType !== "string" || !MEDIA.has(r.mediaType) || typeof r.data !== "string") return null;
    if (r.data.length === 0 || r.data.length > MAX_IMAGE_CHARS || !B64.test(r.data)) return null;
    images.push({ mediaType: r.mediaType as ChatImage["mediaType"], data: r.data });
  }
  if (!text && images.length === 0) return null;
  return { chatId, text, images };
}

/**
 * Adds the athlete's message. If the last message was never answered (the request failed or the phone dropped it),
 * the new one joins it, so turns keep alternating; sending the same text again does not repeat it.
 */
export function addUserTurn(turns: StoredTurn[], text: string, images: number, at: string): StoredTurn[] {
  const last = turns.at(-1);
  if (last?.role === "user") {
    const same = last.text === text;
    const joined = same || !text ? last.text : !last.text ? text : `${last.text}\n\n${text}`;
    const count = same ? Math.max(last.images ?? 0, images) : (last.images ?? 0) + images;
    return [...turns.slice(0, -1), { role: "user", text: joined, ...(count ? { images: count } : {}), at }];
  }
  return [...turns, { role: "user", text, ...(images ? { images } : {}), at }];
}

/** What the model is told about an earlier proposal, so its next reply knows what the athlete decided. */
export function noteFor(t: StoredTurn): string | undefined {
  if (!t.proposal) return undefined;
  const what = t.proposal.lines.map((l) => `${l.date} -> ${l.after.en}`).join(", ");
  const d = t.decision === "approved" ? "approved and saved" : t.decision === "dismissed" ? "dismissed" : "not answered yet";
  return `Your proposal (${what}): ${d}.`;
}

/**
 * The turns for the model: the last MODEL_WINDOW, starting with the athlete and ending with the new message, which
 * carries this request's screenshots. Older screenshots are gone, so their turns say so.
 */
export function modelHistory(turns: StoredTurn[], images: ChatImage[]): ChatTurn[] {
  let win = turns.slice(-MODEL_WINDOW);
  while (win.length && win[0].role !== "user") win = win.slice(1);
  return win.map((t, i) => {
    const current = i === win.length - 1;
    if (t.role === "assistant") {
      const note = noteFor(t);
      return { role: "assistant", text: t.text || "(no answer)", ...(note ? { note } : {}) };
    }
    const attached = current && images.length > 0;
    const old = t.images && !attached ? `[${t.images} screenshot(s) were sent here; you can no longer see them]` : "";
    const text = [t.text, old].filter(Boolean).join("\n") || (current ? "" : "(screenshot)");
    return { role: "user", text, ...(attached ? { images } : {}) };
  });
}

/** A short title from the first message. */
export function chatTitle(turns: StoredTurn[]): string {
  const first = turns.find((t) => t.role === "user");
  const line = (first?.text ?? "").split("\n")[0].trim();
  if (line) return line.length > 60 ? `${line.slice(0, 59)}…` : line;
  return first?.images ? "📷" : "";
}

/** Records the athlete's answer to the proposal shown with turn `index`. Null if there is none to answer. */
export function withDecision(turns: StoredTurn[], index: number, decision: "approved" | "dismissed"): StoredTurn[] | null {
  const t = turns[index];
  if (!t || t.role !== "assistant" || !t.proposal || t.decision) return null;
  return turns.map((x, i) => (i === index ? { ...x, decision } : x));
}
