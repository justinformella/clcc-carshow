import { escapeHtml } from "@/lib/escapeHtml";
import { markdownToEmailHtml, marketingHtmlShell } from "@/lib/marketing-email-templates";
import { showDateLong, type ShowDateInfo } from "@/lib/showDates";

/**
 * Emails for the "welcome back" campaigns: last year's car registrants and
 * last year's sponsors. Pure functions (no server imports) so the admin page
 * can render the exact same HTML for its preview.
 *
 * Admins write the subject and message with {placeholders}; values are
 * HTML-escaped before they're inserted.
 */

export const REGISTRANT_PLACEHOLDERS = ["first_name", "car", "year", "date", "discount", "deadline"] as const;
export const SPONSOR_PLACEHOLDERS = ["first_name", "company", "last_level", "year", "date", "price"] as const;

export const DEFAULT_REGISTRANT_SUBJECT = "{first_name}, bring your {car} back on {date}";
export const DEFAULT_REGISTRANT_BODY = `Thank you for bringing your {car} to Crystal Lake Cars & Caffeine last year. You helped us raise money for the Crystal Lake Food Pantry, and we'd love to have you back.

The {year} show is **{date}** in downtown Crystal Lake. As a returning car owner, you get first dibs on a spot.`;

export const DEFAULT_SPONSOR_SUBJECT = "Will {company} sponsor Crystal Lake Cars & Caffeine again in {year}?";
export const DEFAULT_SPONSOR_BODY = `Thank you for sponsoring Crystal Lake Cars & Caffeine last year as a **{last_level}**. Your support helped us raise money for the Crystal Lake Food Pantry.

The {year} show is **{date}** in downtown Crystal Lake, and we'd be honored to have {company} back.`;

export type RegistrantEmailInput = {
  subject: string;
  body: string;
  firstName: string;
  car: string;
  show: ShowDateInfo;
  registerUrl: string;
  unsubscribeUrl: string;
  /** Early-bird offer; omit for a plain "come back" email. */
  offer?: { code: string; discountCents: number; deadline: Date };
};

export type SponsorEmailInput = {
  subject: string;
  body: string;
  firstName: string;
  company: string;
  lastLevel: string;
  priceCents: number;
  show: ShowDateInfo;
  payUrl: string;
  unsubscribeUrl: string;
};

