"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase";
import {
  clearPasskeyPromptSnooze,
  isPasskeyAbort,
  passkeyErrorMessage,
  passkeysSupported,
} from "@/lib/passkeys";

type Passkey = {
  id: string;
  friendly_name?: string;
  created_at: string;
  last_used_at?: string;
};

function formatDate(iso?: string): string {
  if (!iso) return "Never";
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/** Settings panel: the signed-in admin's own passkeys (list, add, rename, remove). */
export default function PasskeyManager() {
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const supported = typeof window === "undefined" ? true : passkeysSupported();

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data, error: listError } = await supabase.auth.passkey.list();
    if (listError) {
      setLoadError(
        listError.code === "passkey_disabled"
          ? "Passkeys aren't turned on for this site yet (Supabase → Authentication → Passkeys)."
          : "Couldn't load your passkeys."
      );
      setPasskeys([]);
      return;
    }
    setLoadError(null);
    setPasskeys(data ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const add = async () => {
    setError(null);
    setNotice(null);
    setAdding(true);
    const supabase = createClient();
    const { error: regError } = await supabase.auth.registerPasskey();
    setAdding(false);
    if (regError) {
      if (!isPasskeyAbort(regError)) setError(passkeyErrorMessage(regError, "register"));
      return;
    }
    setNotice("Passkey created.");
    await load();
  };

  const saveName = async (id: string) => {
    const name = editName.trim().slice(0, 120);
    if (!name) return;
    setBusyId(id);
    setError(null);
    const supabase = createClient();
    const { error: updError } = await supabase.auth.passkey.update({ passkeyId: id, friendlyName: name });
    setBusyId(null);
    if (updError) {
      setError("Couldn't rename that passkey.");
      return;
    }
    setEditingId(null);
    await load();
  };

  const remove = async (pk: Passkey) => {
    // Inline two-step confirm instead of window.confirm.
    if (busyId !== `confirm:${pk.id}`) {
      setBusyId(`confirm:${pk.id}`);
      return;
    }
    setBusyId(pk.id);
    setError(null);
    setNotice(null);
    const supabase = createClient();
    const { error: delError } = await supabase.auth.passkey.delete({ passkeyId: pk.id });
    setBusyId(null);
    if (delError) {
      setError("Couldn't remove that passkey.");
      return;
    }
    // If they removed their last one, let the "create a passkey" nudge come back.
    if (passkeys && passkeys.length <= 1) {
      const { data: sessionData } = await supabase.auth.getSession();
      const uid = sessionData.session?.user.id;
      if (uid) clearPasskeyPromptSnooze(uid);
    }
    setNotice("Passkey removed. You'll also want to delete it from your device or password manager.");
    await load();
  };

  return (
    <div
      style={{
        background: "var(--white)",
        border: "1px solid rgba(0,0,0,0.08)",
        boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
        padding: "1.5rem 2rem",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: "1rem",
          flexWrap: "wrap",
          marginBottom: "1.25rem",
          paddingBottom: "0.5rem",
          borderBottom: "1px solid rgba(0,0,0,0.08)",
        }}
      >
        <h2
          style={{
            fontFamily: "'Playfair Display', serif",
            fontSize: "1.1rem",
            fontWeight: 400,
            margin: 0,
            color: "var(--charcoal)",
          }}
        >
          Your Passkeys
        </h2>
        {supported && !loadError && (
          <button
            type="button"
            onClick={add}
            disabled={adding}
            style={{
              background: "var(--charcoal)",
              color: "var(--gold)",
              border: "none",
              padding: "0.5rem 1rem",
              fontSize: "0.75rem",
              fontWeight: 600,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              cursor: adding ? "wait" : "pointer",
              opacity: adding ? 0.7 : 1,
            }}
          >
            {adding ? "Waiting for device…" : "Add a passkey"}
          </button>
        )}
      </div>

      <p style={{ fontSize: "0.85rem", color: "var(--text-light)", lineHeight: 1.6, marginTop: 0 }}>
        Passkeys let you sign in with Face ID, Touch ID, your device PIN, or a security key instead
        of a password. They&apos;re tied to this site, so they can&apos;t be phished. Add one on each
        device you use for admin work. Passkeys saved to iCloud Keychain or Google Password
        Manager sync to your other devices automatically.
      </p>

      {!supported && (
        <p style={{ fontSize: "0.85rem", color: "#c00" }}>This browser doesn&apos;t support passkeys.</p>
      )}
      {loadError && <p style={{ fontSize: "0.85rem", color: "#c00" }}>{loadError}</p>}
      {error && <p style={{ fontSize: "0.85rem", color: "#c00" }}>{error}</p>}
      {notice && <p style={{ fontSize: "0.85rem", color: "#2e7d32" }}>{notice}</p>}

      {passkeys === null ? (
        <p style={{ fontSize: "0.85rem", color: "var(--text-light)" }}>Loading…</p>
      ) : passkeys.length === 0 ? (
        !loadError && (
          <p style={{ fontSize: "0.85rem", color: "var(--text-light)", fontStyle: "italic" }}>
            You haven&apos;t created any passkeys yet.
          </p>
        )
      ) : (
        <ul style={{ listStyle: "none", padding: 0, margin: "1rem 0 0" }}>
          {passkeys.map((pk) => {
            const confirming = busyId === `confirm:${pk.id}`;
            const busy = busyId === pk.id;
            return (
              <li
                key={pk.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "1rem",
                  flexWrap: "wrap",
                  padding: "0.75rem 0",
                  borderTop: "1px solid rgba(0,0,0,0.06)",
                }}
              >
                <div style={{ flex: 1, minWidth: 200 }}>
                  {editingId === pk.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        saveName(pk.id);
                      }}
                      style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}
                    >
                      <input
                        autoFocus
                        value={editName}
                        maxLength={120}
                        onChange={(e) => setEditName(e.target.value)}
                        aria-label="Passkey name"
                        style={{ padding: "0.35rem 0.5rem", border: "1px solid #ddd", fontSize: "0.85rem", flex: 1 }}
                      />
                      <button type="submit" disabled={busy} style={smallButton}>Save</button>
                      <button type="button" onClick={() => setEditingId(null)} style={smallButton}>Cancel</button>
                    </form>
                  ) : (
                    <p style={{ margin: 0, fontWeight: 600, fontSize: "0.9rem", color: "var(--charcoal)" }}>
                      {pk.friendly_name || "Passkey"}
                    </p>
                  )}
                  <p style={{ margin: "0.15rem 0 0", fontSize: "0.78rem", color: "var(--text-light)" }}>
                    Added {formatDate(pk.created_at)} · Last used {formatDate(pk.last_used_at)}
                  </p>
                </div>
                {editingId !== pk.id && (
                  <div style={{ display: "flex", gap: "0.5rem" }}>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(pk.id);
                        setEditName(pk.friendly_name || "");
                        if (confirming) setBusyId(null);
                      }}
                      style={smallButton}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(pk)}
                      disabled={busy}
                      style={{
                        ...smallButton,
                        color: confirming ? "#fff" : "#c00",
                        background: confirming ? "#c00" : "transparent",
                        borderColor: "#c00",
                      }}
                    >
                      {busy ? "Removing…" : confirming ? "Confirm remove" : "Remove"}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const smallButton: React.CSSProperties = {
  background: "transparent",
  border: "1px solid #ddd",
  padding: "0.3rem 0.8rem",
  fontSize: "0.75rem",
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  cursor: "pointer",
  color: "var(--charcoal)",
  whiteSpace: "nowrap",
};
