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
 * person gets at most one email per wave.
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

export type RegistrantRow = {
  email: string;
  firstName: string;
  lastName: string;
  car: string;
  carsLastYear: number;
  registrationId: string;
  status: RecipientStatus;
  sentAt: string | null;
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
  sentAt: string | null;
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

type SendState = { status: "sent" | "failed"; at: string };

/** This wave's sends by normalized email ('sending' counts as sent). */
async function sentForCampaign(supabase: SupabaseClient, key: string): Promise<Map<string, SendState>> {
  const rows = await fetchAll<{ email: string; sent_at: string; status: string }>((from, to) =>
    supabase.from("campaign_sends").select("email, sent_at, status").eq("campaign_key", key).range(from, to)
  );
  return new Map(
    rows.map((r) => [normalizeEmail(r.email), { status: r.status === "failed" ? "failed" : "sent", at: r.sent_at } as SendState])
  );
}

/** Waves already used for this audience/year, with how many were sent. */
export async function wavesFor(supabase: SupabaseClient, audience: Audience, event: ShowEvent) {
  const prefix = `returning-${audience}-${event.year}-`;
  const rows = await fetchAll<{ campaign_key: string; status: string; sent_at: string }>((from, to) =>
    supabase.from("campaign_sends").select("campaign_key, status, sent_at").eq("event_id", event.id).like("campaign_key", `${prefix}%`).range(from, to)
  );
  const waves = new Map<string, { wave: string; sent: number; failed: number; lastSentAt: string }>();
  for (const r of rows) {
    const wave = r.campaign_key.slice(prefix.length);
    const w = waves.get(wave) || { wave, sent: 0, failed: 0, lastSentAt: r.sent_at };
    if (r.status === "failed") w.failed++;
    else w.sent++;
    if (r.sent_at > w.lastSentAt) w.lastSentAt = r.sent_at;
    waves.set(wave, w);
  }
  return [...waves.values()].sort((a, b) => a.lastSentAt.localeCompare(b.lastSentAt));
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
  wave: string
): Promise<{ previous: ShowEvent | null; rows: RegistrantRow[] }> {
  const previous = await previousEvent(supabase, current);
  if (!previous) return { previous: null, rows: [] };

  const [lastYear, thisYear, suppressed, sent] = await Promise.all([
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
    sentForCampaign(supabase, campaignKey("registrant", current.year, wave)),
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
    let status: RecipientStatus = "eligible";
    if (registeredNow.has(key)) status = "already_registered";
    else if (suppressed.has(key)) status = "unsubscribed";
    else if (sent.has(key)) status = sent.get(key)!.status;
    return {
      email: (latest.email || "").trim(),
      firstName: latest.first_name || "",
      lastName: latest.last_name || "",
      car,
      carsLastYear: count,
      registrationId: latest.id,
      status,
      sentAt: sent.get(key)?.at ?? null,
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

export async function loadSponsorAudience(
  supabase: SupabaseClient,
  current: ShowEvent,
  wave: string
): Promise<SponsorRow[]> {
  const [sponsors, tiers, suppressed, sent] = await Promise.all([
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
    sentForCampaign(supabase, campaignKey("sponsor", current.year, wave)),
  ]);

  const priceFor = (level: string) => tiers.find((t) => t.name === level)?.price_cents ?? 0;

  const rows: SponsorRow[] = sponsors.map((s) => {
    const key = normalizeEmail(s.email);
    const level = s.original_level || s.sponsorship_level || "";
    let status: RecipientStatus = "eligible";
    if (s.status === "paid") status = "renewed";
    else if (!key) status = "no_email";
    else if (suppressed.has(key)) status = "unsubscribed";
    else if (sent.has(key)) status = sent.get(key)!.status;
    return {
      sponsorId: s.id,
      email: (s.email || "").trim(),
      firstName: (s.name || "").trim().split(/\s+/)[0] || "",
      company: s.company || s.name || "",
      lastLevel: level,
      priceCents: priceFor(level),
      paymentToken: s.payment_token,
      status,
      sentAt: key ? sent.get(key)?.at ?? null : null,
    };
  });

  rows.sort((a, b) => b.priceCents - a.priceCents || a.company.localeCompare(b.company));
  return rows;
}
