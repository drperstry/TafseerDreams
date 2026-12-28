import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { callSlotErrorKey } from "../mobile/src/lib/call-slot-errors";

const dir = new URL("../supabase/migrations/", import.meta.url);
const FUNCTIONS = ["before_call_slot_insert", "book_call_slot", "release_call_slot"];

/** Every message raised by any version of the call times functions in the migrations. */
function raised(fn: string): string[] {
  return readdirSync(dir).filter((f) => f.endsWith(".sql")).flatMap((f) =>
    readFileSync(new URL(f, dir), "utf8").split(/(?=create or replace function )/)
      .filter((s) => s.startsWith(`create or replace function public.${fn}(`))
      .flatMap((s) => [...s.split("end $$;")[0].matchAll(/raise exception '([^']+)'/g)].map((m) => m[1])));
}

describe("callSlotErrorKey", () => {
  it.each(FUNCTIONS)("has a translated text for every refusal of %s", (fn) => {
    const messages = raised(fn);
    expect(messages.length).toBeGreaterThan(0);
    expect(messages.filter((m) => !callSlotErrorKey(m))).toEqual([]);
  });
  it("covers the voice calls switch and leaves other errors alone", () => {
    expect(callSlotErrorKey("feature disabled: voice_calls")).toBe("featureOff");
    expect(callSlotErrorKey("too many open slots")).toBe("slotErrLimit");
    expect(callSlotErrorKey("TypeError: Network request failed")).toBeNull();
  });
});
