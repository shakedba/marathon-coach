/** Server actions can be called from the public /login page too (the root layout holds the coach bubble): each checks the session itself. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sessionToken } from "./auth";

const h = vi.hoisted(() => ({ cookie: undefined as string | undefined, db: [] as string[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (h.cookie === undefined ? undefined : { value: h.cookie }), set: () => h.db.push("cookie") }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("@/lib/db", () => new Proxy({}, { has: () => true, get: (_, k) => (k === "then" ? undefined : async () => { h.db.push(String(k)); return null; }) }));
vi.mock("@/lib/sync", () => ({ garminClient: async () => null, persistGarmin: async () => {}, pushWorkouts: async () => [], syncAll: async () => { h.db.push("sync"); return { errors: [] }; } }));

process.env.APP_PASSWORD = "pw-for-tests";
process.env.ENCRYPTION_KEY = "test-key-0123456789";

describe("server actions need a session", () => {
  beforeEach(() => { h.db.length = 0; });

  it.each([["no cookie", undefined], ["a wrong cookie", "0".repeat(64)]])("%s: every action is refused before it reads or writes anything", async (_, cookie) => {
    h.cookie = cookie;
    const actions = Object.entries(await import("@/app/actions")) as [string, (...a: unknown[]) => Promise<unknown>][];
    expect(actions.length).toBeGreaterThan(15);
    for (const [name, run] of actions) await expect(run(new FormData(), 0, true), name).rejects.toThrow("not signed in");
    expect(h.db).toEqual([]);
  });

  it("with the session cookie they run", async () => {
    h.cookie = await sessionToken();
    const { syncNow } = await import("@/app/actions");
    await syncNow();
    expect(h.db).toContain("sync");
  });
});
