import { beforeEach, describe, expect, it } from "vitest";
import { createChatDraftStore, MAX_CHAT_DRAFTS } from "../mobile/src/lib/chat-draft-store";
import { DRAFT_TTL_MS } from "../mobile/src/lib/dream-draft-store";

const data = new Map<string, string>();
const storage = {
  getItem: async (k: string) => data.get(k) ?? null,
  setItem: async (k: string, v: string) => { data.set(k, v); },
  removeItem: async (k: string) => { data.delete(k); },
};
let time = 1_000;
const store = createChatDraftStore(storage, () => time);

describe("chat drafts", () => {
  beforeEach(() => { data.clear(); time = 1_000; });

  it("keeps a separate draft per conversation, also when saved at the same time", async () => {
    await Promise.all([store.save("u1", "a", "تفسير رؤياك"), store.save("u1", "b", "hello")]);
    expect(await store.load("u1", "a")).toBe("تفسير رؤياك");
    expect(await store.load("u1", "b")).toBe("hello");
    expect(await store.load("u1", "c")).toBe("");
  });
  it("removes only the sent conversation's draft", async () => {
    await store.save("u1", "a", "one");
    await store.save("u1", "b", "two");
    await store.save("u1", "a", "");
    expect(await store.load("u1", "a")).toBe("");
    expect(await store.load("u1", "b")).toBe("two");
    await store.save("u1", "b", "  ");
    expect(data.size).toBe(0);
  });
  it("never shows drafts to another account, and deletes them", async () => {
    await store.save("u1", "a", "private");
    expect(await store.load("u2", "a")).toBe("");
    expect(data.size).toBe(0);
  });
  it("drops expired drafts whichever chat is opened", async () => {
    await store.save("u1", "a", "old");
    time += DRAFT_TTL_MS;
    expect(await store.load("u1", "b")).toBe("");
    expect(data.size).toBe(0);
  });
  it("sign-out wins over a save still in progress", async () => {
    const saving = store.save("u1", "a", "private");
    await store.clear();
    await saving;
    expect(data.size).toBe(0);
  });
  it("keeps only the most recent drafts", async () => {
    for (let i = 0; i <= MAX_CHAT_DRAFTS; i++) await store.save("u1", `c${i}`, "x");
    expect(await store.load("u1", "c0")).toBe("");
    expect(await store.load("u1", `c${MAX_CHAT_DRAFTS}`)).toBe("x");
  });
  it("survives corrupt data and storage errors", async () => {
    await store.save("u1", "a", "x");
    data.set([...data.keys()][0], "{not json");
    expect(await store.load("u1", "a")).toBe("");
    await store.save("u1", "a", "again");
    expect(await store.load("u1", "a")).toBe("again");
    const fail = async () => { throw new Error("storage full"); };
    const broken = createChatDraftStore({ getItem: fail, setItem: fail, removeItem: fail });
    await broken.save("u1", "a", "x");
    await broken.clear();
    expect(await broken.load("u1", "a")).toBe("");
  });
});
