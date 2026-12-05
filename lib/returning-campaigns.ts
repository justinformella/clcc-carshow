import type { SupabaseClient } from "@supabase/supabase-js";
import type { ShowEvent } from "@/lib/events";
import { getEventByYear } from "@/lib/events";
import { getSuppressedEmails, normalizeEmail } from "@/lib/marketing";

/**
 * Audiences for the "welcome back" campaigns (server only).
 *
 * Registrants: everyone who paid or was comped for last year's show, one row
 * per email, minus people already paid/comped for this year's show.
 * Sponsors:    this year's renewal prospects (rows carried over from last year,
 *              which have `original_level` set) that haven't paid yet.
 *
 * Each campaign "wave" (first invite, reminder, ...) has its own key, and a
 * person gets at most one email per wave. Loaded without a wave, rows carry
 * their base status and full send history (the admin page works out each
 * wave's status itself); loaded with a wave, `status` is for that wave.
 */

export type Audience = "registrant" | "sponsor";

export type RecipientStatus =
  | "eligible"
  | "already_registered" // registrants: paid/comped for this year
  | "renewed" // sponsors: already paid this year
  | "unsubscribed"
  | "no_email"
  | "sent" // already got this wave
  | "failed"; // this wave's send failed; retried when an admin presses Send again

export type SendHistory = { wave: string; status: "sent" | "failed"; at: string };

export type WaveOffer = { discount_cents: number; deadline: string };

export type WaveSummary = {
  wave: string;
  sent: number;
  failed: number;
  firstSentAt: string | null;
  lastSentAt: string | null;
  /** Content most recently sent in this wave (null for waves sent before content was saved). */
  subject: string | null;
  body: string | null;
  offer: WaveOffer | null;
};

export type RegistrantRow = {
  email: string;
  firstName: string;
  lastName: string;
  car: string;
  carsLastYear: number;
  registrationId: string;
  status: RecipientStatus;
  history: SendHistory[];
};

export type SponsorRow = {
  sponsorId: string;
  email: string;
  firstName: string;
  company: string;
  lastLevel: string;
  priceCents: number;
  paymentToken: string | null;
  status: RecipientStatus;
  history: SendHistory[];
};

const WAVE_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function campaignKey(audience: Audience, year: number, wave: string): string {
  return `returning-${audience}-${year}-${wave}`;
}

export function parseWave(raw: unknown): string | null {
  const wave = String(raw ?? "").trim().toLowerCase();
  return WAVE_RE.test(wave) ? wave : null;
}

async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await build(from, from + page - 1);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < page) break;
  }
  return out;
}

const wavePrefix = (audience: Audience, event: ShowEvent) => `returning-${audience}-${event.year}-`;

type SendRow = { campaign_key: string; email: string; status: string; sent_at: string };

async function loadSends(supabase: SupabaseClient, audience: Audience, event: ShowEvent): Promise<SendRow[]> {
  return fetchAll<SendRow>((from, to) =>
    supabase
      .from("campaign_sends")
      .select("campaign_key, email, status, sent_at")
      .eq("event_id", event.id)
      .like("campaign_key", `${wavePrefix(audience, event)}%`)
      .order("sent_at", { ascending: true })
      .range(from, to)
  );
}

/** Every wave each person has been sent this year, oldest first ('sending' counts as sent). */
async function historyByEmail(supabase: SupabaseClient, audience: Audience, event: ShowEvent): Promise<Map<string, SendHistory[]>> {
  const prefix = wavePrefix(audience, event);
  const out = new Map<string, SendHistory[]>();
  for (const r of await loadSends(supabase, audience, event)) {
    const key = normalizeEmail(r.email);
    const list = out.get(key) || [];
    list.push({ wave: r.campaign_key.slice(prefix.length), status: r.status === "failed" ? "failed" : "sent", at: r.sent_at });
    out.set(key, list);
  }
  return out;
}

