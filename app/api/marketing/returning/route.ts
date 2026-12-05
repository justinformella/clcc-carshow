import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { createServerClient } from "@/lib/supabase-server";
import { getCurrentEvent } from "@/lib/events";
import { escapeLike } from "@/lib/escapeLike";
import {
  generatePromoCode,
  makeUnsubscribeUrl,
  normalizeEmail,
  sendMarketingEmail,
  wait,
} from "@/lib/marketing";
import {
  campaignKey,
  loadRegistrantAudience,
  loadSponsorAudience,
  loadSponsorTiers,
  parseWave,
  saveWaveContent,
  wavesFor,
  type Audience,
  type RegistrantRow,
  type SponsorRow,
} from "@/lib/returning-campaigns";
import { returningRegistrantEmail, sponsorRenewalEmail, type SponsorTier } from "@/lib/returning-email-templates";

export const maxDuration = 60;

// Links in campaign emails always point at production, even when an admin
// sends a test from a local dev server.
const PUBLIC_SITE = "https://crystallakecarshow.com";

/** Recipients handled per request; the admin page loops until done. */
const BATCH_SIZE = 25;

function parseAudience(raw: unknown): Audience | null {
  return raw === "registrant" || raw === "sponsor" ? raw : null;
}

// --- GET: audience, every wave, and each person's send history -------------------

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;

  const url = new URL(request.url);
  const audience = parseAudience(url.searchParams.get("audience"));
  if (!audience) {
    return NextResponse.json({ error: "Invalid audience" }, { status: 400 });
  }

  try {
    const supabase = createServerClient();
    const event = await getCurrentEvent(supabase);
    const waves = await wavesFor(supabase, audience, event);

    // Rows carry their base status + history; the page derives per-wave status.
    if (audience === "registrant") {
      const { previous, rows } = await loadRegistrantAudience(supabase, event);
      return NextResponse.json({ audience, event, previousYear: previous?.year ?? null, waves, rows });
    }
    const [rows, tiers] = await Promise.all([loadSponsorAudience(supabase, event), loadSponsorTiers(supabase, event)]);
    return NextResponse.json({ audience, event, previousYear: event.year - 1, waves, rows, tiers });
  } catch (err) {
    console.error("[returning] load failed:", err);
    return NextResponse.json({ error: "Couldn't load the audience. Please try again." }, { status: 500 });
  }
}

// --- POST: test send or a batch of real sends ------------------------------------

type Offer = { discountCents: number; deadline: Date };

