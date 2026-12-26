// Draft of an unsent dream, kept only on this device (never uploaded).
// Pure logic with the storage passed in, so it is unit-tested without React Native.

export type DraftStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

const KEY = "tafseer.dreamDraft";
/** Private text: an abandoned draft is dropped after a week. */
export const DRAFT_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** One draft per device, tied to the account that wrote it. Storage errors never break the form. */
export function createDraftStore(storage: DraftStorage, now: () => number = Date.now) {
  async function clear(): Promise<void> {
    try { await storage.removeItem(KEY); } catch {}
  }
  return {
    clear,
    async save(uid: string, text: string): Promise<void> {
      if (!text.trim()) return clear();
      try { await storage.setItem(KEY, JSON.stringify({ uid, text, at: now() })); } catch {}
    },
    /** The saved text, or "" when there is none, it expired or it belongs to another account (then it is deleted). */
    async load(uid: string): Promise<string> {
      try {
        const raw = await storage.getItem(KEY);
        if (!raw) return "";
        const d = JSON.parse(raw);
        if (d?.uid === uid && typeof d.text === "string" && now() - d.at < DRAFT_TTL_MS) return d.text;
      } catch {}
      await clear();
      return "";
    },
  };
}
