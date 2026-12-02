import { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { supabase } from "../../lib/supabase";
import { AUTH_REQUEST_TIMEOUT_MS, signOut, withTimeout } from "./authService";

export type AuthState =
  | { status: "loading" }
  | { status: "authenticated"; session: Session }
  | { status: "unauthenticated" }
  | { status: "error"; message: string };

export type LogoutState = "idle" | "pending" | "succeeded" | "failed";

type AuthContextType = {
  authState: AuthState;
  logout: () => Promise<{ ok: boolean }>;
  logoutState: LogoutState;
  retrySessionRestore: () => void;
};

const AuthContext = createContext<AuthContextType>({
  authState: { status: "loading" },
  logout: async () => ({ ok: false }),
  logoutState: "idle",
  retrySessionRestore: () => undefined,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>({ status: "loading" });
  const [logoutState, setLogoutState] = useState<LogoutState>("idle");
  const [retryCount, setRetryCount] = useState(0);
  const logoutPromise = useRef<Promise<{ ok: boolean }> | null>(null);

  const retrySessionRestore = useCallback(() => {
    setRetryCount((current) => current + 1);
  }, []);

  const logout = useCallback(async () => {
    if (logoutPromise.current) return logoutPromise.current;

    setAuthState({ status: "unauthenticated" });
    setLogoutState("pending");

    const operation = (async () => {
      try {
        const result = await signOut();
        setLogoutState(result.ok ? "succeeded" : "failed");
        return result;
      } catch {
        setLogoutState("failed");
        return { ok: false };
      } finally {
        logoutPromise.current = null;
      }
    })();

    logoutPromise.current = operation;
    return operation;
  }, []);

  useEffect(() => {
    let mounted = true;

    setAuthState({ status: "loading" });

    if (!supabase) {
      setAuthState({
        status: "error",
        message: "Authentication is unavailable.",
      });
      return () => {
        mounted = false;
      };
    }

    let authEventReceived = false;

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, newSession) => {
        if (!mounted) return;
        authEventReceived = true;
        if (newSession) setLogoutState("idle");
        setAuthState(
          newSession
            ? { status: "authenticated", session: newSession }
            : { status: "unauthenticated" },
        );
      },
    );

    void withTimeout(
      supabase.auth.getSession(),
      AUTH_REQUEST_TIMEOUT_MS,
      "Session restoration timed out.",
    )
      .then(({ data, error }) => {
        if (!mounted || authEventReceived) return;
        if (error) {
          setAuthState({
            status: "error",
            message: "Unable to restore your session. Try again.",
          });
          return;
        }

        if (data.session) setLogoutState("idle");
        setAuthState(
          data.session
            ? { status: "authenticated", session: data.session }
            : { status: "unauthenticated" },
        );
      })
      .catch(() => {
        if (mounted && !authEventReceived) {
          setAuthState({
            status: "error",
            message: "Unable to restore your session. Try again.",
          });
        }
      });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [retryCount]);

  return (
    <AuthContext.Provider
      value={{ authState, logout, logoutState, retrySessionRestore }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
