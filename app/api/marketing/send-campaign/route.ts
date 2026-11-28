import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";
import { createServerClient } from "@/lib/supabase-server";
import { getMarketingEmailHtml } from "@/lib/marketing-email-templates";
import { MARKETING_TEMPLATES } from "@/types/database";
import type { MarketingTemplateKey } from "@/types/database";
import { getSuppressedEmails, makeUnsubscribeUrl, normalizeEmail, sendMarketingEmail, wait } from "@/lib/marketing";

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth instanceof NextResponse) return auth;

  const supabase = createServerClient();

  const { templateKey, prospectIds } = await request.json();

  // Validate template
  const template = MARKETING_TEMPLATES.find((t) => t.key === templateKey);
  if (!template) {
    return NextResponse.json({ error: "Invalid template" }, { status: 400 });
  }

  if (!Array.isArray(prospectIds) || prospectIds.length === 0) {
    return NextResponse.json({ error: "No prospects selected" }, { status: 400 });
  }

  // Fetch prospects
  const { data: prospects } = await supabase
    .from("marketing_prospects")
    .select("*")
    .in("id", prospectIds)
    .eq("unsubscribed", false);

  let suppressed: Set<string>;
  try {
    suppressed = await getSuppressedEmails(supabase);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 503 });
  }
  const eligible = (prospects || []).filter((p) => !suppressed.has(normalizeEmail(p.email)));

  if (eligible.length === 0) {
    return NextResponse.json({ error: "No eligible prospects found" }, { status: 400 });
  }

  let sent = 0;
  let failed = 0;

  for (const prospect of eligible) {
    try {
      const unsubUrl = makeUnsubscribeUrl(prospect.email);
      const html = getMarketingEmailHtml(templateKey as MarketingTemplateKey, unsubUrl);

      const result = await sendMarketingEmail({
        to: prospect.email,
        subject: template.subject,
        html,
        unsubscribeFor: prospect.email,
      });

      // Log to marketing_sends
      await supabase.from("marketing_sends").insert({
        prospect_id: prospect.id,
        template_key: templateKey,
        subject: template.subject,
        status: "sent",
        resend_id: result.id || null,
      });

      // Also log to email_log for unified tracking
      await supabase.from("email_log").insert({
        registration_id: null,
        email_type: "marketing",
        recipient_email: prospect.email,
        subject: template.subject,
        resend_id: result.id || null,
      });

      sent++;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      console.error(`[send-campaign] Failed for ${prospect.email}:`, errorMessage);

      await supabase.from("marketing_sends").insert({
        prospect_id: prospect.id,
        template_key: templateKey,
        subject: template.subject,
        status: "failed",
        error_message: errorMessage,
      });

      failed++;
    }

    // Rate limit: 200ms between sends
    await wait(200);
  }

  return NextResponse.json({ sent, failed });
}
