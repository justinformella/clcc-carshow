import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { createServerClient } from "@/lib/supabase-server";
import { freeCarOfferEmail } from "@/lib/email-templates";
import { getCurrentEvent } from "@/lib/events";
import { generatePromoCode, getSuppressedEmails, makeUnsubscribeUrl, normalizeEmail, sendMarketingEmail, SITE_URL, wait } from "@/lib/marketing";

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;

  const supabase = createServerClient();
  const reqBody = await request.json().catch(() => ({}));
  const selectedIds: string[] | undefined = reqBody.registration_ids;
  const customSubject: string | undefined = reqBody.subject;
  const customBody: string | undefined = reqBody.body;

  // The offer is always for the current show: codes are issued for it and
  // "already has a code" is checked against it.
  let currentEvent;
  try {
    currentEvent = await getCurrentEvent(supabase);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }

  // Fetch paid registrations from ANY year (past registrants are the
  // intended audience) — optionally filtered to selected IDs
  let query = supabase
    .from("registrations")
    .select("id, first_name, email")
    .in("payment_status", ["paid", "comped"])
    .order("created_at", { ascending: true });

  if (selectedIds && selectedIds.length > 0) {
    query = query.in("id", selectedIds);
  }

  const { data: regs } = await query;

  if (!regs || regs.length === 0) {
    return NextResponse.json({ error: "No paid registrations found" }, { status: 400 });
  }

  // Dedupe by email — one code per person
  const seen = new Set<string>();
  const unique: typeof regs = [];
  for (const r of regs) {
    const key = r.email.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(r);
    }
  }

  // Skip anyone who already has a code for the current show. (The offer is a
  // free *additional* car, so being registered already does not exclude anyone.)
  const { data: existingCodes } = await supabase
    .from("promo_codes")
    .select("email")
    .eq("event_id", currentEvent.id);

  const existingEmails = new Set((existingCodes || []).map((c: { email: string }) => c.email.toLowerCase()));

  let suppressed: Set<string>;
  try {
    suppressed = await getSuppressedEmails(supabase);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 503 });
  }
  const toSend = unique.filter(
    (r) => !existingEmails.has(r.email.toLowerCase()) && !suppressed.has(normalizeEmail(r.email))
  );

  if (toSend.length === 0) {
    return NextResponse.json({
      sent: 0,
      skipped: unique.length,
      message: `All selected registrants already have a ${currentEvent.year} promo code`,
    });
  }

  let sent = 0;
  let failed = 0;

  for (const reg of toSend) {
    try {
      const code = generatePromoCode();

      await supabase.from("promo_codes").insert({
        event_id: currentEvent.id,
        code,
        registration_id: reg.id,
        email: reg.email,
      });

      const registerUrl = `${SITE_URL}/register?promo=${code}`;
      const { subject, html } = freeCarOfferEmail(
        reg.first_name, code, registerUrl, customSubject, customBody, currentEvent, makeUnsubscribeUrl(reg.email)
      );

      await sendMarketingEmail({ to: reg.email, subject, html, unsubscribeFor: reg.email });

      await supabase
        .from("promo_codes")
        .update({ sent_at: new Date().toISOString() })
        .eq("code", code);

      await supabase.from("email_log").insert({
        registration_id: reg.id,
        email_type: "free_car_offer",
        recipient_email: reg.email,
        subject,
      });

      sent++;
    } catch (err) {
      console.error(`[free-car-offer] Failed for ${reg.email}:`, err);
      failed++;
    }

    await wait(200);
  }

  return NextResponse.json({ sent, failed, skipped: unique.length - toSend.length });
}