export function formatDollars(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0 })}`;
}

export function formatDeadline(d: Date): string {
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "America/Chicago" });
}

/** Replace {key} tokens. Values are escaped unless `raw` is set (used for the plain-text subject). */
function fill(template: string, values: Record<string, string>, raw = false): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? (raw ? values[key] : escapeHtml(values[key])) : match
  );
}

function firstNameOr(name: string, fallback: string): string {
  const first = (name || "").trim().split(/\s+/)[0];
  return first || fallback;
}

const detailsBlock = (show: ShowDateInfo) => `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px; background:#f8f5f0;">
      <tr><td style="padding:16px 24px;">
        <p style="margin:0 0 8px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">Show Details</p>
        <p style="margin:0; font-size:14px; color:#333;">
          <strong>${escapeHtml(showDateLong(show))}</strong><br/>
          Grant, Brink &amp; Williams Streets &middot; Downtown Crystal Lake, IL
        </p>
      </td></tr>
    </table>`;

const button = (href: string, label: string) => `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;">
      <tr><td align="center">
        <a href="${escapeHtml(href)}" style="display:inline-block; padding:16px 40px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:700; font-size:16px; letter-spacing:0.04em;">
          ${escapeHtml(label)}
        </a>
      </td></tr>
    </table>`;

export function returningRegistrantEmail(input: RegistrantEmailInput): { subject: string; html: string } {
  const values: Record<string, string> = {
    first_name: firstNameOr(input.firstName, "there"),
    car: input.car || "car",
    year: String(input.show.year),
    date: showDateLong(input.show),
    discount: input.offer ? formatDollars(input.offer.discountCents) : "",
    deadline: input.offer ? formatDeadline(input.offer.deadline) : "",
  };

  const subject = fill(input.subject || DEFAULT_REGISTRANT_SUBJECT, values, true);
  const bodyHtml = fill(markdownToEmailHtml(input.body || DEFAULT_REGISTRANT_BODY), values);

  const offerHtml = input.offer
    ? `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">
      <tr><td align="center">
        <table cellpadding="0" cellspacing="0" style="border:2px solid #c9a84c; text-align:center;">
          <tr><td style="padding:18px 32px;">
            <span style="font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.1em;">Returning owner early-bird</span><br/>
            <span style="font-size:26px; font-weight:700; color:#2c2c2c;">${escapeHtml(values.discount)} off</span><br/>
            <span style="font-size:13px; color:#555;">when you register by ${escapeHtml(values.deadline)}</span><br/>
            <span style="display:inline-block; margin-top:10px; font-size:12px; color:#888;">Code <strong style="letter-spacing:0.15em; color:#2c2c2c;">${escapeHtml(input.offer.code)}</strong> &middot; filled in for you on the registration form</span>
          </td></tr>
        </table>
      </td></tr>
    </table>`
    : "";

  const content = `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr><td style="border-top:3px solid #c9a84c; font-size:0; line-height:0;">&nbsp;</td></tr>
    </table>
    <p style="margin:0 0 16px; font-size:15px; color:#333; line-height:1.7;">Hi ${escapeHtml(values.first_name)},</p>
    ${bodyHtml}
    ${offerHtml}
    ${button(input.registerUrl, `Register for ${input.show.year}`)}
    ${input.offer ? `<p style="margin:0 0 20px; font-size:12px; color:#888; text-align:center;">One car per code; the code is tied to this email address.</p>` : ""}
    ${detailsBlock(input.show)}
    <p style="margin:0; font-size:14px; color:#888;">
      See you at the show,<br/>
      Crystal Lake Cars &amp; Caffeine Team
    </p>`;

  return { subject, html: marketingHtmlShell(content, input.unsubscribeUrl) };
}

export function sponsorRenewalEmail(input: SponsorEmailInput): { subject: string; html: string } {
  const values: Record<string, string> = {
    first_name: firstNameOr(input.firstName, "there"),
    company: input.company || "your business",
    last_level: input.lastLevel,
    year: String(input.show.year),
    date: showDateLong(input.show),
    price: formatDollars(input.priceCents),
  };

  const subject = fill(input.subject || DEFAULT_SPONSOR_SUBJECT, values, true);
  const bodyHtml = fill(markdownToEmailHtml(input.body || DEFAULT_SPONSOR_BODY), values);

  const content = `
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr><td style="border-top:3px solid #c9a84c; font-size:0; line-height:0;">&nbsp;</td></tr>
    </table>
    <p style="margin:0 0 16px; font-size:15px; color:#333; line-height:1.7;">Hi ${escapeHtml(values.first_name)},</p>
    ${bodyHtml}
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 20px;">
      <tr><td align="center">
        <table cellpadding="0" cellspacing="0" style="border:2px solid #c9a84c; text-align:center;">
          <tr><td style="padding:18px 32px;">
            <span style="font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.1em;">Renew for ${escapeHtml(values.year)}</span><br/>
            <span style="font-size:22px; font-weight:700; color:#2c2c2c;">${escapeHtml(values.last_level)}</span><br/>
            <span style="font-size:15px; color:#555;">${escapeHtml(values.price)}</span>
          </td></tr>
        </table>
      </td></tr>
    </table>
    ${button(input.payUrl, "Renew your sponsorship")}
    <p style="margin:0 0 20px; font-size:13px; color:#555; line-height:1.6; text-align:center;">
      Pay by card or check from that page, or upgrade to a higher level there.<br/>
      Want a different level, or to talk it over first? Just reply to this email.
    </p>
    ${detailsBlock(input.show)}
    <p style="margin:0; font-size:14px; color:#888;">
      With thanks,<br/>
      Crystal Lake Cars &amp; Caffeine Team
    </p>`;

  return { subject, html: marketingHtmlShell(content, input.unsubscribeUrl) };
}
