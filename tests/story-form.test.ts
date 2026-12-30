import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data?: unknown; error?: { message: string } };
const { answers } = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
/** Just enough of supabase-js: each table answers with its entry in `answers`. */
vi.mock("../mobile/src/lib/supabase", () => ({
  supabase: {
    from: (name: string) => {
      const q: any = { maybeSingle: async () => ({ data: null, error: null, ...(answers[name] as object) }) };
      for (const m of ["select", "eq"]) q[m] = () => q;
      return q;
    },
  },
}));
import { dbErrorKey } from "../mobile/src/lib/db-errors";
import { loadStoryForm } from "../mobile/src/lib/story-form";

const set = (v: Record<string, Result>) => Object.assign(answers, v);
const failure = (p: Promise<unknown>) => p.then(() => null, (e: Error) => dbErrorKey(e.message));
const offline = { data: null, error: { message: "TypeError: Network request failed" } };

beforeEach(() => set({
  fulfilled_stories: { data: null, error: undefined },
  orders: { data: { dream_text: "the dream" }, error: undefined },
}));

describe("loadStoryForm", () => {
  it("starts from the story already shared", async () => {
    set({ fulfilled_stories: { data: { dream_text: "d", interpretation: "i", fulfillment: "f" } } });
    expect(await loadStoryForm("o")).toEqual({ dream: "d", interpretation: "i", fulfillment: "f" });
  });

  it("keeps an optional interpretation empty", async () => {
    set({ fulfilled_stories: { data: { dream_text: "d", interpretation: null, fulfillment: "f" } } });
    expect(await loadStoryForm("o")).toEqual({ dream: "d", interpretation: "", fulfillment: "f" });
  });

  it("starts from the order's dream when nothing was shared yet", async () => {
    expect(await loadStoryForm("o")).toEqual({ dream: "the dream", interpretation: "", fulfillment: "" });
  });

  it("opens empty for an order without a written dream", async () => {
    set({ orders: { data: { dream_text: null } } });
    expect(await loadStoryForm("o")).toEqual({ dream: "", interpretation: "", fulfillment: "" });
  });

  it.each(["fulfilled_stories", "orders"])("fails when %s can't be read", async (table) => {
    set({ [table]: offline });
    expect(await failure(loadStoryForm("o"))).toBe("networkError");
  });

  it("fails when the order is not there", async () => {
    set({ orders: { data: null } });
    expect(await failure(loadStoryForm("o"))).not.toBeNull();
  });
});
