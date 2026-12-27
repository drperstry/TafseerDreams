import AsyncStorage from "@react-native-async-storage/async-storage";
import { createChatDraftStore } from "./chat-draft-store";

/** Unsent chat messages. Removed when the message is sent and on sign-out (lib/auth.tsx). */
export const chatDraft = createChatDraftStore(AsyncStorage);
