import { NextRequest, NextResponse, after } from "next/server";
import { Webhook } from "svix";
import { createServerClient } from "@/lib/supabase-server";
import {
  sendHelpRequestConfirmation,
  sendHelpRequestAdminNotification,
} from "@/lib/email";
import { getCurrentEvent } from "@/lib/events";
import { escapeLike } from "@/lib/escapeLike";
import { normalizeEmail } from "@/lib/marketing";

const TICKET_SUBJECT_SUFFIX = " — Crystal Lake Cars & Caffeine";

/** Follow-up emails with the same subject join an open ticket from this many days back. */
const THREAD_WINDOW_DAYS = 60;

/**
 * Fetch the full email content from the Resend Received Emails API.
 * The webhook only sends metadata — body must be fetched separately.
 */
async function fetchEmailContent(emailId: string): Promise<{ text?: string; html?: string } | null> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;

  const res = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (!res.ok) {
    console.error(`[resend-inbound] Failed to fetch email ${emailId}: ${res.status}`);
    return null;
  }

  const data = await res.json();
  return { text: data.text, html: data.html };
}

/**
 * Strip quoted reply text from an email body.
 * Keeps only the new content above common reply markers.
 */
function stripQuotedReply(text: string): string {
  const lines = text.split("\n");
  const cutPatterns = [
    /^On .+ wrote:$/,                          // Gmail / Apple Mail
    /^-{3,}$/,                                  // --- separator
    /^-{5,}\s*Forwarded message\s*-{5,}$/,      // Gmail forward
    /^From:\s/,                                 // Outlook-style
    /^Sent from my /,                           // Mobile signatures
  ];

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (cutPatterns.some((p) => p.test(trimmed))) {
      const result = lines.slice(0, i).join("\n").trim();
      return result || text.trim();
    }
  }

  return text.trim();
}

/**
 * Try to extract the original ticket subject from a reply subject line.
 * Expected pattern: "Re: [original subject] — Crystal Lake Cars & Caffeine"
 */
function parseTicketSubject(subject: string): string | null {
  let s = subject.trim();

  // Strip leading Re:/Fwd: prefixes (possibly multiple)
  s = s.replace(/^(Re|Fwd|Fw)\s*:\s*/gi, "");

  // Strip the suffix
  if (s.endsWith(TICKET_SUBJECT_SUFFIX)) {
    return s.slice(0, -TICKET_SUBJECT_SUFFIX.length).trim() || null;
  }

  return null;
}

/**
 * Extract a display name from the From header.
 * "John Doe <john@example.com>" → "John Doe"
 * "john@example.com" → "john@example.com"
 */
