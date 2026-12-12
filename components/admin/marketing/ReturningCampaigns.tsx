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

type SendHistory = { wave: string; status: "sent" | "failed"; at: string };

type RegistrantRow = {
  email: string;
  firstName: string;
  lastName: string;
  car: string;
  carsLastYear: number;
  /** Base status (not wave-specific); see statusFor(). */
  status: Status;
  history: SendHistory[];
};

type SponsorRow = {
  sponsorId: string;
  email: string;
  firstName: string;
  company: string;
  lastLevel: string;
  priceCents: number;
  status: Status;
  history: SendHistory[];
};

type Wave = {
  wave: string;
  sent: number;
  failed: number;
  firstSentAt: string | null;
  lastSentAt: string | null;
  subject: string | null;
  body: string | null;
  offer: { discount_cents: number; deadline: string } | null;
};

type ApiEvent = {
  id: string;
  year: number;
  event_date: string;
  rain_date: string | null;
  registration_opens_at: string | null;
  registration_price_cents: number;
};

type LoadResult = {
  audience: Audience;
  event: ApiEvent;
  previousYear: number | null;
  waves: Wave[];
  rows: (RegistrantRow | SponsorRow)[];
  /** Sponsor audience only: this year's levels. */
  tiers?: { name: string; priceCents: number }[];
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

/** "invite" -> "Invite", "reminder-2" -> "Reminder 2". */
function waveLabel(wave: string): string {
  const words = wave.replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Name for the next follow-up: invite, then reminder-1, reminder-2, ... */
function nextWaveName(existing: string[]): string {
  if (!existing.includes("invite")) return "invite";
  let n = 1;
  while (existing.includes(`reminder-${n}`)) n++;
  return `reminder-${n}`;
}

const shortDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** A person's status for one wave: their base status, or whether this wave reached them. */
function statusFor(r: RegistrantRow | SponsorRow, wave: string | null): Status {
  if (r.status !== "eligible" || !wave) return r.status;
  return r.history.find((h) => h.wave === wave)?.status ?? "eligible";
}

const canSendStatus = (s: Status) => s === "eligible" || s === "failed";

const rowKey = (r: RegistrantRow | SponsorRow) => ("sponsorId" in r ? r.sponsorId : r.email.toLowerCase());

function defaultDeadline(eventDate: string): string {
  // Suggest March 1 of the show year (the admin can change it).
  return `${eventDate.slice(0, 4)}-03-01`;
}

export default function ReturningCampaigns() {
  const { readOnly } = useAdminEvent();
  const [audience, setAudience] = useState<Audience>("registrant");
  const [wave, setWave] = useState<string | null>(null);
  // An unsent wave being composed (a new follow-up); becomes a real wave once sent.
  const [draftWave, setDraftWave] = useState<string | null>(null);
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
  // `${audience}:${wave}` whose content is in the composer, so reloads don't clobber edits.
  const contentFor = useRef("");

  const load = useCallback(async (aud: Audience) => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/marketing/returning?audience=${aud}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Couldn't load");
      setData(json);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(audience);
  }, [audience, load]);

  const switchAudience = (aud: Audience) => {
    if (aud === audience) return;
    setAudience(aud);
    setData(null);
    setWave(null);
    setDraftWave(null);
    setNotice(null);
    setConfirming(false);
  };

  const current = data && data.audience === audience ? data : null;
  const rows = useMemo(() => current?.rows ?? [], [current]);
  const waves = useMemo(() => current?.waves ?? [], [current]);
  const sentWaveNames = useMemo(() => waves.map((w) => w.wave), [waves]);
  const selectedWave = waves.find((w) => w.wave === wave) ?? null;
  const isDraft = !!wave && !selectedWave;

  // Pick a wave once the audience loads: the latest one sent, or a first "invite" draft.
  useEffect(() => {
    if (!current) return;
    if (wave && (sentWaveNames.includes(wave) || wave === draftWave)) return;
    if (sentWaveNames.length) {
      setWave(sentWaveNames[sentWaveNames.length - 1]);
    } else {
      setDraftWave("invite");
      setWave("invite");
    }
  }, [current, sentWaveNames, wave, draftWave]);

  // Fill the composer when a different wave is opened: its own saved content, or
  // (for a new follow-up) the latest wave's content, or the defaults.
  useEffect(() => {
    if (!current || !wave) return;
    const k = `${audience}:${wave}`;
    if (contentFor.current === k) return;
    contentFor.current = k;
    const own = current.waves.find((w) => w.wave === wave);
    const latest = [...current.waves].reverse().find((w) => w.subject);
    // A sent wave shows its own content; only a new draft borrows the latest wave's.
    const src = own ? (own.subject ? own : null) : latest ?? null;
    setSubject(src?.subject ?? (audience === "registrant" ? DEFAULT_REGISTRANT_SUBJECT : DEFAULT_SPONSOR_SUBJECT));
    setBody(src?.body ?? (audience === "registrant" ? DEFAULT_REGISTRANT_BODY : DEFAULT_SPONSOR_BODY));
    if (audience === "registrant") {
      if (src?.offer) {
        setOfferOn(true);
        setDiscountDollars(String(src.offer.discount_cents / 100));
        setDeadline(src.offer.deadline);
      } else {
        setOfferOn(!src);
        setDiscountDollars("10");
        setDeadline(defaultDeadline(current.event.event_date));
      }
    }
    setConfirming(false);
  }, [current, wave, audience]);

  // Select everyone who can get this wave whenever the wave or the data changes.
  useEffect(() => {
    setSelected(new Set(rows.filter((r) => canSendStatus(statusFor(r, wave))).map(rowKey)));
  }, [rows, wave]);

  const counts = useMemo(() => {
    const c: Partial<Record<Status, number>> = {};
    for (const r of rows) {
      const st = statusFor(r, wave);
      c[st] = (c[st] || 0) + 1;
    }
    return c;
  }, [rows, wave]);

  /** People who could still get a wave (haven't received it, aren't registered/renewed/unsubscribed). */
  const remainingFor = (w: string) => rows.filter((r) => canSendStatus(statusFor(r, w))).length;

  const sendable = rows.filter((r) => canSendStatus(statusFor(r, wave)) && selected.has(rowKey(r)));
  const event = current?.event;
  const priceCents = event?.registration_price_cents ?? 3000;
  const discountCents = Math.round(Number(discountDollars) * 100) || 0;

  const registrationNotOpen =
    audience === "registrant" && event && (!event.registration_opens_at || new Date(event.registration_opens_at).getTime() > Date.now());

  const offerPayload = audience === "registrant" && offerOn ? { discount_cents: discountCents, deadline } : null;

  // Live preview using the first person who'd actually get it.
  const previewHtml = useMemo(() => {
    if (!event) return "";
    const sample = rows.find((r) => statusFor(r, wave) === "eligible") ?? rows[0];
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
      tiers: current?.tiers ?? [],
      payUrl: "#",
      unsubscribeUrl: "#",
    }).html;
  }, [audience, rows, wave, event, current, subject, body, offerOn, discountCents, deadline]);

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
      body: JSON.stringify({ audience, wave: wave ?? "invite", subject, body, offer: offerPayload, ...extra }),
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
      load(audience);
    }
  };

  const openWave = (w: string) => {
    if (w === wave || busy) return;
    setWave(w);
    setNotice(null);
    setConfirming(false);
  };

  const startFollowUp = () => {
    const name = nextWaveName([...sentWaveNames, ...(draftWave ? [draftWave] : [])]);
    setDraftWave(name);
    openWave(name);
  };

  // Only one unsent draft at a time.
  const hasOpenDraft = !!draftWave && !sentWaveNames.includes(draftWave);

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
  const lastYear = current?.previousYear ?? (event ? event.year - 1 : null);
  const tabs = [...sentWaveNames, ...(hasOpenDraft && draftWave ? [draftWave] : [])];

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

      {/* Waves */}
      <Card>
        <p style={{ ...labelStyle, marginBottom: "0.6rem" }}>Email waves</p>
        <div role="tablist" aria-label="Email waves" style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", alignItems: "stretch" }}>
          {tabs.map((name) => {
            const w = waves.find((x) => x.wave === name);
            const active = name === wave;
            const left = current ? remainingFor(name) : 0;
            return (
              <button
                key={name}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => openWave(name)}
                disabled={!!busy}
                style={{
                  textAlign: "left",
                  padding: "0.6rem 0.9rem",
                  minWidth: 150,
                  border: active ? "2px solid var(--gold)" : "1px solid #ddd",
                  background: active ? "#fffaf0" : "#fff",
                  color: "var(--charcoal)",
                  cursor: busy ? "default" : "pointer",
                }}
              >
                <span style={{ display: "flex", justifyContent: "space-between", gap: "0.5rem", fontSize: "0.85rem", fontWeight: 700 }}>
                  {waveLabel(name)}
                  {!w && <span style={{ fontSize: "0.65rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "#8a6d00" }}>● Draft</span>}
                </span>
                <span style={{ display: "block", fontSize: "0.72rem", color: "var(--text-light)", marginTop: "0.2rem" }}>
                  {w
                    ? `${w.sent} sent${w.firstSentAt ? ` · ${shortDate(w.firstSentAt)}` : ""}${w.failed ? ` · ${w.failed} failed` : ""}`
                    : `${left} to email`}
                </span>
              </button>
            );
          })}
          {!hasOpenDraft && sentWaveNames.length > 0 && (
            <button
              type="button"
              onClick={startFollowUp}
              disabled={!!busy || readOnly}
              style={{ padding: "0.6rem 0.9rem", border: "1px dashed #bbb", background: "#fff", color: "var(--charcoal)", fontSize: "0.8rem", fontWeight: 600, cursor: "pointer" }}
            >
              + Follow-up
            </button>
          )}
        </div>
        {wave && (
          <p style={{ fontSize: "0.8rem", color: "var(--text-light)", margin: "0.75rem 0 0", lineHeight: 1.6 }}>
            {isDraft
              ? sentWaveNames.length
                ? `A follow-up to people who still haven't ${audience === "registrant" ? "registered" : "renewed"}. It starts from the last wave's message; edit it below. Nobody gets the same wave twice.`
                : "Your first email to this group. Later you can add follow-ups for people who still haven't " + (audience === "registrant" ? "registered." : "renewed.")
              : selectedWave && (() => {
                  const left = remainingFor(selectedWave.wave);
                  const when = selectedWave.lastSentAt ? ` (last sent ${shortDate(selectedWave.lastSentAt)})` : "";
                  return `${waveLabel(selectedWave.wave)} went to ${selectedWave.sent} ${selectedWave.sent === 1 ? "person" : "people"}${when}. ` +
                    (left
                      ? `${left} ${left === 1 ? "person hasn't" : "people haven't"} received it yet${selectedWave.failed ? ", including failed sends" : ""}. Send it to them below; edits only affect what they get.`
                      : "Everyone eligible has received it.") +
                    (selectedWave.subject ? "" : " (This wave was sent before messages were saved, so the composer shows the default message.)");
                })()}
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
            {audience === "sponsor" ? " Your message is the opening of the email; the stats, reasons to sponsor, this year's level cards (with their level from last year marked), commit-by date and payment button are added around it." : " The register button and show details are added below your message."}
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
                {isDraft
                  ? `Send to ${sendable.length} ${sendable.length === 1 ? "person" : "people"}`
                  : `Send to ${sendable.length} who missed it`}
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
            <button type="button" style={secondaryButton} onClick={() => setSelected(new Set(rows.filter((r) => canSendStatus(statusFor(r, wave))).map(rowKey)))}>Select all ready</button>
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
                  <th style={th}>{wave ? waveLabel(wave) : "Status"}</th>
                  <th style={th}>Emailed</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const key = rowKey(r);
                  const status = statusFor(r, wave);
                  const canSend = canSendStatus(status);
                  const st = STATUS_LABEL[status];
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
                        </span>
                      </td>
                      <td style={{ ...td, whiteSpace: "nowrap", fontSize: "0.78rem", color: "var(--text-light)" }}>
                        {r.history.length === 0
                          ? "—"
                          : r.history.map((h, i) => (
                              <span key={h.wave} style={{ color: h.status === "failed" ? "#b71c1c" : undefined }}>
                                {i > 0 && ", "}
                                {waveLabel(h.wave)} {shortDate(h.at)}
                                {h.status === "failed" ? " (failed)" : ""}
                              </span>
                            ))}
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
