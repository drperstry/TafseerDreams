// Unsent chat messages, one per conversation, kept only on this device (never uploaded).
// Pure logic with the storage passed in, so it is unit-tested without React Native.
import { DRAFT_TTL_MS, type DraftStorage } from "./dream-draft-store";

const KEY = "tafseer.chatDrafts";
/** Oldest drafts are dropped beyond this, so the stored value stays small. */
export const MAX_CHAT_DRAFTS = 20;

type Draft = { id: string; text: string; at: number };

/**
 * All drafts live in one stored value tied to the account that wrote them, so sign-out removes
 * them in one step. Storage errors never break the chat.
 */
export function createChatDraftStore(storage: DraftStorage, now: () => number = Date.now) {
  // One operation at a time: a save is read-then-write, and must not undo a later clear.
  let queue: Promise<unknown> = Promise.resolve();
  function run<T>(op: () => Promise<T>, fallback: T): Promise<T> {
    const result = queue.then(op).catch(() => fallback);
    queue = result;
    return result;
  }

  /** This account's drafts that have not expired. Unreadable data counts as none. */
  async function read(uid: string): Promise<Draft[]> {
    const raw = await storage.getItem(KEY);
    if (!raw) return [];
    try {
      const d = JSON.parse(raw);
      if (d?.uid !== uid || !Array.isArray(d.drafts)) return [];
      return d.drafts.filter((x: any) => typeof x?.id === "string" && typeof x.text === "string" && now() - x.at < DRAFT_TTL_MS);
    } catch {
      return [];
    }
  }
  const write = (uid: string, drafts: Draft[]) =>
    drafts.length ? storage.setItem(KEY, JSON.stringify({ uid, drafts })) : storage.removeItem(KEY);

  return {
    /** Forget every draft (sign-out). */
    clear: () => run(() => storage.removeItem(KEY), undefined),
    /** Save the text of one conversation; empty text removes its draft. */
    save: (uid: string, id: string, text: string) => run(async () => {
      const others = (await read(uid)).filter((x) => x.id !== id);
      const next = text.trim() ? [{ id, text, at: now() }, ...others] : others;
      await write(uid, next.slice(0, MAX_CHAT_DRAFTS));
    }, undefined),
    /** The saved text, or "". Also deletes expired drafts and those of another account. */
    load: (uid: string, id: string) => run(async () => {
      const drafts = await read(uid);
      const text = drafts.find((x) => x.id === id)?.text ?? "";
      await write(uid, drafts).catch(() => {});
      return text;
    }, ""),
  };
}
