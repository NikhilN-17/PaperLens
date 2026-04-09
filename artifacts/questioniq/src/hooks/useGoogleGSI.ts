import { useEffect, useRef, useState } from "react";

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          renderButton: (
            element: HTMLElement,
            config: {
              theme?: string;
              size?: string;
              shape?: string;
              width?: number;
              text?: string;
              logo_alignment?: string;
              type?: string;
            }
          ) => void;
          prompt: () => void;
          disableAutoSelect: () => void;
          cancel: () => void;
        };
      };
    };
    Capacitor?: unknown;
  }
}

// ── Capacitor WebView detection ───────────────────────────────────────────────
// Google Sign-In via the GSI JS library requires an authorized JavaScript
// origin. Inside a Capacitor WebView the origin is `capacitor://localhost`
// which cannot be registered in Google Cloud Console, so we detect this early
// and skip the GSI flow entirely.
export function isCapacitorWebView(): boolean {
  return (
    typeof window !== "undefined" &&
    (!!window.Capacitor || window.location.protocol === "capacitor:")
  );
}

// ── Persistent origin-error state ────────────────────────────────────────────
// Store in sessionStorage so the error survives Vite HMR module reloads.
const SESSION_KEY = "gsi_origin_error";

function markOriginError() {
  try { sessionStorage.setItem(SESSION_KEY, "1"); } catch { /* ignore */ }
}

function isOriginErrorPersisted(): boolean {
  try { return sessionStorage.getItem(SESSION_KEY) === "1"; } catch { return false; }
}

// ── Module-level origin-error detection ──────────────────────────────────────
// Google's GSI library calls console.error very early — before any React
// useEffect can install an interceptor. We patch at module load time instead.
type OriginErrorListener = () => void;
const originErrorListeners = new Set<OriginErrorListener>();
let gsiOriginErrorDetected = isOriginErrorPersisted();

(function patchConsoleError() {
  const original = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    const msg = String(args[0] ?? "") + " " + args.slice(1).join(" ");
    if (
      !gsiOriginErrorDetected &&
      (msg.includes("GSI_LOGGER") || msg.includes("not allowed for the given client ID") ||
       msg.includes("origin_mismatch") || msg.includes("idpiframe_initialization_failed"))
    ) {
      gsiOriginErrorDetected = true;
      markOriginError();
      originErrorListeners.forEach((fn) => fn());
    }
    original(...args);
  };
})();

type GSIState = "idle" | "loading" | "ready" | "error" | "origin-error" | "capacitor";

const GSI_SCRIPT_URL = "https://accounts.google.com/gsi/client";
const GSI_SCRIPT_ID  = "google-gsi-script";
const initializedClientIds = new Set<string>();

export function useGoogleGSI(clientId: string, onSuccess: (credential: string) => void) {
  const buttonRef   = useRef<HTMLDivElement>(null);
  const callbackRef = useRef(onSuccess);

  // Determine initial state
  const getInitialState = (): GSIState => {
    if (isCapacitorWebView()) return "capacitor";
    if (gsiOriginErrorDetected) return "origin-error";
    return "idle";
  };

  const [state, setState] = useState<GSIState>(getInitialState);

  callbackRef.current = onSuccess;

  // Register to be notified if the origin error fires after initial render
  useEffect(() => {
    if (isCapacitorWebView()) {
      setState("capacitor");
      return;
    }
    if (gsiOriginErrorDetected) {
      setState("origin-error");
      return;
    }
    const listener: OriginErrorListener = () => setState("origin-error");
    originErrorListeners.add(listener);
    return () => { originErrorListeners.delete(listener); };
  }, []);

  useEffect(() => {
    if (!clientId) return;
    if (state === "origin-error" || state === "capacitor") return;
    setState("loading");

    function initGSI() {
      if (!window.google?.accounts?.id) return;
      try {
        if (!initializedClientIds.has(clientId)) {
          window.google.accounts.id.initialize({
            client_id: clientId,
            callback: (response) => {
              if (response?.credential) callbackRef.current(response.credential);
            },
            auto_select: false,
            cancel_on_tap_outside: true,
            use_fedcm_for_prompt: false,
          });
          initializedClientIds.add(clientId);
        }
        setState((prev) => (prev === "origin-error" || prev === "capacitor") ? prev : "ready");
      } catch {
        setState("error");
      }
    }

    if (window.google?.accounts?.id) {
      initGSI();
      return;
    }

    const existing = document.getElementById(GSI_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener("load", initGSI, { once: true });
      existing.addEventListener("error", () => setState("error"), { once: true });
      return () => existing.removeEventListener("load", initGSI);
    }

    const script = document.createElement("script");
    script.src   = GSI_SCRIPT_URL;
    script.id    = GSI_SCRIPT_ID;
    script.async = true;
    script.defer = true;
    script.addEventListener("load", initGSI, { once: true });
    script.addEventListener("error", () => setState("error"), { once: true });
    document.head.appendChild(script);

    return () => {
      window.google?.accounts?.id?.disableAutoSelect?.();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId]);

  useEffect(() => {
    if (state !== "ready") return;
    const el = buttonRef.current;
    if (!el || !window.google?.accounts?.id) return;

    const raf = requestAnimationFrame(() => {
      try {
        window.google?.accounts?.id?.renderButton(el, {
          theme: "filled_black",
          size: "large",
          shape: "rectangular",
          text: "continue_with",
          logo_alignment: "left",
          width: el.offsetWidth || 360,
        });
      } catch {
        setState("error");
      }
    });

    return () => cancelAnimationFrame(raf);
  }, [state]);

  return {
    buttonRef,
    isLoading:      state === "loading",
    isReady:        state === "ready",
    isError:        state === "error",
    isOriginError:  state === "origin-error",
    isCapacitor:    state === "capacitor",
  };
}
