import { beforeEach, describe, expect, it } from "vitest";
import { createDraftStore, DRAFT_TTL_MS } from "../mobile/src/lib/dream-draft-store";

const data = new Map<string, string>();
const storage = {
  getItem: async (k: string) => data.get(k) ?? null,
  setItem: async (k: string, v: string) => { data.set(k, v); },
  removeItem: async (k: string) => { data.delete(k); },
};
let time = 1_000;
const store = createDraftStore(storage, () => time);

describe("dream draft", () => {
  beforeEach(() => { data.clear(); time = 1_000; });

  it("restores the text for the same account", async () => {
    await store.save("u1", "رأيت بحراً");
    expect(await store.load("u1")).toBe("رأيت بحراً");
  });
  it("never shows a draft to another account, and deletes it", async () => {
    await store.save("u1", "private dream");
    expect(await store.load("u2")).toBe("");
    expect(data.size).toBe(0);
  });
  it("drops an expired draft", async () => {
    await store.save("u1", "old dream");
    time += DRAFT_TTL_MS;
    expect(await store.load("u1")).toBe("");
    expect(data.size).toBe(0);
  });
  it("clears on request and when the text is emptied", async () => {
    await store.save("u1", "dream");
    await store.save("u1", "  ");
    expect(data.size).toBe(0);
    await store.save("u1", "dream");
    await store.clear();
    expect(await store.load("u1")).toBe("");
  });
  it("survives corrupt data and storage errors", async () => {
    await store.save("u1", "dream");
    data.set([...data.keys()][0], "{not json");
    expect(await store.load("u1")).toBe("");
    const fail = async () => { throw new Error("storage full"); };
    const broken = createDraftStore({ getItem: fail, setItem: fail, removeItem: fail });
    await broken.save("u1", "dream");
    expect(await broken.load("u1")).toBe("");
  });
});