/** Status for one wave, given the person's base status and history. */
function waveStatus(base: RecipientStatus, history: SendHistory[], wave: string | undefined): RecipientStatus {
  if (base !== "eligible" || !wave) return base;
  return history.find((h) => h.wave === wave)?.status ?? "eligible";
}

/** Waves used for this audience/year (oldest first), with counts and saved content. */
export async function wavesFor(supabase: SupabaseClient, audience: Audience, event: ShowEvent): Promise<WaveSummary[]> {
  const prefix = wavePrefix(audience, event);
  const [sends, saved] = await Promise.all([
    loadSends(supabase, audience, event),
    fetchAll<{ wave: string; subject: string; body: string; offer: WaveOffer | null; created_at: string }>((from, to) =>
      supabase
        .from("campaign_waves")
        .select("wave, subject, body, offer, created_at")
        .eq("event_id", event.id)
        .eq("audience", audience)
        .range(from, to)
    ),
  ]);

  const waves = new Map<string, WaveSummary>();
  const get = (wave: string) => {
    let w = waves.get(wave);
    if (!w) {
      w = { wave, sent: 0, failed: 0, firstSentAt: null, lastSentAt: null, subject: null, body: null, offer: null };
      waves.set(wave, w);
    }
    return w;
  };
  for (const r of sends) {
    const w = get(r.campaign_key.slice(prefix.length));
    if (r.status === "failed") w.failed++;
    else w.sent++;
    if (!w.firstSentAt || r.sent_at < w.firstSentAt) w.firstSentAt = r.sent_at;
    if (!w.lastSentAt || r.sent_at > w.lastSentAt) w.lastSentAt = r.sent_at;
  }
  const createdAt = new Map<string, string>();
  for (const c of saved) {
    const w = get(c.wave);
    w.subject = c.subject;
    w.body = c.body;
    w.offer = c.offer;
    createdAt.set(c.wave, c.created_at);
  }
  const order = (w: WaveSummary) => w.firstSentAt ?? createdAt.get(w.wave) ?? "";
  return [...waves.values()].sort((a, b) => order(a).localeCompare(order(b)));
}

/** Remember what was sent in a wave, so the admin page can show it and build follow-ups from it. */
export async function saveWaveContent(
  supabase: SupabaseClient,
  row: { eventId: string; audience: Audience; wave: string; subject: string; body: string; offer: WaveOffer | null }
): Promise<void> {
  const { error } = await supabase.from("campaign_waves").upsert(
    {
      event_id: row.eventId,
      audience: row.audience,
      wave: row.wave,
      subject: row.subject,
      body: row.body,
      offer: row.offer,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "event_id,audience,wave" }
  );
  if (error) console.error("[returning] couldn't save wave content:", error.message);
}

export async function previousEvent(supabase: SupabaseClient, current: ShowEvent): Promise<ShowEvent | null> {
  return getEventByYear(supabase, current.year - 1);
}

type RegRow = {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  vehicle_year: number | string | null;
  vehicle_make: string | null;
  vehicle_model: string | null;
  created_at: string;
};

