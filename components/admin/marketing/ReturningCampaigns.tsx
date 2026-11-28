"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAdminEvent } from "@/components/admin/AdminEventContext";
import {
  DEFAULT_REGISTRANT_BODY,
  DEFAULT_REGISTRANT_SUBJECT,
  DEFAULT_SPONSOR_BODY,
  DEFAULT_SPONSOR_SUBJECT,
  REGISTRANT_PLACEHOLDERS,
  SPONSOR_PLACEHOLDERS,
  formatDollars,
  returningRegistrantEmail,
  sponsorRenewalEmail,
} from "@/lib/returning-email-templates";

type Audience = "registrant" | "sponsor";
type Status = "eligible" | "already_registered" | "renewed" | "unsubscribed" | "no_email" | "sent" | "failed";

type RegistrantRow = {
  email: string;
  firstName: string;
  lastName: string;
  car: string;
  carsLastYear: number;
  status: Status;
  sentAt: string | null;
};

type SponsorRow = {
  sponsorId: string;
  email: string;
  firstName: string;
  company: string;
  lastLevel: string;
  priceCents: number;
  status: Status;
  sentAt: string | null;
};

type Wave = { wave: string; sent: number; failed: number; lastSentAt: string };

type ApiEvent = {
  id: string;
  year: number;
  event_date: string;
  registration_opens_at: string | null;
  registration_price_cents: number;
};

type LoadResult = {
  event: ApiEvent;
  previousYear: number | null;
  waves: Wave[];
  rows: (RegistrantRow | SponsorRow)[];
};

const STATUS_LABEL: Record<Status, { label: string; color: string; bg: string }> = {
  eligible: { label: "Ready", color: "#1b5e20", bg: "#e8f5e9" },
  sent: { label: "Sent", color: "#0d47a1", bg: "#e3f2fd" },
  failed: { label: "Failed", color: "#b71c1c", bg: "#ffebee" },
  already_registered: { label: "Registered", color: "#555", bg: "#eee" },
  renewed: { label: "Renewed", color: "#555", bg: "#eee" },
  unsubscribed: { label: "Unsubscribed", color: "#555", bg: "#eee" },
  no_email: { label: "No email", color: "#8a6d00", bg: "#fff8e1" },
};

const WAVE_SUGGESTIONS = ["invite", "reminder-1", "reminder-2", "last-call"];

const rowKey = (r: RegistrantRow | SponsorRow) => ("sponsorId" in r ? r.sponsorId : r.email.toLowerCase());

function defaultDeadline(eventDate: string): string {
  // Suggest March 1 of the show year (the admin can change it).
  return `${eventDate.slice(0, 4)}-03-01`;
}

