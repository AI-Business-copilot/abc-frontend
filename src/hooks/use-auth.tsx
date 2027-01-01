import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";

import { getApplicationProfile, signOut } from "@/services/auth.service";
import {
  hasStoredAuthSession,
  isSessionExpiredError,
  markSessionExpired,
} from "@/lib/api-client";
import { clearSessionCaches } from "@/lib/session-cache";
import { supabase } from "@/lib/supabase";
import type { AuthProfile } from "@/types/auth.types";

interface AuthContextValue {
  session: Session | null;
  profile: AuthProfile | null;
  loading: boolean;
  profileError: string | null;
  refreshProfile: () => Promise<AuthProfile>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AuthProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const profileRevision = useRef(0);

  const refreshProfile = useCallback(async () => {
    const revision = ++profileRevision.current;
    const nextProfile = await getApplicationProfile();
    if (revision === profileRevision.current) {
      setProfile(nextProfile);
      setProfileError(null);
      setLoading(false);
    }
    return nextProfile;
  }, []);

  useEffect(() => {
    let active = true;
    const hadStoredSession = hasStoredAuthSession();
    const loadProfile = async (nextSession: Session | null, silent = false) => {
      const revision = profileRevision.current;
      setSession(nextSession);
      if (!nextSession) {
        setProfile(null);
        setProfileError(null);
        if (active) setLoading(false);
        return;
      }

      if (!silent) {
        setLoading(true);
      }
      try {
        const nextProfile = await getApplicationProfile();
        if (active && revision === profileRevision.current) {
          setProfile(nextProfile);
          setProfileError(null);
        }
      } catch (error) {
        if (active && !silent && revision === profileRevision.current) {
          setProfileError(
            error instanceof Error ? error.message : "Không tải được hồ sơ.",
          );
        }
      } finally {
        if (active && !silent) setLoading(false);
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      // Khi refresh token định kỳ, cập nhật âm thầm không unmount các component đang mở
      const isSilent = event === "TOKEN_REFRESHED" || Boolean(nextSession && session?.user?.id === nextSession?.user?.id);
      if (event === "SIGNED_OUT" || nextSession?.user?.id !== session?.user?.id) clearSessionCaches();
      void loadProfile(nextSession, isSilent);
    });
    void supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) throw error;
        if (!data.session && hadStoredSession) markSessionExpired();
        return loadProfile(data.session);
      })
      .catch((error: unknown) => {
        if (isSessionExpiredError(error)) markSessionExpired();
        if (active) {
          setProfileError(
            error instanceof Error ? error.message : "Không khởi tạo được phiên.",
          );
          setLoading(false);
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [session?.user?.id]);

  const logout = useCallback(async () => {
    ++profileRevision.current;
    clearSessionCaches();
    await signOut();
    setSession(null);
    setProfile(null);
  }, []);

  const value = useMemo(
    () => ({ session, profile, loading, profileError, refreshProfile, logout }),
    [session, profile, loading, profileError, refreshProfile, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider.");
  return context;
}
