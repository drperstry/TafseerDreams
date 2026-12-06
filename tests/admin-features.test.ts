import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FEATURE_GROUPS } from "../mobile/src/lib/admin";

// FEATURE_KEYS lives in features.tsx (imports React Native), so read it as text.
const src = readFileSync(new URL("../mobile/src/lib/features.tsx", import.meta.url), "utf8");
const keys = [...src.slice(src.indexOf("FEATURE_KEYS = ["), src.indexOf("] as const")).matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);

describe("admin feature switches", () => {
  it("lists every feature exactly once on the Features screen", () => {
    const grouped = FEATURE_GROUPS.flatMap((g) => g.keys as string[]);
    expect(keys.length).toBeGreaterThan(10);
    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...grouped].sort()).toEqual([...keys].sort());
  });
});