export default function ReturningCampaigns() {
  const { readOnly } = useAdminEvent();
  const [audience, setAudience] = useState<Audience>("registrant");
  const [wave, setWave] = useState("invite");
  const [waveInput, setWaveInput] = useState("invite");
  const [data, setData] = useState<LoadResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [subject, setSubject] = useState(DEFAULT_REGISTRANT_SUBJECT);
  const [body, setBody] = useState(DEFAULT_REGISTRANT_BODY);
  const [offerOn, setOfferOn] = useState(true);
  const [discountDollars, setDiscountDollars] = useState("10");
  const [deadline, setDeadline] = useState("");

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<null | "test" | "send">(null);
  const [progress, setProgress] = useState<{ sent: number; failed: number; total: number } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  const load = useCallback(async (aud: Audience, w: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/marketing/returning?audience=${aud}&wave=${encodeURIComponent(w)}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Couldn't load");
      setData(json);
      setSelected(new Set((json.rows as (RegistrantRow | SponsorRow)[]).filter((r) => r.status === "eligible" || r.status === "failed").map(rowKey)));
      if (aud === "registrant" && !deadline) setDeadline(defaultDeadline(json.event.event_date));
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [deadline]);

  useEffect(() => {
    load(audience, wave);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audience, wave]);

  const switchAudience = (aud: Audience) => {
    if (aud === audience) return;
    setAudience(aud);
    setSubject(aud === "registrant" ? DEFAULT_REGISTRANT_SUBJECT : DEFAULT_SPONSOR_SUBJECT);
    setBody(aud === "registrant" ? DEFAULT_REGISTRANT_BODY : DEFAULT_SPONSOR_BODY);
    setNotice(null);
    setConfirming(false);
  };

  const rows = useMemo(() => data?.rows ?? [], [data]);
  const counts = useMemo(() => {
    const c: Partial<Record<Status, number>> = {};
    for (const r of rows) c[r.status] = (c[r.status] || 0) + 1;
    return c;
  }, [rows]);

  const sendable = rows.filter((r) => (r.status === "eligible" || r.status === "failed") && selected.has(rowKey(r)));
  const event = data?.event;
  const priceCents = event?.registration_price_cents ?? 3000;
  const discountCents = Math.round(Number(discountDollars) * 100) || 0;

  const registrationNotOpen =
    audience === "registrant" && event && (!event.registration_opens_at || new Date(event.registration_opens_at).getTime() > Date.now());

  const offerPayload = audience === "registrant" && offerOn ? { discount_cents: discountCents, deadline } : null;

  // Live preview using the first person who'd actually get it.
  const previewHtml = useMemo(() => {
    if (!event) return "";
    const sample = rows.find((r) => r.status === "eligible") ?? rows[0];
    if (audience === "registrant") {
      const r = sample as RegistrantRow | undefined;
      return returningRegistrantEmail({
        subject,
        body,
        firstName: r?.firstName || "Alex",
        car: r?.car || "1967 Ford Mustang",
        show: event,
        registerUrl: "#",
        unsubscribeUrl: "#",
        offer: offerOn && discountCents > 0 && deadline
          ? { code: "SAMPLE", discountCents, deadline: new Date(`${deadline}T23:59:59-05:00`) }
          : undefined,
      }).html;
    }
    const s = sample as SponsorRow | undefined;
    return sponsorRenewalEmail({
      subject,
      body,
      firstName: s?.firstName || "Alex",
      company: s?.company || "Sample Company",
      lastLevel: s?.lastLevel || "Community Sponsor",
      priceCents: s?.priceCents || 50000,
      show: event,
      payUrl: "#",
      unsubscribeUrl: "#",
    }).html;
  }, [audience, rows, event, subject, body, offerOn, discountCents, deadline]);

  useEffect(() => {
    const doc = iframeRef.current?.contentDocument;
    if (doc) {
      doc.open();
      doc.write(previewHtml);
      doc.close();
    }
  }, [previewHtml]);

  const post = async (extra: Record<string, unknown>) => {
    const res = await fetch("/api/marketing/returning", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audience, wave, subject, body, offer: offerPayload, ...extra }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json.error || "Request failed");
    return json;
  };

  const sendTest = async () => {
    setBusy("test");
    setNotice(null);
    try {
      const json = await post({ test: true });
      setNotice({ kind: "ok", text: `Test sent to ${json.to}. Check your inbox.` });
    } catch (e) {
      setNotice({ kind: "error", text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const sendAll = async () => {
    setConfirming(false);
    setBusy("send");
    setNotice(null);
    const emails = sendable.map((r) => r.email);
    const total = emails.length;
    let sent = 0;
    let failed = 0;
    setProgress({ sent, failed, total });
    try {
      for (let i = 0; i < 100; i++) {
        const json = await post({ emails, retry_failed: i === 0 });
        sent += json.sent || 0;
        failed += json.failed || 0;
        setProgress({ sent, failed, total });
        if (!json.remaining || (json.sent || 0) + (json.failed || 0) + (json.skipped || 0) === 0) break;
      }
      setNotice({
        kind: failed ? "error" : "ok",
        text: `Sent ${sent} email${sent === 1 ? "" : "s"}${failed ? `; ${failed} failed (press Send again to retry them)` : ""}.`,
      });
    } catch (e) {
      setNotice({ kind: "error", text: `${(e as Error).message} Sent ${sent} before stopping; press Send again to continue.` });
    } finally {
      setBusy(null);
      setProgress(null);
      load(audience, wave);
    }
  };

  const applyWave = () => {
    const w = waveInput.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    if (!w) return;
    setWaveInput(w);
    setWave(w);
    setConfirming(false);
  };

  const toggle = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const offerInvalid =
    audience === "registrant" && offerOn && (discountCents < 100 || discountCents >= priceCents || !deadline || deadline >= (event?.event_date ?? ""));

  const placeholders = audience === "registrant" ? REGISTRANT_PLACEHOLDERS : SPONSOR_PLACEHOLDERS;
  const lastYear = data?.previousYear ?? (event ? event.year - 1 : null);

  return (
    <div>
      {/* Audience switch */}
      <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginBottom: "1rem" }}>
        {(["registrant", "sponsor"] as const).map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => switchAudience(a)}
            style={{
              padding: "0.55rem 1.1rem",
              fontSize: "0.8rem",
              fontWeight: 600,
              border: audience === a ? "2px solid var(--gold)" : "1px solid #ddd",
              background: audience === a ? "#fffaf0" : "#fff",
              color: "var(--charcoal)",
              cursor: "pointer",
            }}
          >
            {a === "registrant" ? "Last year's car owners" : "Last year's sponsors"}
          </button>
        ))}
      </div>

      <p style={{ fontSize: "0.85rem", color: "var(--text-light)", lineHeight: 1.6, margin: "0 0 1.25rem", maxWidth: 760 }}>
        {audience === "registrant"
          ? `Everyone who registered a car for ${lastYear ?? "last year"} and hasn't registered for ${event?.year ?? "this year"} yet. People drop off this list as soon as they register.`
          : `${lastYear ?? "Last year"}'s sponsors carried over as ${event?.year ?? "this year"} renewal prospects. Each gets a personal payment link at this year's price for their level; they can upgrade, pay by check, or reply.`}{" "}
        Unsubscribed people are never emailed.
      </p>

      {loadError && <Banner kind="error" text={loadError} />}

      {/* Wave */}
      <Card>
        <div style={{ display: "flex", gap: "0.75rem", alignItems: "flex-end", flexWrap: "wrap" }}>
          <label style={{ fontSize: "0.75rem", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-light)" }}>
            Email wave
            <div style={{ display: "flex", gap: "0.5rem", marginTop: "0.35rem" }}>
              <input
                list="returning-waves"
                value={waveInput}
                onChange={(e) => setWaveInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applyWave()}
                style={inputStyle({ width: 200 })}
              />
              <datalist id="returning-waves">
                {[...new Set([...WAVE_SUGGESTIONS, ...(data?.waves ?? []).map((w) => w.wave)])].map((w) => (
                  <option key={w} value={w} />
                ))}
              </datalist>
              <button type="button" onClick={applyWave} style={secondaryButton}>Load</button>
            </div>
          </label>
          <p style={{ fontSize: "0.8rem", color: "var(--text-light)", margin: 0, flex: 1, minWidth: 240 }}>
            Each person gets at most one email per wave. Use a new wave (like <code>reminder-1</code>) to follow up with people who still haven&apos;t {audience === "registrant" ? "registered" : "renewed"}.
          </p>
        </div>
        {data && data.waves.length > 0 && (
          <p style={{ fontSize: "0.8rem", color: "var(--text-light)", margin: "0.75rem 0 0" }}>
            Sent so far:{" "}
            {data.waves.map((w) => `${w.wave} (${w.sent}${w.failed ? `, ${w.failed} failed` : ""}, ${new Date(w.lastSentAt).toLocaleDateString()})`).join(" · ")}
          </p>
        )}
      </Card>

      {/* Counts */}
      {!loading && (
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", margin: "1rem 0" }}>
          {(Object.keys(STATUS_LABEL) as Status[])
            .filter((s) => counts[s])
            .map((s) => (
              <span key={s} style={{ fontSize: "0.75rem", fontWeight: 600, padding: "0.3rem 0.65rem", color: STATUS_LABEL[s].color, background: STATUS_LABEL[s].bg }}>
                {counts[s]} {STATUS_LABEL[s].label.toLowerCase()}
              </span>
            ))}
        </div>
      )}

      {registrationNotOpen && (
        <Banner
          kind="warn"
          text={`Registration for ${event?.year} isn't open yet${event?.registration_opens_at ? ` (opens ${new Date(event.registration_opens_at).toLocaleDateString()})` : " (no open date is set)"}. Links in this email lead to the registration page, so send once registration is open. Test sends are fine any time.`}
        />
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "1.25rem", alignItems: "start" }}>
        {/* Composer */}
        <Card>
          <label style={labelStyle}>
            Subject
            <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} style={inputStyle({ width: "100%" })} />
          </label>
          <label style={labelStyle}>
            Message
            <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={8} style={inputStyle({ width: "100%", resize: "vertical", fontFamily: "inherit", lineHeight: 1.5 })} />
          </label>
          <p style={{ fontSize: "0.75rem", color: "var(--text-light)", margin: "-0.25rem 0 1rem", lineHeight: 1.6 }}>
            Personalize with {placeholders.map((p) => `{${p}}`).join(" ")}. Use **bold** and blank lines between paragraphs.
            {audience === "sponsor" ? " The renewal box, payment button and reply note are added below your message." : " The register button and show details are added below your message."}
          </p>

          {audience === "registrant" && (
            <div style={{ border: "1px solid #eee", padding: "0.9rem 1rem", background: "#fcfaf6" }}>
              <label style={{ display: "flex", gap: "0.5rem", alignItems: "center", fontSize: "0.85rem", fontWeight: 600, cursor: "pointer" }}>
                <input type="checkbox" checked={offerOn} onChange={(e) => setOfferOn(e.target.checked)} />
                Include a returning-owner early-bird discount
              </label>
              {offerOn && (
                <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", marginTop: "0.75rem" }}>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>
                    Discount ($)
                    <input type="number" min={1} max={priceCents / 100 - 1} step={1} value={discountDollars} onChange={(e) => setDiscountDollars(e.target.value)} style={inputStyle({ width: 110 })} />
                  </label>
                  <label style={{ ...labelStyle, marginBottom: 0 }}>
                    Register by
                    <input type="date" value={deadline} max={event?.event_date} onChange={(e) => setDeadline(e.target.value)} style={inputStyle({ width: 170 })} />
                  </label>
                  <p style={{ fontSize: "0.75rem", color: "var(--text-light)", margin: 0, flexBasis: "100%", lineHeight: 1.5 }}>
                    Each person gets a personal code for {formatDollars(discountCents || 0)} off one car (normally {formatDollars(priceCents)}), valid through the end of that day.
                    It&apos;s only used up once they pay. Sending a later wave keeps their code and updates it to these terms.
                  </p>
                  {offerInvalid && (
                    <p style={{ fontSize: "0.8rem", color: "#c00", margin: 0, flexBasis: "100%" }}>
                      Discount must be $1–{formatDollars(priceCents - 100)} and the deadline must be before the show.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {notice && <Banner kind={notice.kind === "ok" ? "ok" : "error"} text={notice.text} />}
          {progress && (
            <p style={{ fontSize: "0.85rem", margin: "1rem 0 0" }}>
              Sending… {progress.sent + progress.failed} of {progress.total}
              {progress.failed ? ` (${progress.failed} failed)` : ""}
            </p>
          )}

          <div style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", marginTop: "1.25rem" }}>
            <button type="button" onClick={sendTest} disabled={!!busy || !subject.trim() || !body.trim() || offerInvalid} style={secondaryButton}>
              {busy === "test" ? "Sending test…" : "Send a test to me"}
            </button>
            {!confirming ? (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                disabled={readOnly || !!busy || sendable.length === 0 || !subject.trim() || !body.trim() || offerInvalid}
                style={primaryButton(readOnly || !!busy || sendable.length === 0 || offerInvalid)}
              >
                Send to {sendable.length} {sendable.length === 1 ? "person" : "people"}
              </button>
            ) : (
              <>
                <button type="button" onClick={sendAll} style={{ ...primaryButton(false), background: "#b71c1c", color: "#fff" }}>
                  Yes, email {sendable.length} now
                </button>
                <button type="button" onClick={() => setConfirming(false)} style={secondaryButton}>Cancel</button>
              </>
            )}
          </div>
          {confirming && registrationNotOpen && (
            <p style={{ fontSize: "0.8rem", color: "#b71c1c", margin: "0.5rem 0 0" }}>Registration isn&apos;t open yet. Are you sure?</p>
          )}
          {readOnly && <p style={{ fontSize: "0.8rem", color: "var(--text-light)", marginTop: "0.5rem" }}>Switch to the current year to send.</p>}
        </Card>

        {/* Preview */}
        <Card>
          <p style={{ ...labelStyle, marginBottom: "0.5rem" }}>Preview</p>
          <iframe ref={iframeRef} title="Email preview" style={{ width: "100%", height: 640, border: "1px solid #eee", background: "#f8f5f0" }} />
        </Card>
      </div>

      {/* Recipients */}
      <Card style={{ marginTop: "1.25rem" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "0.5rem", marginBottom: "0.75rem" }}>
          <p style={{ ...labelStyle, margin: 0 }}>Recipients</p>
          <div style={{ display: "flex", gap: "0.5rem" }}>
            <button type="button" style={secondaryButton} onClick={() => setSelected(new Set(rows.filter((r) => r.status === "eligible" || r.status === "failed").map(rowKey)))}>Select all ready</button>
            <button type="button" style={secondaryButton} onClick={() => setSelected(new Set())}>Clear</button>
          </div>
        </div>
        {loading ? (
          <p style={{ fontSize: "0.85rem", color: "var(--text-light)" }}>Loading…</p>
        ) : rows.length === 0 ? (
          <p style={{ fontSize: "0.85rem", color: "var(--text-light)", fontStyle: "italic" }}>Nobody in this audience.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.85rem" }}>
              <thead>
                <tr style={{ textAlign: "left", color: "var(--text-light)", fontSize: "0.7rem", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                  <th style={th} />
                  <th style={th}>{audience === "registrant" ? "Name" : "Company"}</th>
                  <th style={th}>Email</th>
                  <th style={th}>{audience === "registrant" ? `Car (${lastYear ?? ""})` : `${lastYear ?? ""} level`}</th>
                  <th style={th}>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const key = rowKey(r);
                  const canSend = r.status === "eligible" || r.status === "failed";
                  const st = STATUS_LABEL[r.status];
                  return (
                    <tr key={key} style={{ borderTop: "1px solid #f0f0f0", opacity: canSend ? 1 : 0.6 }}>
                      <td style={td}>
                        <input type="checkbox" disabled={!canSend} checked={canSend && selected.has(key)} onChange={() => toggle(key)} aria-label={`Select ${r.email}`} />
                      </td>
                      <td style={td}>
                        {"sponsorId" in r ? (
                          <>
                            {r.company}
                            {r.firstName && <span style={{ color: "var(--text-light)" }}> · {r.firstName}</span>}
                          </>
                        ) : (
                          `${r.firstName} ${r.lastName}`.trim()
                        )}
                      </td>
                      <td style={td}>{r.email || "—"}</td>
                      <td style={td}>
                        {"sponsorId" in r ? `${r.lastLevel} · ${formatDollars(r.priceCents)}` : `${r.car}${r.carsLastYear > 1 ? ` (+${r.carsLastYear - 1} more)` : ""}`}
                      </td>
                      <td style={td}>
                        <span style={{ fontSize: "0.72rem", fontWeight: 600, padding: "0.15rem 0.5rem", color: st.color, background: st.bg, whiteSpace: "nowrap" }}>
                          {st.label}
                          {r.sentAt && r.status === "sent" ? ` ${new Date(r.sentAt).toLocaleDateString()}` : ""}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ background: "#fff", border: "1px solid rgba(0,0,0,0.08)", boxShadow: "0 1px 3px rgba(0,0,0,0.06)", padding: "1.25rem 1.5rem", ...style }}>
      {children}
    </div>
  );
}

function Banner({ kind, text }: { kind: "ok" | "error" | "warn"; text: string }) {
  const palette = {
    ok: { color: "#1b5e20", bg: "#e8f5e9", border: "#a5d6a7" },
    error: { color: "#b71c1c", bg: "#ffebee", border: "#ef9a9a" },
    warn: { color: "#6d4c00", bg: "#fff8e1", border: "#ffe082" },
  }[kind];
  return (
    <p role={kind === "error" ? "alert" : "status"} style={{ fontSize: "0.85rem", lineHeight: 1.5, color: palette.color, background: palette.bg, border: `1px solid ${palette.border}`, padding: "0.65rem 0.9rem", margin: "1rem 0" }}>
      {text}
    </p>
  );
}

const labelStyle: React.CSSProperties = {
  display: "block",
  fontSize: "0.75rem",
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  color: "var(--text-light)",
  marginBottom: "1rem",
};

const inputStyle = (extra: React.CSSProperties): React.CSSProperties => ({
  display: "block",
  marginTop: "0.35rem",
  padding: "0.55rem 0.7rem",
  border: "1px solid #ddd",
  fontSize: "0.9rem",
  color: "var(--charcoal)",
  textTransform: "none",
  letterSpacing: "normal",
  fontWeight: 400,
  boxSizing: "border-box",
  ...extra,
});

const secondaryButton: React.CSSProperties = {
  padding: "0.55rem 1rem",
  fontSize: "0.75rem",
  fontWeight: 600,
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  background: "#fff",
  border: "1px solid #ddd",
  color: "var(--charcoal)",
  cursor: "pointer",
};

const primaryButton = (disabled: boolean): React.CSSProperties => ({
  padding: "0.55rem 1.25rem",
  fontSize: "0.75rem",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  background: "var(--charcoal)",
  color: "var(--gold)",
  border: "none",
  cursor: disabled ? "not-allowed" : "pointer",
  opacity: disabled ? 0.5 : 1,
});

const th: React.CSSProperties = { padding: "0.5rem 0.5rem", fontWeight: 600 };
const td: React.CSSProperties = { padding: "0.55rem 0.5rem", verticalAlign: "top" };
