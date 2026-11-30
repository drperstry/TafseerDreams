import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Parse the dictionaries from source (the module imports React Native, so we
// don't execute it here).
const src = readFileSync(new URL("../mobile/src/lib/i18n.ts", import.meta.url), "utf8");
const block = (start: string) => {
  const from = src.indexOf(start);
  return src.slice(from, src.indexOf("\n};", from));
};
const entries = (b: string) => Object.fromEntries([...b.matchAll(/^\s{2}(\w+): "((?:[^"\\]|\\.)*)",?$/gm)].map((m) => [m[1], m[2]]));
const ar = entries(block("const ar = {"));
const en = entries(block("const en: Dict = {"));

describe("i18n", () => {
  it("Arabic and English have exactly the same keys", () => {
    expect(Object.keys(ar).length).toBeGreaterThan(150);
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
  });
  it("no empty translations", () => {
    for (const [k, v] of [...Object.entries(ar), ...Object.entries(en)]) expect(v, k).not.toBe("");
  });
  it("Arabic strings are actually Arabic", () => {
    const latinOnly = Object.entries(ar).filter(([, v]) => !/[؀-ۿ]/.test(v)).map(([k]) => k);
    // brand names / symbols allowed to stay Latin
    expect(latinOnly.filter((k) => !["language", "payApple", "payGoogle", "addPasskey"].includes(k))).toEqual([]);
  });
  it("placeholders match between languages", () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of Object.keys(ar)) expect(vars(ar[k]), k).toBe(vars(en[k]));
  });
  it("every t(\"key\") used in the app exists", async () => {
    const { execSync } = await import("node:child_process");
    const used = execSync(`grep -rhoE "\\bt\\(\\"[a-zA-Z_]+\\"" mobile/src`, { cwd: new URL("..", import.meta.url) })
      .toString().split("\n").filter(Boolean).map((s) => s.slice(3, -1));
    const missing = [...new Set(used)].filter((k) => !(k in ar));
    expect(missing).toEqual([]);
  });
});
