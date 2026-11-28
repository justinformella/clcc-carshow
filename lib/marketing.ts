import crypto from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getResend } from "@/lib/resend";

/**
 * Shared plumbing for marketing email: sender, unsubscribe links, the global
 * opt-out list, and a rate-limit-aware send. Every marketing route should go
 * through these so opt-outs are honoured the same way everywhere.
 */

export const MARKETING_FROM = "Crystal Lake Cars & Caffeine <info@crystallakecarshow.com>";
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://crystallakecarshow.com";

// Must match app/api/unsubscribe/route.ts. Existing links sign the email exactly
// as it was sent, so keep signing the raw string.
const HMAC_SECRET = process.env.UNSUBSCRIBE_HMAC_SECRET || "clcc-unsub-default-key";

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function normalizeEmail(email: string | null | undefined): string {
  return (email || "").trim().toLowerCase();
}

export function unsubscribeSignature(email: string): string {
  return crypto.createHmac("sha256", HMAC_SECRET).update(email).digest("hex");
}

export function makeUnsubscribeUrl(email: string): string {
  return `${SITE_URL}/api/unsubscribe?email=${encodeURIComponent(email)}&sig=${unsubscribeSignature(email)}`;
}

/** Headers that give Gmail/Apple Mail a native "Unsubscribe" button. */
export function unsubscribeHeaders(email: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${makeUnsubscribeUrl(email)}>`,
  };
}

/**
 * Every address that must not receive marketing email: the global
 * email_suppressions list plus legacy unsubscribed prospects.
 */
export async function getSuppressedEmails(supabase: SupabaseClient): Promise<Set<string>> {
  const out = new Set<string>();
  const page = 1000;

  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from("email_suppressions")
      .select("email")
      .range(from, from + page - 1);
    if (error) throw new Error(`Couldn't load opt-out list: ${error.message}`);
    for (const row of data || []) out.add(normalizeEmail(row.email));
    if (!data || data.length < page) break;
  }

  for (let from = 0; ; from += page) {
    const { data, error } = await supabase
      .from("marketing_prospects")
      .select("email")
      .eq("unsubscribed", true)
      .range(from, from + page - 1);
    if (error) throw new Error(`Couldn't load opt-out list: ${error.message}`);
    for (const row of data || []) out.add(normalizeEmail(row.email));
    if (!data || data.length < page) break;
  }

  return out;
}

type SendParams = {
  to: string;
  subject: string;
  html: string;
  /** Adds List-Unsubscribe headers for this recipient. */
  unsubscribeFor?: string;
  replyTo?: string;
};

/** Send one email via Resend, backing off and retrying on rate limits. */
export async function sendMarketingEmail(params: SendParams, retries = 3): Promise<{ id?: string }> {
  const resend = getResend();
  const payload = {
    from: MARKETING_FROM,
    to: params.to,
    subject: params.subject,
    html: params.html,
    ...(params.replyTo ? { replyTo: params.replyTo } : {}),
    ...(params.unsubscribeFor ? { headers: unsubscribeHeaders(params.unsubscribeFor) } : {}),
  };
  for (let attempt = 0; attempt < retries; attempt++) {
    const { data, error } = await resend.emails.send(payload);
    if (!error) return { id: data?.id ?? undefined };
    if (error.message.toLowerCase().includes("rate") && attempt < retries - 1) {
      await wait((attempt + 1) * 1500);
      continue;
    }
    throw new Error(error.message);
  }
  throw new Error("Max retries exceeded");
}

/** Short, unambiguous promo code (no 0/O, 1/I/L). */
export function generatePromoCode(length = 6): string {
  const chars = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(length);
  return Array.from(bytes)
    .map((b) => chars[b % chars.length])
    .join("");
}
