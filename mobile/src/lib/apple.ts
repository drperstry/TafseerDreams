import * as AppleAuthentication from "expo-apple-authentication";
import * as Crypto from "expo-crypto";
import { Platform } from "react-native";
import { callFn, supabase } from "./supabase";

/**
 * Sign in with Apple (App Store Guideline 4.8: required because Google sign-in is offered).
 * Native iOS sheet -> Apple identity token -> Supabase `signInWithIdToken`.
 * Apple gets the SHA-256 of a random nonce; Supabase gets the raw nonce and checks it.
 * Setup: docs/KEYS_SETUP.md (Apple provider in Supabase Auth). Web: lib/apple.web.ts.
 */
export async function appleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== "ios") return false;
  try { return await AppleAuthentication.isAvailableAsync(); } catch { return false; }
}

/** Returns false if the user cancelled. */
export async function signInWithApple(): Promise<boolean> {
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (e: any) {
    if (e?.code === "ERR_REQUEST_CANCELED") return false;
    throw e;
  }
  if (!credential.identityToken) throw new Error("Apple sign-in failed");
  const { data, error } = await supabase.auth.signInWithIdToken({ provider: "apple", token: credential.identityToken, nonce: rawNonce });
  if (error) throw error;

  // Keep an Apple refresh token on the server so account deletion can revoke it (App Store rule).
  if (credential.authorizationCode) {
    callFn("account", { action: "apple_link", code: credential.authorizationCode }).catch(() => {});
  }

  // Apple shares the name only on the very first sign-in: keep it as the display name.
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(" ").trim().slice(0, 60);
  if (name && data.user) {
    try {
      await supabase.from("profiles").update({ display_name: name }).eq("id", data.user.id);
      await supabase.auth.updateUser({ data: { display_name: name, full_name: name } }); // USER_UPDATED reloads the profile
    } catch {
      // Non-fatal: the name can be edited later in Profile.
    }
  }
  return true;
}