/** Validate the early-bird offer against this show's price and date. */
function parseOffer(raw: unknown, priceCents: number, eventDate: string): Offer | string | null {
  if (!raw || typeof raw !== "object") return null;
  const { discount_cents, deadline } = raw as { discount_cents?: unknown; deadline?: unknown };
  const discountCents = Math.round(Number(discount_cents));
  if (!Number.isFinite(discountCents) || discountCents < 100 || discountCents >= priceCents) {
    return `Discount must be at least $1 and less than the $${priceCents / 100} registration fee.`;
  }
  if (typeof deadline !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(deadline)) {
    return "Pick an early-bird deadline.";
  }
  // Valid through the end of the deadline day, Chicago time (CST/CDT within an hour is fine).
  const end = new Date(`${deadline}T23:59:59-05:00`);
  if (end.getTime() <= Date.now()) return "The early-bird deadline must be in the future.";
  if (deadline >= eventDate) return "The early-bird deadline must be before the show.";
  return { discountCents, deadline: end };
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;
  if (auth.role === "internal") {
    return NextResponse.json({ error: "Campaigns must be sent by a signed-in admin" }, { status: 403 });
  }

  const body = await request.json().catch(() => ({}));
  const audience = parseAudience(body.audience);
  const wave = parseWave(body.wave);
  const subject = typeof body.subject === "string" ? body.subject.trim().slice(0, 200) : "";
  const message = typeof body.body === "string" ? body.body.slice(0, 5000) : "";
  const test = body.test === true;
  // The first request of a Send press retries earlier failures; the follow-up
  // batches don't, so a persistently failing address can't loop forever.
  const retryFailed = body.retry_failed === true;
  const sendable = (status: string) => status === "eligible" || (retryFailed && status === "failed");
  const only: Set<string> | null = Array.isArray(body.emails)
    ? new Set((body.emails as unknown[]).map((e) => normalizeEmail(String(e))))
    : null;

  if (!audience || !wave) return NextResponse.json({ error: "Invalid audience or wave" }, { status: 400 });
  if (!subject || !message.trim()) return NextResponse.json({ error: "Subject and message are required" }, { status: 400 });

  const supabase = createServerClient();
  let event;
  try {
    event = await getCurrentEvent(supabase);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }

  let offer: Offer | null = null;
  if (audience === "registrant") {
    const parsed = parseOffer(body.offer, event.registration_price_cents, event.event_date);
    if (typeof parsed === "string") return NextResponse.json({ error: parsed }, { status: 400 });
    offer = parsed;
  }

  const key = campaignKey(audience, event.year, wave);
  const remember = () =>
    saveWaveContent(supabase, {
      eventId: event.id,
      audience,
      wave,
      subject,
      body: message,
      offer: offer ? { discount_cents: offer.discountCents, deadline: String(body.offer.deadline) } : null,
    });

  try {
    if (audience === "registrant") {
      const { rows } = await loadRegistrantAudience(supabase, event, wave);
      if (test) return sendTest(auth.email, { audience, registrant: rows[0] ?? null }, { subject, message, offer, event });
      const queue = rows.filter((r) => sendable(r.status) && (!only || only.has(normalizeEmail(r.email))));
      if (queue.length) await remember();
      return sendBatch(queue, (r) => sendToRegistrant(supabase, r, { key, subject, message, offer, event }));
    }

    const [rows, tiers] = await Promise.all([loadSponsorAudience(supabase, event, wave), loadSponsorTiers(supabase, event)]);
    if (!tiers.length) {
      return NextResponse.json({ error: `Add this year's sponsorship levels before sending.` }, { status: 400 });
    }
    if (test) {
      const sample = rows.find((r) => r.status === "eligible") ?? rows[0] ?? null;
      return sendTest(auth.email, { audience, sponsor: sample }, { subject, message, offer: null, event, tiers });
    }
    const queue = dedupeByEmail(rows.filter((r) => sendable(r.status) && (!only || only.has(normalizeEmail(r.email)))));
    if (queue.length) await remember();
    return sendBatch(queue, (r) => sendToSponsor(supabase, r, { key, subject, message, event, tiers }));
  } catch (err) {
    console.error("[returning] send failed:", err);
    return NextResponse.json({ error: "Sending failed. Nothing further was sent; please try again." }, { status: 500 });
  }
}

type Ctx = {
  subject: string;
  message: string;
  offer: Offer | null;
  event: Awaited<ReturnType<typeof getCurrentEvent>>;
  /** Sponsor emails only: this year's levels. */
  tiers?: SponsorTier[];
};

