/**
 * Tracks whether a guest user has already used their one free upload session.
 * Authenticated users are exempt — no limit applies.
 */

const KEY = "pl_guest_has_uploaded";

export function hasGuestUploaded(): boolean {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    return false;
  }
}

export function markGuestUploaded(): void {
  try {
    localStorage.setItem(KEY, "true");
  } catch {}
}

export function resetGuestUploadLimit(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