export async function loadRegistrantAudience(
  supabase: SupabaseClient,
  current: ShowEvent,
  wave?: string
): Promise<{ previous: ShowEvent | null; rows: RegistrantRow[] }> {
  const previous = await previousEvent(supabase, current);
  if (!previous) return { previous: null, rows: [] };

  const [lastYear, thisYear, suppressed, history] = await Promise.all([
    fetchAll<RegRow>((from, to) =>
      supabase
        .from("registrations")
        .select("id, email, first_name, last_name, vehicle_year, vehicle_make, vehicle_model, created_at")
        .eq("event_id", previous.id)
        .in("payment_status", ["paid", "comped"])
        .order("created_at", { ascending: true })
        .range(from, to)
    ),
    fetchAll<{ email: string | null }>((from, to) =>
      supabase.from("registrations").select("email").eq("event_id", current.id).in("payment_status", ["paid", "comped"]).range(from, to)
    ),
    getSuppressedEmails(supabase),
    historyByEmail(supabase, "registrant", current),
  ]);

  const registeredNow = new Set(thisYear.map((r) => normalizeEmail(r.email)));

  // One row per person; mention the most recently registered car.
  const byEmail = new Map<string, { latest: RegRow; count: number }>();
  for (const r of lastYear) {
    const key = normalizeEmail(r.email);
    if (!key) continue;
    const entry = byEmail.get(key);
    if (entry) {
      entry.count++;
      entry.latest = r;
    } else {
      byEmail.set(key, { latest: r, count: 1 });
    }
  }

  const rows: RegistrantRow[] = [...byEmail.entries()].map(([key, { latest, count }]) => {
    const car = [latest.vehicle_year, latest.vehicle_make, latest.vehicle_model].filter(Boolean).join(" ");
    let base: RecipientStatus = "eligible";
    if (registeredNow.has(key)) base = "already_registered";
    else if (suppressed.has(key)) base = "unsubscribed";
    const sends = history.get(key) || [];
    return {
      email: (latest.email || "").trim(),
      firstName: latest.first_name || "",
      lastName: latest.last_name || "",
      car,
      carsLastYear: count,
      registrationId: latest.id,
      status: waveStatus(base, sends, wave),
      history: sends,
    };
  });

  rows.sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
  return { previous, rows };
}

type SponsorDbRow = {
  id: string;
  name: string | null;
  company: string | null;
  email: string | null;
  status: string;
  original_level: string | null;
  sponsorship_level: string | null;
  payment_token: string | null;
};

/** This show's sponsorship levels, for the sponsor email's level cards. */
export async function loadSponsorTiers(
  supabase: SupabaseClient,
  current: ShowEvent
): Promise<{ name: string; priceCents: number }[]> {
  const { data, error } = await supabase
    .from("sponsorship_tiers")
    .select("name, price_cents, display_order")
    .eq("event_id", current.id)
    .eq("is_active", true)
    .order("display_order", { ascending: true });
  if (error) throw new Error(`Couldn't load sponsorship levels: ${error.message}`);
  return (data ?? []).map((t) => ({ name: t.name, priceCents: t.price_cents }));
}

export async function loadSponsorAudience(
  supabase: SupabaseClient,
  current: ShowEvent,
  wave?: string
): Promise<SponsorRow[]> {
  const [sponsors, tiers, suppressed, history] = await Promise.all([
    fetchAll<SponsorDbRow>((from, to) =>
      supabase
        .from("sponsors")
        .select("id, name, company, email, status, original_level, sponsorship_level, payment_token")
        .eq("event_id", current.id)
        .not("original_level", "is", null)
        .neq("status", "archived")
        .range(from, to)
    ),
    fetchAll<{ name: string; price_cents: number }>((from, to) =>
      supabase.from("sponsorship_tiers").select("name, price_cents").eq("event_id", current.id).range(from, to)
    ),
    getSuppressedEmails(supabase),
    historyByEmail(supabase, "sponsor", current),
  ]);

  const priceFor = (level: string) => tiers.find((t) => t.name === level)?.price_cents ?? 0;

  const rows: SponsorRow[] = sponsors.map((s) => {
    const key = normalizeEmail(s.email);
    const level = s.original_level || s.sponsorship_level || "";
    let base: RecipientStatus = "eligible";
    if (s.status === "paid") base = "renewed";
    else if (!key) base = "no_email";
    else if (suppressed.has(key)) base = "unsubscribed";
    const sends = key ? history.get(key) || [] : [];
    return {
      sponsorId: s.id,
      email: (s.email || "").trim(),
      firstName: (s.name || "").trim().split(/\s+/)[0] || "",
      company: s.company || s.name || "",
      lastLevel: level,
      priceCents: priceFor(level),
      paymentToken: s.payment_token,
      status: waveStatus(base, sends, wave),
      history: sends,
    };
  });

  rows.sort((a, b) => b.priceCents - a.priceCents || a.company.localeCompare(b.company));
  return rows;
}
