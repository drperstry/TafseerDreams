import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { supabase } from "./supabase";

/**
 * Google sign-in via Supabase OAuth in the system browser (no native SDK).
 * Setup: enable the Google provider in Supabase Auth and add
 * `tafseer://auth-callback` to the allowed redirect URLs.
 * Returns false if the user cancelled.
 */
export async function signInWithGoogle(): Promise<boolean> {
  const redirectTo = Linking.createURL("auth-callback");
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (res.type !== "success") return false;
  const params = new URLSearchParams(res.url.split("#")[1] ?? res.url.split("?")[1] ?? "");
  const err = params.get("error_description");
  if (err) throw new Error(err);
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");
  if (!access_token || !refresh_token) throw new Error("Google sign-in failed");
  const { error: sessionError } = await supabase.auth.setSession({ access_token, refresh_token });
  if (sessionError) throw sessionError;
  return true;
}
