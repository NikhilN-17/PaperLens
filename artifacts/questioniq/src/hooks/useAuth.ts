import { useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { useGetMe, useLogin, useRegister, getGetMeQueryKey } from "@workspace/api-client-react";
import type { LoginBody, RegisterBody } from "@workspace/api-client-react";
import { setToken, removeToken, getToken, getApiBaseUrl, getOrCreateGuestKeyAsync, REDIRECT_AFTER_LOGIN_KEY } from "../lib/auth";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";

const RETURNING_USER_KEY = "pl_returning_user";
export const isReturningUser = () => !!localStorage.getItem(RETURNING_USER_KEY);
export const markReturningUser = () => localStorage.setItem(RETURNING_USER_KEY, "1");

function popRedirectAfterLogin(): string {
  try {
    const path = sessionStorage.getItem(REDIRECT_AFTER_LOGIN_KEY);
    if (path) {
      sessionStorage.removeItem(REDIRECT_AFTER_LOGIN_KEY);
      return path;
    }
  } catch { /* ignore */ }
  return "/dashboard";
}

async function initGuestSession(baseUrl: string): Promise<{ token: string; user: any } | null> {
  const guestKey = await getOrCreateGuestKeyAsync();
  try {
    const r = await fetch(`${baseUrl}/api/auth/guest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ guestKey }),
    });
    if (!r.ok) return null;
    const data = await r.json();
    return data?.token ? data : null;
  } catch {
    return null;
  }
}

export function useAuth() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [token, setTokenState] = useState<string | null>(getToken());
  // If there is already a stored token, we're ready immediately.
  // If not, mark done right away — don't auto-create a guest session.
  // Guest sessions are only created when the user explicitly clicks
  // "Continue as Guest" on the login page.
  const [guestInitDone, setGuestInitDone] = useState(true);

  const { data: user, isLoading, isError, error } = useGetMe({
    query: {
      enabled: !!token,
      queryKey: getGetMeQueryKey(),
      // Retry a couple times so transient server restarts don't destroy the session
      retry: 2,
      retryDelay: 800,
    },
  });

  const loginMutation = useLogin();
  const registerMutation = useRegister();

  const logout = useCallback(() => {
    removeToken();
    setTokenState(null);
    queryClient.removeQueries();
    setLocation("/login");
    toast({ title: "Logged out", description: "You have been securely logged out." });
  }, [queryClient, setLocation, toast]);

  // On any auth failure, remove the stale token and send the user to
  // the login page. No silent guest-session re-creation — the user must
  // explicitly choose "Continue as Guest" or sign in.
  useEffect(() => {
    if (!isError) return;
    removeToken();
    setTokenState(null);
    queryClient.removeQueries();
    setLocation("/login");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isError, error]);

  // Email / password login
  const login = useCallback(
    async (data: LoginBody) => {
      try {
        const response = await loginMutation.mutateAsync({ data });
        setToken(response.token);
        setTokenState(response.token);
        queryClient.setQueryData(getGetMeQueryKey(), response.user);
        markReturningUser();
        setLocation(popRedirectAfterLogin());
        toast({ title: "Welcome back", description: "Successfully signed in." });
      } catch (error: any) {
        toast({
          title: "Login failed",
          description: error?.data?.error || error.message || "Invalid credentials",
          variant: "destructive",
        });
      }
    },
    [loginMutation, queryClient, setLocation, toast]
  );

  // Register
  const register = useCallback(
    async (data: RegisterBody) => {
      try {
        const response = await registerMutation.mutateAsync({ data });
        setToken(response.token);
        setTokenState(response.token);
        queryClient.setQueryData(getGetMeQueryKey(), response.user);
        markReturningUser();
        setLocation(popRedirectAfterLogin());
        toast({ title: "Account created", description: "Welcome to PaperLens." });
      } catch (error: any) {
        toast({
          title: "Registration failed",
          description: error?.data?.error || error.message || "Could not create account",
          variant: "destructive",
        });
      }
    },
    [registerMutation, queryClient, setLocation, toast]
  );

  // Google OAuth login
  const googleLogin = useCallback(
    async (credential: string) => {
      try {
        const baseUrl = getApiBaseUrl();
        const resp = await fetch(`${baseUrl}/api/auth/google`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ credential }),
        });

        if (!resp.ok) {
          const err = await resp.json().catch(() => ({ error: "Google sign-in failed" }));
          throw new Error(err.error ?? "Google sign-in failed");
        }

        const response = await resp.json();
        setToken(response.token);
        setTokenState(response.token);
        queryClient.setQueryData(getGetMeQueryKey(), response.user);
        markReturningUser();
        setLocation(popRedirectAfterLogin());
        toast({ title: "Welcome!", description: `Signed in as ${response.user.name}` });
      } catch (error: any) {
        toast({
          title: "Google sign-in failed",
          description: error?.message || "Could not authenticate with Google",
          variant: "destructive",
        });
      }
    },
    [queryClient, setLocation, toast]
  );

  const isGuest = !!user && (user.email?.endsWith("@paperlens.guest") ?? false);

  // Called when the user clicks "Continue as Guest" on the login page.
  // Creates a guest session on demand (no longer auto-created on app load).
  const continueAsGuest = useCallback(async () => {
    const baseUrl = getApiBaseUrl();
    const data = await initGuestSession(baseUrl);
    if (data) {
      setToken(data.token);
      setTokenState(data.token);
      queryClient.setQueryData(getGetMeQueryKey(), data.user);
    }
    setLocation("/dashboard");
  }, [queryClient, setLocation]);

  return {
    user,
    isAuthenticated: !!user,
    isGuest,
    isLoading: !guestInitDone || (isLoading && !!token),
    login,
    register,
    googleLogin,
    logout,
    continueAsGuest,
    isLoggingIn: loginMutation.isPending,
    isRegistering: registerMutation.isPending,
  };
}