function dedupeByEmail(rows: SponsorRow[]): SponsorRow[] {
  const seen = new Set<string>();
  return rows.filter((r) => {
    const k = normalizeEmail(r.email);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function sendBatch<T>(queue: T[], sendOne: (row: T) => Promise<"sent" | "skipped" | "failed">) {
  const batch = queue.slice(0, BATCH_SIZE);
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  for (const row of batch) {
    const result = await sendOne(row);
    if (result === "sent") sent++;
    else if (result === "failed") failed++;
    else skipped++;
    await wait(200);
  }
  // Failed rows stay 'failed' (not eligible) for this request, so the loop ends;
  // they're retried the next time someone presses Send.
  return NextResponse.json({ sent, failed, skipped, remaining: Math.max(0, queue.length - batch.length) });
}

/** Sample email to the signed-in admin. No codes, tokens or logs are created. */
async function sendTest(
  to: string,
  sample: { audience: Audience; registrant?: RegistrantRow | null; sponsor?: SponsorRow | null },
  ctx: Ctx
) {
  const unsubscribeUrl = makeUnsubscribeUrl(to);
  const { registrant, sponsor } = sample;
  const email = sample.audience === "registrant"
    ? returningRegistrantEmail({
        subject: ctx.subject,
        body: ctx.message,
        firstName: registrant?.firstName || "Alex",
        car: registrant?.car || "1967 Ford Mustang",
        show: ctx.event,
        registerUrl: `${PUBLIC_SITE}/register${ctx.offer ? "?promo=SAMPLE" : ""}`,
        unsubscribeUrl,
        offer: ctx.offer ? { code: "SAMPLE", ...ctx.offer } : undefined,
      })
    : sponsorRenewalEmail({
        subject: ctx.subject,
        body: ctx.message,
        firstName: sponsor?.firstName || "Alex",
        company: sponsor?.company || "Sample Company",
        lastLevel: sponsor?.lastLevel || "Community Sponsor",
        priceCents: sponsor?.priceCents || 50000,
        show: ctx.event,
        tiers: ctx.tiers ?? [],
        payUrl: `${PUBLIC_SITE}/sponsor`,
        unsubscribeUrl,
      });

  await sendMarketingEmail({ to, subject: `[TEST] ${email.subject}`, html: email.html });
  return NextResponse.json({ test: true, to });
}

/**
 * Claim the recipient for this wave before sending, so a double click or a
 * second admin can't email them twice. A previously failed send is re-claimed.
 */
async function claim(
  supabase: ReturnType<typeof createServerClient>,
  row: { key: string; eventId: string; audience: Audience; email: string; registrationId?: string; sponsorId?: string }
): Promise<string | null> {
  const email = normalizeEmail(row.email);
  const { data, error } = await supabase
    .from("campaign_sends")
    .insert({
      campaign_key: row.key,
      event_id: row.eventId,
      audience: row.audience,
      email,
      registration_id: row.registrationId ?? null,
      sponsor_id: row.sponsorId ?? null,
      status: "sending",
    })
    .select("id")
    .single();
  if (!error && data) return data.id;

  // Unique violation: retry only if the earlier attempt failed.
  const { data: retried } = await supabase
    .from("campaign_sends")
    .update({ status: "sending", error_message: null, sent_at: new Date().toISOString() })
    .eq("campaign_key", row.key)
    .eq("email", email)
    .eq("status", "failed")
    .select("id")
    .maybeSingle();
  return retried?.id ?? null;
}

async function finish(
  supabase: ReturnType<typeof createServerClient>,
  id: string,
  result: { ok: true; resendId?: string; promoCodeId?: string } | { ok: false; error: string }
) {
  await supabase
    .from("campaign_sends")
    .update(
      result.ok
        ? { status: "sent", resend_id: result.resendId ?? null, promo_code_id: result.promoCodeId ?? null, sent_at: new Date().toISOString() }
        : { status: "failed", error_message: result.error.slice(0, 500) }
    )
    .eq("id", id);
}

/** Reuse the person's unused early-bird code for this show (updated to the current terms), or create one. */
async function earlyBirdCode(
  supabase: ReturnType<typeof createServerClient>,
  row: RegistrantRow,
  offer: Offer,
  eventId: string
): Promise<{ id: string; code: string }> {
  const terms = { discount_cents: offer.discountCents, expires_at: offer.deadline.toISOString() };
  const { data: existing } = await supabase
    .from("promo_codes")
    .select("id, code")
    .eq("event_id", eventId)
    .eq("kind", "early_bird")
    .eq("used", false)
    .ilike("email", escapeLike(row.email))
    .limit(1)
    .maybeSingle();
  if (existing) {
    await supabase.from("promo_codes").update(terms).eq("id", existing.id);
    return existing;
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generatePromoCode();
    const { data, error } = await supabase
      .from("promo_codes")
      .insert({ event_id: eventId, code, kind: "early_bird", email: row.email, registration_id: row.registrationId, ...terms })
      .select("id, code")
      .single();
    if (!error && data) return data;
  }
  throw new Error("Couldn't create a promo code");
}

async function sendToRegistrant(
  supabase: ReturnType<typeof createServerClient>,
  row: RegistrantRow,
  ctx: Ctx & { key: string }
): Promise<"sent" | "skipped" | "failed"> {
  const claimId = await claim(supabase, {
    key: ctx.key,
    eventId: ctx.event.id,
    audience: "registrant",
    email: row.email,
    registrationId: row.registrationId,
  });
  if (!claimId) return "skipped";

  try {
    const promo = ctx.offer ? await earlyBirdCode(supabase, row, ctx.offer, ctx.event.id) : null;
    const { subject, html } = returningRegistrantEmail({
      subject: ctx.subject,
      body: ctx.message,
      firstName: row.firstName,
      car: row.car,
      show: ctx.event,
      registerUrl: `${PUBLIC_SITE}/register${promo ? `?promo=${promo.code}` : ""}`,
      unsubscribeUrl: makeUnsubscribeUrl(row.email),
      offer: promo && ctx.offer ? { code: promo.code, ...ctx.offer } : undefined,
    });
    const { id: resendId } = await sendMarketingEmail({ to: row.email, subject, html, unsubscribeFor: row.email });

    if (promo) await supabase.from("promo_codes").update({ sent_at: new Date().toISOString() }).eq("id", promo.id);
    await supabase.from("email_log").insert({
      registration_id: row.registrationId,
      email_type: "returning_registrant",
      recipient_email: row.email,
      subject,
      resend_id: resendId ?? null,
    });
    await finish(supabase, claimId, { ok: true, resendId, promoCodeId: promo?.id });
    return "sent";
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[returning] registrant send failed for ${row.email}:`, msg);
    await finish(supabase, claimId, { ok: false, error: msg });
    return "failed";
  }
}

async function sendToSponsor(
  supabase: ReturnType<typeof createServerClient>,
  row: SponsorRow,
  ctx: Omit<Ctx, "offer"> & { key: string }
): Promise<"sent" | "skipped" | "failed"> {
  const claimId = await claim(supabase, {
    key: ctx.key,
    eventId: ctx.event.id,
    audience: "sponsor",
    email: row.email,
    sponsorId: row.sponsorId,
  });
  if (!claimId) return "skipped";

  try {
    let token = row.paymentToken;
    if (!token) {
      token = randomUUID();
      const { error } = await supabase
        .from("sponsors")
        .update({ payment_token: token })
        .eq("id", row.sponsorId)
        .is("payment_token", null);
      if (error) throw new Error(`Couldn't create payment link: ${error.message}`);
      // Another admin may have created one at the same moment; use whatever is stored.
      const { data: fresh } = await supabase.from("sponsors").select("payment_token").eq("id", row.sponsorId).single();
      token = fresh?.payment_token || token;
    }

    const { subject, html } = sponsorRenewalEmail({
      subject: ctx.subject,
      body: ctx.message,
      firstName: row.firstName,
      company: row.company,
      lastLevel: row.lastLevel,
      priceCents: row.priceCents,
      show: ctx.event,
      tiers: ctx.tiers ?? [],
      payUrl: `${PUBLIC_SITE}/sponsor/pay/${token}`,
      unsubscribeUrl: makeUnsubscribeUrl(row.email),
    });
    const { id: resendId } = await sendMarketingEmail({ to: row.email, subject, html, unsubscribeFor: row.email });

    await supabase.from("email_log").insert({
      registration_id: null,
      email_type: "sponsor_renewal",
      recipient_email: row.email,
      subject,
      resend_id: resendId ?? null,
    });
    await finish(supabase, claimId, { ok: true, resendId });
    return "sent";
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    console.error(`[returning] sponsor send failed for ${row.email}:`, msg);
    await finish(supabase, claimId, { ok: false, error: msg });
    return "failed";
  }
}
