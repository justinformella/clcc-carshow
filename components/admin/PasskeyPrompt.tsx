"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase";
import {
  isPasskeyAbort,
  passkeyErrorMessage,
  passkeyPromptSnoozed,
  platformAuthenticatorAvailable,
  snoozePasskeyPrompt,
} from "@/lib/passkeys";

/**
 * One-time nudge shown at the top of the admin area to admins who signed in
 * with a password or Google and don't have a passkey yet. Only appears on
 * devices with a built-in authenticator, and stays out of the way once
 * dismissed ("Not now" snoozes for 14 days, "Don't ask again" is permanent).
 */
export default function PasskeyPrompt() {
  const [state, setState] = useState<"hidden" | "offer" | "working" | "done">("hidden");
  const [error, setError] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data: sessionData } = await supabase.auth.getSession();
      const id = sessionData.session?.user.id;
      if (!id || passkeyPromptSnoozed(id)) return;
      if (!(await platformAuthenticatorAvailable())) return;
      const { data, error: listError } = await supabase.auth.passkey.list();
      // listError covers "passkeys not enabled on the project": stay quiet.
      if (cancelled || listError || !data || data.length > 0) return;
      setUserId(id);
      setState("offer");
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state === "hidden") return null;

  const create = async () => {
    setError(null);
    setState("working");
    const supabase = createClient();
    const { error: regError } = await supabase.auth.registerPasskey();
    if (regError) {
      setState("offer");
      if (!isPasskeyAbort(regError)) setError(passkeyErrorMessage(regError, "register"));
      return;
    }
    setState("done");
  };

  const dismiss = (forever: boolean) => {
    if (userId) snoozePasskeyPrompt(userId, forever);
    setState("hidden");
  };

  if (state === "done") {
    return (
      <div role="status" style={{ ...cardStyle, borderLeftColor: "#2e7d32" }}>
        <KeyIcon color="#2e7d32" />
        <div style={{ flex: 1, minWidth: 200 }}>
          <p style={titleStyle}>Passkey created</p>
          <p style={bodyStyle}>
            Next time, choose <strong>Sign in with a passkey</strong> on the login page. Manage
            passkeys anytime in <Link href="/admin/settings?tab=passkeys" style={{ color: "var(--charcoal)" }}>Settings</Link>.
          </p>
        </div>
        <button type="button" onClick={() => setState("hidden")} style={linkButtonStyle}>
          Close
        </button>
      </div>
    );
  }

  const working = state === "working";

  return (
    <div role="region" aria-label="Set up a passkey" style={cardStyle}>
      <KeyIcon color="var(--gold)" />
      <div style={{ flex: 1, minWidth: 220 }}>
        <p style={titleStyle}>Skip the password next time</p>
        <p style={bodyStyle}>
          Create a passkey to sign in with Face ID, Touch ID, or your device PIN. It only works
          on this site, so it can&apos;t be phished.
        </p>
        {error && <p style={{ ...bodyStyle, color: "#c00", marginTop: "0.4rem" }}>{error}</p>}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", flexWrap: "wrap" }}>
        <button
          type="button"
          onClick={create}
          disabled={working}
          style={{
            background: "var(--charcoal)",
            color: "var(--gold)",
            border: "none",
            padding: "0.55rem 1.1rem",
            fontSize: "0.75rem",
            fontWeight: 600,
            textTransform: "uppercase",
            letterSpacing: "0.08em",
            cursor: working ? "wait" : "pointer",
            opacity: working ? 0.7 : 1,
          }}
        >
          {working ? "Waiting for device…" : "Create passkey"}
        </button>
        <button type="button" onClick={() => dismiss(false)} disabled={working} style={linkButtonStyle}>
          Not now
        </button>
        <button type="button" onClick={() => dismiss(true)} disabled={working} style={linkButtonStyle}>
          Don&apos;t ask again
        </button>
      </div>
    </div>
  );
}

function KeyIcon({ color }: { color: string }) {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M10.7 12.3L20 3m-3 3l3 3m-6 0l2 2" />
    </svg>
  );
}

const cardStyle: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "1rem",
  flexWrap: "wrap",
  background: "var(--white)",
  border: "1px solid rgba(0,0,0,0.08)",
  borderLeft: "4px solid var(--gold)",
  boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
  padding: "1rem 1.25rem",
  marginBottom: "1.5rem",
};

const titleStyle: React.CSSProperties = {
  fontFamily: "'Playfair Display', serif",
  fontSize: "1.05rem",
  color: "var(--charcoal)",
  margin: 0,
};

const bodyStyle: React.CSSProperties = {
  fontSize: "0.85rem",
  color: "var(--text-light)",
  margin: "0.2rem 0 0",
  lineHeight: 1.5,
};

const linkButtonStyle: React.CSSProperties = {
  background: "transparent",
  border: "none",
  color: "var(--text-light)",
  fontSize: "0.8rem",
  cursor: "pointer",
  padding: "0.25rem",
  textDecoration: "underline",
};