function parseFromName(from: string): string {
  const match = from.match(/^(.+?)\s*<.+>$/);
  return match ? match[1].replace(/^["']|["']$/g, "").trim() : from.trim();
}

/**
 * Extract an email address from the From header.
 * "John Doe <john@example.com>" → "john@example.com"
 * "john@example.com" → "john@example.com"
 */
function parseFromEmail(from: string): string {
  const match = from.match(/<(.+?)>/);
  return match ? match[1].trim().toLowerCase() : from.trim().toLowerCase();
}

export async function POST(request: NextRequest) {
  // --- Verify webhook signature ---
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("[resend-inbound] RESEND_WEBHOOK_SECRET not configured");
    return NextResponse.json({ error: "Server misconfigured" }, { status: 500 });
  }

  const body = await request.text();
  const svixId = request.headers.get("svix-id") ?? "";
  const svixTimestamp = request.headers.get("svix-timestamp") ?? "";
  const svixSignature = request.headers.get("svix-signature") ?? "";

  let payload: {
    type: string;
    data: {
      email_id: string;
      from: string;
      to: string[];
      subject: string;
    };
  };

  try {
    const wh = new Webhook(webhookSecret);
    payload = wh.verify(body, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    }) as typeof payload;
  } catch (err) {
    console.error("[resend-inbound] Signature verification failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // Only handle inbound email events
  if (payload.type !== "email.received") {
    return NextResponse.json({ received: true });
  }

  const { email_id, from, subject } = payload.data;
  const senderEmail = parseFromEmail(from);
  const senderName = parseFromName(from);

  // Fetch the full email body from Resend API (webhook only has metadata)
  const emailContent = await fetchEmailContent(email_id);
  const rawBody = emailContent?.text || emailContent?.html || "";
  const messageBody = stripQuotedReply(rawBody).slice(0, 10000);

  if (!messageBody) {
    console.log("[resend-inbound] Empty email body, ignoring");
    return NextResponse.json({ received: true });
  }

  const supabase = createServerClient();

  // Subject without Re:/Fwd: prefixes; a reply to one of our emails starts with "Re:".
  const plainSubject = subject.replace(/^(\s*(Re|Fwd|Fw)\s*:\s*)+/gi, "").trim();
  const isReply = /^\s*Re\s*:/i.test(subject);
  const senderPattern = escapeLike(senderEmail);

  /** Add this email to an existing ticket, reopen it if needed, and tell the admins. */
  const appendToTicket = async (ticket: { id: string; status: string; request_number: number; registration_id: string | null }) => {
    const { data: reply } = await supabase
      .from("help_request_messages")
      .insert({
        help_request_id: ticket.id,
        sender_type: "submitter",
        sender_name: senderName,
        sender_email: senderEmail,
        body: messageBody,
      })
      .select("id")
      .single();

    if (ticket.status === "resolved" || ticket.status === "waiting_on_submitter") {
      await supabase.from("help_requests").update({ status: "open" }).eq("id", ticket.id);
    }

    // after() keeps the serverless function alive until the emails are sent.
    after(() =>
      sendHelpRequestAdminNotification(ticket.id, reply?.id).catch((err) =>
        console.error("[resend-inbound] Admin notification failed:", err)
      )
    );

    await supabase.from("email_log").insert({
      registration_id: ticket.registration_id,
      email_type: "email_reply",
      recipient_email: senderEmail,
      subject,
      resend_id: null,
    });

    console.log(`[resend-inbound] Added reply to ticket #${ticket.request_number} from ${senderEmail}`);
    return NextResponse.json({ received: true });
  };

  // --- 1. A reply to a help desk email ("... — Crystal Lake Cars & Caffeine") ---
  const ticketSubject = parseTicketSubject(subject);
  if (ticketSubject) {
    const { data: existingRequest } = await supabase
      .from("help_requests")
      .select("id, status, request_number, registration_id")
      .eq("subject", ticketSubject)
      .ilike("email", senderPattern)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (existingRequest) return appendToTicket(existingRequest);
  }

  // --- 2. Another email in the same conversation before we've answered ---
  // Same sender, same subject, ticket not closed and recent: keep it on one ticket.
  if (plainSubject) {
    const since = new Date(Date.now() - THREAD_WINDOW_DAYS * 86400000).toISOString();
    const { data: openTicket } = await supabase
      .from("help_requests")
      .select("id, status, request_number, registration_id")
      .eq("subject", plainSubject)
      .ilike("email", senderPattern)
      .neq("status", "closed")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (openTicket) return appendToTicket(openTicket);
  }

  // --- 3. New ticket ---

  const event = await getCurrentEvent(supabase);

  // Who is this? Prefer the current event's records, fall back to the most recent past one.
  const [{ data: paidRegs }, { data: sponsorRows }, { data: campaignSends }] = await Promise.all([
    supabase
      .from("registrations")
      .select("id, event_id")
      .ilike("email", senderPattern)
      .eq("payment_status", "paid")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("sponsors")
      .select("id, event_id, company")
      .ilike("email", senderPattern)
      .neq("status", "archived")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("campaign_sends")
      .select("audience")
      .eq("email", normalizeEmail(senderEmail))
      .eq("status", "sent")
      .limit(1),
  ]);
  const registration = paidRegs?.find((r) => r.event_id === event.id) ?? paidRegs?.[0] ?? null;
  const sponsor = sponsorRows?.find((r) => r.event_id === event.id) ?? sponsorRows?.[0] ?? null;
  const repliedToCampaign = isReply && (campaignSends?.length ?? 0) > 0;

  const { data: helpRequest, error: insertError } = await supabase
    .from("help_requests")
    .insert({
      event_id: event.id,
      name: senderName,
      email: senderEmail,
      subject: plainSubject || "Email inquiry",
      category: sponsor ? "sponsorship" : "general",
      registration_id: registration?.id || null,
      sponsor_id: sponsor?.id || null,
      internal_notes: sponsor
        ? `Email from sponsor ${sponsor.company || senderEmail}${repliedToCampaign ? " (reply to a sponsor campaign email)" : ""}.`
        : repliedToCampaign
          ? "Reply to a marketing campaign email."
          : null,
    })
    .select()
    .single();

  if (insertError || !helpRequest) {
    console.error("[resend-inbound] Failed to create help request:", insertError);
    return NextResponse.json({ error: "Failed to create ticket" }, { status: 500 });
  }

  // Insert the email body as the first message
  await supabase.from("help_request_messages").insert({
    help_request_id: helpRequest.id,
    sender_type: "submitter",
    sender_name: senderName,
    sender_email: senderEmail,
    body: messageBody,
  });

  // Log the inbound email
  await supabase.from("email_log").insert({
    registration_id: registration?.id || null,
    email_type: "email_reply",
    recipient_email: senderEmail,
    subject: subject,
    resend_id: null,
  });

  // A "we received your request" auto-reply suits support emails, not a sponsor
  // or someone answering one of our campaign emails, so skip it for those.
  const sendConfirmation = !sponsor && !repliedToCampaign;
  after(async () => {
    if (sendConfirmation) {
      await sendHelpRequestConfirmation(helpRequest.id).catch((err) =>
        console.error("[resend-inbound] Confirmation email failed:", err)
      );
    }
    await sendHelpRequestAdminNotification(helpRequest.id).catch((err) =>
      console.error("[resend-inbound] Admin notification failed:", err)
    );
  });

  console.log(
    `[resend-inbound] Created new ticket #${helpRequest.request_number} from ${senderEmail}${sponsor ? " (sponsor)" : ""}`
  );
  return NextResponse.json({ received: true });
}
