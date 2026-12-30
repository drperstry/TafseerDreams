import { beforeEach, describe, expect, it, vi } from "vitest";

const { answers, calls } = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, calls: [] as unknown[][] }));
/** Just enough of supabase-js: each table answers with its entry in `answers`. */
vi.mock("../mobile/src/lib/supabase", () => {
  const query = (name: string) => {
    const q: any = { then: (ok: any, no: any) => Promise.resolve({ data: null, error: null, ...(answers[name] as object) }).then(ok, no) };
    for (const m of ["select", "eq", "neq", "lt", "order", "limit", "maybeSingle"]) q[m] = (...a: unknown[]) => { calls.push([name, m, ...a]); return q; };
    return q;
  };
  return { supabase: { from: query } };
});
import { loadChatInfo, loadMessages, mergeMessages, PAGE } from "../mobile/src/lib/chat-load";
import { dbErrorKey } from "../mobile/src/lib/db-errors";

const offline = { error: { message: "TypeError: Network request failed" } };
const failure = (p: Promise<unknown>) => p.then(() => null, (e: Error) => dbErrorKey(e.message));
const msg = (n: number, conversation_id = "c") =>
  ({ id: `m${n}`, conversation_id, created_at: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString() }) as any;
const ids = (m: { id: string }[]) => m.map((x) => x.id);

beforeEach(() => { for (const k of Object.keys(answers)) delete answers[k]; calls.length = 0; });

describe("loadMessages", () => {
  it("fails instead of answering with an empty chat", async () => {
    answers.messages = offline;
    expect(await failure(loadMessages("c"))).toBe("networkError");
    expect(await failure(loadMessages("c", msg(1).created_at))).toBe("networkError");
  });

  it("knows an empty chat and the last page", async () => {
    answers.messages = { data: [] };
    expect(await loadMessages("c")).toEqual({ rows: [], hasMore: false });
    answers.messages = { data: Array.from({ length: PAGE }, (_, i) => msg(PAGE - i)) };
    expect((await loadMessages("c")).hasMore).toBe(true);
  });

  it("asks only for messages before the oldest one shown", async () => {
    await loadMessages("c", "T");
    expect(calls).toContainEqual(["messages", "lt", "created_at", "T"]);
  });
});

describe("mergeMessages", () => {
  it("adds an older page without repeating a message", () => {
    expect(ids(mergeMessages([msg(4), msg(3)], [msg(3), msg(2)], "c"))).toEqual(["m4", "m3", "m2"]);
  });

  it("keeps a message that arrived while the newest page was loading", () => {
    expect(ids(mergeMessages([msg(5)], [msg(4), msg(3)], "c"))).toEqual(["m5", "m4", "m3"]);
  });

  it("drops the messages of another conversation", () => {
    expect(ids(mergeMessages([msg(9, "other")], [msg(1)], "c"))).toEqual(["m1"]);
  });
});

describe("loadChatInfo", () => {
  const conv = { kind: "consultation", is_open: true, subject: null };
  beforeEach(() => Object.assign(answers, {
    conversations: { data: conv },
    orders: { data: { id: "o", is_anonymous: true } },
    conversation_members: { data: [{ user_id: "u", profiles: { display_name: "N", role: "user" } }] },
  }));

  it("reads the conversation, the order, the other member and the block", async () => {
    const info = { conv, order: { id: "o", is_anonymous: true }, member: { id: "u", name: "N", role: "user" }, canBlock: true };
    expect(await loadChatInfo("c", "me")).toEqual({ ...info, blockedByMe: false });
    answers.user_blocks = { data: { blocked_id: "u" } };
    expect(await loadChatInfo("c", "me")).toEqual({ ...info, blockedByMe: true });
  });

  it.each(["conversations", "orders", "conversation_members", "user_blocks"])("fails when %s can't be read", async (table) => {
    answers[table] = offline;
    expect(await failure(loadChatInfo("c", "me"))).toBe("networkError");
  });

  it("does not offer to block support or an admin", async () => {
    answers.conversations = { data: { ...conv, kind: "support" } };
    expect((await loadChatInfo("c", "me")).canBlock).toBe(false);
    answers.conversations = { data: conv };
    answers.conversation_members = { data: [{ user_id: "a", profiles: { display_name: "A", role: "admin" } }] };
    expect((await loadChatInfo("c", "me")).canBlock).toBe(false);
  });
});
