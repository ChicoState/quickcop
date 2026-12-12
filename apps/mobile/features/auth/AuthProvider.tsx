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
import { Alert } from "react-native";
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
  enablePush: (
    prompt: boolean,
  ) => Promise<"registered" | "permission_denied" | "error">;
};

const AuthContext = createContext<AuthContextType>({
  authState: { status: "loading" },
  logout: async () => ({ ok: false }),
  logoutState: "idle",
  retrySessionRestore: () => undefined,
  enablePush: async () => "error",
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authState, setAuthState] = useState<AuthState>({ status: "loading" });
  const [logoutState, setLogoutState] = useState<LogoutState>("idle");
  const [retryCount, setRetryCount] = useState(0);
  const logoutPromise = useRef<Promise<{ ok: boolean }> | null>(null);
  const authStateRef = useRef(authState);
  authStateRef.current = authState;

  const enablePush = useCallback(async (prompt: boolean) => {
    const current = authStateRef.current;
    if (
      process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED !== "true" ||
      current.status !== "authenticated" ||
      logoutPromise.current
    )
      return "error";
    try {
      const { registerPushDevice } =
        // Keep notification dependencies lazy so the app can handle native-module failures.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require("../notifications/pushRegistration") as typeof import("../notifications/pushRegistration");
      if (authStateRef.current !== current || logoutPromise.current)
        return "error";
      return await registerPushDevice(current.session.access_token, prompt);
    } catch {
      return "error";
    }
  }, []);

  const retrySessionRestore = useCallback(() => {
    setRetryCount((current) => current + 1);
  }, []);

  const logout = useCallback(async () => {
    if (logoutPromise.current) return logoutPromise.current;

    setLogoutState("pending");

    const operation = (async () => {
      try {
        const current = authStateRef.current;
        if (
          process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED === "true" &&
          current.status === "authenticated"
        ) {
          let revoked = false;
          try {
            const { unregisterPushDevice } =
              // eslint-disable-next-line @typescript-eslint/no-require-imports
              require("../notifications/pushRegistration") as typeof import("../notifications/pushRegistration");
            revoked = await unregisterPushDevice(current.session.access_token);
          } catch {
            revoked = false;
          }
          if (!revoked) {
            setLogoutState("idle");
            Alert.alert(
              "Unable to sign out",
              "Connect to the internet and try again so push notifications can be turned off on this device.",
            );
            return { ok: false };
          }
        }
        setAuthState({ status: "unauthenticated" });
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
        if (newSession && !logoutPromise.current) setLogoutState("idle");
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

  useEffect(() => {
    if (
      authState.status !== "authenticated" ||
      process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED !== "true"
    )
      return;
    void enablePush(false);
    try {
      const { subscribeToPushTokenChanges } =
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require("../notifications/pushRegistration") as typeof import("../notifications/pushRegistration");
      return subscribeToPushTokenChanges(authState.session.access_token);
    } catch {
      return;
    }
  }, [
    authState.status,
    authState.status === "authenticated"
      ? authState.session.access_token
      : null,
    enablePush,
  ]);

  return (
    <AuthContext.Provider
      value={{
        authState,
        logout,
        logoutState,
        retrySessionRestore,
        enablePush,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
