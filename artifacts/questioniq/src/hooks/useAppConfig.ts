/**
 * Fetches public app configuration from the backend at runtime.
 * Only GOOGLE_CLIENT_ID needs to be set as a secret on the backend —
 * VITE_GOOGLE_CLIENT_ID is NOT required.
 */
import { useEffect, useState } from "react";
import { getApiBaseUrl } from "@/lib/auth";

export interface AppConfig {
  googleClientId: string | null;
  googleConfigured: boolean;
  appOrigin: string;
}

type ConfigState =
  | { status: "loading" }
  | { status: "ready"; config: AppConfig }
  | { status: "error" };

let cached: AppConfig | null = null;
const listeners = new Set<(c: AppConfig) => void>();

async function fetchConfig(baseUrl: string): Promise<AppConfig> {
  if (cached) return cached;
  const res = await fetch(`${baseUrl}/api/config`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Config fetch failed: ${res.status}`);
  const data = await res.json();
  cached = {
    googleClientId: data.googleClientId ?? null,
    googleConfigured: !!data.googleClientId,
    appOrigin: data.appOrigin ?? "",
  };
  listeners.forEach((fn) => fn(cached!));
  return cached;
}

export function useAppConfig(): ConfigState {
  const [state, setState] = useState<ConfigState>(
    cached ? { status: "ready", config: cached } : { status: "loading" }
  );

  useEffect(() => {
    if (cached) {
      setState({ status: "ready", config: cached });
      return;
    }

    const baseUrl = getApiBaseUrl();
    fetchConfig(baseUrl)
      .then((config) => setState({ status: "ready", config }))
      .catch(() => {
        // Fallback to env var for dev convenience
        const fallback = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";
        setState({
          status: "ready",
          config: {
            googleClientId: fallback || null,
            googleConfigured: !!fallback,
            appOrigin: window.location.origin,
          },
        });
      });
  }, []);

  return state;
}
