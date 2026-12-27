import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { chatDraft } from "./chat-draft";
import { dreamDraft } from "./dream-draft";
import { getLocale } from "./i18n";
import { supabase } from "./supabase";
import { PROFILE_COLUMNS, type Profile } from "./types";

interface AuthState {
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  /** True while the signed-in user's profile is being fetched. */
  profileLoading: boolean;
  refreshProfile: () => Promise<void>;
}

const Ctx = createContext<AuthState>({ session: null, profile: null, loading: true, profileLoading: false, refreshProfile: async () => {} });

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);

  const loadProfile = useCallback(async (uid: string | undefined) => {
    if (!uid) return setProfile(null);
    setProfileLoading(true);
    try {
      const { data } = await supabase.from("profiles").select(PROFILE_COLUMNS).eq("id", uid).single();
      const p = data as unknown as Profile | null;
      // Keep profiles.locale in step with the app language (server-side notifications use it).
      // One write only when they differ, e.g. a new account on an English device.
      const lang = getLocale();
      if (p && p.locale !== lang) {
        const { error } = await supabase.from("profiles").update({ locale: lang }).eq("id", uid);
        if (!error) p.locale = lang;
      }
      setProfile(p);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      try { await loadProfile(data.session?.user.id); } catch { /* offline: the app opens, the profile loads later */ }
      setLoading(false);
    });
    let uid: string | undefined;
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "SIGNED_OUT") { dreamDraft.clear(); chatDraft.clear(); } // private text must not stay on a shared device
      // Hourly TOKEN_REFRESHED (and INITIAL_SESSION) must not reload the profile:
      // a new profile object re-runs every screen effect (chat resubscribes, forms reset).
      if (s?.user.id !== uid || event === "USER_UPDATED") {
        uid = s?.user.id;
        if (event !== "INITIAL_SESSION") loadProfile(uid);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const refreshProfile = useCallback(() => loadProfile(session?.user.id), [loadProfile, session?.user.id]);

  return <Ctx.Provider value={{ session, profile, loading, profileLoading, refreshProfile }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
