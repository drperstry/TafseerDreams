import AsyncStorage from "@react-native-async-storage/async-storage";
import { createDraftStore } from "./dream-draft-store";

/** Unsent dream text on the request screen. Cleared when the request is sent and on sign-out (lib/auth.tsx). */
export const dreamDraft = createDraftStore(AsyncStorage);
