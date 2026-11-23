/**
 * Browser-side helpers for admin passkeys (Supabase Auth passkeys / WebAuthn).
 * The ceremonies themselves live in supabase-js (signInWithPasskey,
 * registerPasskey, auth.passkey.*); this file only covers feature detection,
 * error classification and the "create a passkey" prompt snooze state.
 */

/** WebAuthn is available in this browser at all. */
export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential === "function";
}

/** Browser can offer passkeys in the email field's autofill (Conditional UI). */
export async function conditionalUiAvailable(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  try {
    const fn = window.PublicKeyCredential.isConditionalMediationAvailable;
    return typeof fn === "function" ? await fn.call(window.PublicKeyCredential) : false;
  } catch {
    return false;
  }
}

/** Device has a built-in authenticator (Touch ID, Face ID, Windows Hello, Android). */
export async function platformAuthenticatorAvailable(): Promise<boolean> {
  if (!passkeysSupported()) return false;
  try {
    return await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

type ErrorLike = { code?: unknown; name?: unknown; message?: unknown; cause?: unknown } | null | undefined;

function errorCode(err: ErrorLike): string {
  return typeof err?.code === "string" ? err.code : "";
}

function causeName(err: ErrorLike): string {
  const cause = err?.cause as ErrorLike;
  if (typeof cause?.name === "string") return cause.name;
  return typeof err?.name === "string" ? err.name : "";
}

/** User dismissed the browser prompt, or we aborted it ourselves. Not worth an error message. */
export function isPasskeyCancel(err: unknown): boolean {
  const e = err as ErrorLike;
  const code = errorCode(e);
  const name = causeName(e);
  return code === "ERROR_CEREMONY_ABORTED" || name === "NotAllowedError" || name === "AbortError";
}

export function isChallengeExpired(err: unknown): boolean {
  return errorCode(err as ErrorLike) === "webauthn_challenge_expired";
}

/** Human-readable message for a failed passkey sign-in or registration. */
export function passkeyErrorMessage(err: unknown, action: "sign-in" | "register"): string {
  const code = errorCode(err as ErrorLike);
  switch (code) {
    case "passkey_disabled":
      return "Passkeys aren't turned on for this site yet.";
    case "webauthn_credential_not_found":
      return "That passkey isn't registered here anymore. Sign in another way, then create a new one in Settings.";
    case "webauthn_credential_exists":
    case "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED":
      return "This device already has a passkey for your account.";
    case "too_many_passkeys":
      return "You've reached the passkey limit. Remove an old one in Settings first.";
    case "webauthn_challenge_expired":
      return "That took too long. Please try again.";
    case "ERROR_INVALID_DOMAIN":
    case "ERROR_INVALID_RP_ID":
      return "Passkeys aren't set up for this web address.";
  }
  return action === "sign-in"
    ? "Couldn't sign in with that passkey. Please try again or use your password."
    : "Couldn't create a passkey. Please try again.";
}

// --- "Create a passkey" prompt snooze --------------------------------------

const SNOOZE_KEY = "clcc-admin-passkey-prompt";
const SNOOZE_DAYS = 14;

type SnoozeState = { until: number } | { never: true };

function readSnooze(): SnoozeState | null {
  try {
    const raw = window.localStorage.getItem(SNOOZE_KEY);
    return raw ? (JSON.parse(raw) as SnoozeState) : null;
  } catch {
    return null;
  }
}

export function passkeyPromptSnoozed(): boolean {
  const s = readSnooze();
  if (!s) return false;
  if ("never" in s) return true;
  return typeof s.until === "number" && s.until > Date.now();
}

export function snoozePasskeyPrompt(forever = false): void {
  const value: SnoozeState = forever
    ? { never: true }
    : { until: Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000 };
  try {
    window.localStorage.setItem(SNOOZE_KEY, JSON.stringify(value));
  } catch {
    // Storage blocked: the prompt will just show again next time.
  }
}

export function clearPasskeyPromptSnooze(): void {
  try {
    window.localStorage.removeItem(SNOOZE_KEY);
  } catch {}
}
