import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { createServerClient } from "@/lib/supabase-server";
import { customMarketingEmailHtml } from "@/lib/marketing-email-templates";
import { getSuppressedEmails, makeUnsubscribeUrl, normalizeEmail, sendMarketingEmail, wait } from "@/lib/marketing";

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;

  const supabase = createServerClient();

  const { subject, body, cta_label, cta_url, prospect_ids, emails } = await request.json();

  if (!subject || !body) {
    return NextResponse.json({ error: "Subject and body are required" }, { status: 400 });
  }

  // Build recipient list from prospect IDs and/or direct emails
  const recipients: { email: string; prospectId?: string }[] = [];

  if (Array.isArray(prospect_ids) && prospect_ids.length > 0) {
    const { data: prospects } = await supabase
      .from("marketing_prospects")
      .select("id, email")
      .in("id", prospect_ids)
      .eq("unsubscribed", false);

    for (const p of prospects || []) {
      recipients.push({ email: p.email, prospectId: p.id });
    }
  }

  if (Array.isArray(emails) && emails.length > 0) {
    const seen = new Set(recipients.map((r) => r.email.toLowerCase()));
    for (const email of emails) {
      const lower = email.toLowerCase().trim();
      if (lower && !seen.has(lower)) {
        seen.add(lower);
        recipients.push({ email });
      }
    }
  }

  // Honour opt-outs for everyone (registrants and sponsors too, not just prospects).
  let suppressed: Set<string>;
  try {
    suppressed = await getSuppressedEmails(supabase);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 503 });
  }
  const optedOut = recipients.filter((r) => suppressed.has(normalizeEmail(r.email))).length;
  const toSend = recipients.filter((r) => !suppressed.has(normalizeEmail(r.email)));

  if (toSend.length === 0) {
    return NextResponse.json({ error: optedOut ? "Everyone selected has unsubscribed" : "No recipients selected" }, { status: 400 });
  }

  let sent = 0;
  let failed = 0;

  for (const recipient of toSend) {
    try {
      const unsubUrl = makeUnsubscribeUrl(recipient.email);
      const html = customMarketingEmailHtml(subject, body, cta_label || undefined, cta_url || undefined, unsubUrl);

      const result = await sendMarketingEmail({
        to: recipient.email,
        subject,
        html,
        unsubscribeFor: recipient.email,
      });

      if (recipient.prospectId) {
        await supabase.from("marketing_sends").insert({
          prospect_id: recipient.prospectId,
          template_key: "custom",
          subject,
          status: "sent",
          resend_id: result.id || null,
        });
      }

      await supabase.from("email_log").insert({
        registration_id: null,
        email_type: "marketing",
        recipient_email: recipient.email,
        subject,
        resend_id: result.id || null,
      });

      sent++;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      console.error(`[send-custom] Failed for ${recipient.email}:`, errorMessage);

      if (recipient.prospectId) {
        await supabase.from("marketing_sends").insert({
          prospect_id: recipient.prospectId,
          template_key: "custom",
          subject,
          status: "failed",
          error_message: errorMessage,
        });
      }

      failed++;
    }

    await wait(200);
  }

  return NextResponse.json({ sent, failed, skipped_unsubscribed: optedOut });
}
