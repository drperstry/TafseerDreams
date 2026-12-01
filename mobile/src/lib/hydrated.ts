import { useSyncExternalStore } from "react";

const noop = () => () => {};

/**
 * False while the web build renders at export time (Node) and during the first client
 * render that hydrates that HTML; true right after (React re-renders on its own) and
 * always true on native. Anything that differs between the prerendered page and the
 * browser (dark mode, saved language) must wait for this, or hydration would mismatch.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
