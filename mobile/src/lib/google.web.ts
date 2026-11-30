import { supabase } from "./supabase";

/** Web: full-page redirect to Google; supabase-js reads the session from the URL on return. */
export async function signInWithGoogle(): Promise<boolean> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin },
  });
  if (error) throw error;
  return true;
}
