export const TOKEN_KEY = "questioniq_token";
export const REDIRECT_AFTER_LOGIN_KEY = "paperlens_redirect_after_login";
const GUEST_KEY_STORAGE = "paperlens_guest_key";

// Compute a stable browser fingerprint using SubtleCrypto.
// Any two iframes on the same device/browser will produce the same hash,
// so both always map to the same guest account even if they can't share
// localStorage (e.g. Replit canvas viewer uses isolated iframe storage).
async function computeBrowserFingerprint(): Promise<string> {
  const parts = [
    navigator.userAgent,
    navigator.language,
    String(screen.width),
    String(screen.height),
    String(screen.colorDepth),
    Intl.DateTimeFormat().resolvedOptions().timeZone,
    navigator.hardwareConcurrency ?? 0,
    navigator.platform ?? "",
  ].join("|");

  const encoded = new TextEncoder().encode(parts);
  const hashBuffer = await crypto.subtle.digest("SHA-256", encoded);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hex = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  // Format as a UUID-like string so the backend length check passes (<= 64 chars)
  return [hex.slice(0, 8), hex.slice(8, 12), "4" + hex.slice(13, 16), hex.slice(16, 20), hex.slice(20, 32)].join("-");
}

// Returns the shared guest key.
// Strategy:
//   1. Check localStorage first (fast path, works when storage is shared).
//   2. Fall back to a deterministic browser fingerprint so two iframes on the
//      same machine always resolve to the same guest user even in isolated
//      storage contexts (e.g. Replit canvas viewer).
export async function getOrCreateGuestKeyAsync(): Promise<string> {
  if (typeof window === "undefined") return "";

  // Fast path: key already persisted in this storage context
  const stored = localStorage.getItem(GUEST_KEY_STORAGE);
  if (stored) return stored;

  // Compute a stable, device-level fingerprint key
  let key: string;
  try {
    key = await computeBrowserFingerprint();
  } catch {
    // SubtleCrypto unavailable (non-HTTPS?) – fall back to a random UUID
    key = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  // Persist so the same storage context doesn't recompute every time
  localStorage.setItem(GUEST_KEY_STORAGE, key);
  return key;
}

// Synchronous fallback kept for legacy callers; prefers the stored key.
export function getOrCreateGuestKey(): string {
  if (typeof window === "undefined") return "";
  const key = localStorage.getItem(GUEST_KEY_STORAGE);
  if (key) return key;
  // Cannot compute fingerprint synchronously; return empty so the caller
  // should switch to getOrCreateGuestKeyAsync() instead.
  return "";
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  if (typeof window === "undefined") return;
  localStorage.setItem(TOKEN_KEY, token);
}

export function removeToken(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(TOKEN_KEY);
}

export function getApiBaseUrl(): string {
  const base = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";
  return base;
}
