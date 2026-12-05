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

export const DEFAULT_SPONSOR_SUBJECT = "Will {company} sponsor the {year} Crystal Lake Charity Car Show?";
export const DEFAULT_SPONSOR_BODY = `Thank you for sponsoring last year's show as a **{last_level}**. I'm writing to ask {company} to sponsor the {year} Crystal Lake Cars & Caffeine Charity Car Show on **{date}**, in Historic Downtown Crystal Lake.

Last May, 200+ show cars and 5,000+ spectators filled Grant, Brink and Williams Streets, and every dollar of net proceeds went to the Crystal Lake Food Pantry. Your sponsorship puts your business back in front of that crowd and helps feed families right here at home.`;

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
  /** This year's sponsorship levels (any order); shown as the level cards. */
  tiers: SponsorTier[];
  payUrl: string;
  unsubscribeUrl: string;
};

export type SponsorTier = { name: string; priceCents: number };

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


// --- Sponsor ask (2027 design) ---------------------------------------------------
//
// Table-based layout with inline styles so it holds up in Gmail, Apple Mail and
// Outlook. Web fonts aren't reliable in email, so the serif falls back to Georgia.

const SITE = "https://crystallakecarshow.com";
const SERIF = "'Playfair Display', Georgia, 'Times New Roman', serif";
const SANS = "Inter, Arial, Helvetica, sans-serif";
const GOLD = "#D4A44A";
const GOLD_LIGHT = "#E0B968";
const GOLD_TEXT = "#85651F"; // gold dark enough for text on white
const INK = "#1C1C1C";
const BODY = "#2D2D2D";
const MUTED = "#6B6B6B";
const CREAM = "#FAF8F5";

/** Headline numbers from the 2026 show (registered cars: 207; pantry: $19.4K). */
const SPONSOR_STATS: [string, string][] = [
  ["200+", "Show cars in 2026"],
  ["5,000+", "Spectators downtown"],
  ["$19K+", "Raised for the pantry"],
  ["100%", "Of net proceeds donated"],
];

/** What each level includes, by tier name. Levels without an entry show name and price only. */
const TIER_DETAILS: Record<string, { note?: string; benefits: string }> = {
  "Presenting Sponsor": {
    note: "Only one available",
    benefits:
      "“Presented by” billing on all advertising and show signage, your logo on every trophy, an optional 10x10 booth, a show car space, and up to 12 monthly posts on our Facebook page (700+ local members).",
  },
  "Premier Sponsor": {
    benefits:
      "Name a trophy category (“Best in Show, presented by you”) and hand out the award on stage. Plus a large logo on the website and main banner, branding on all advertising, a 10x10 booth on the show street, a show car space, and up to 12 monthly Facebook posts.",
  },
  "Community Sponsor": {
    benefits: "A 10x10 booth, a show car space, branding on all advertising, and up to 6 Facebook posts.",
  },
};

const NUMBER_WORDS = ["", "One level", "Two levels", "Three levels", "Four levels", "Five levels"];

/** The date sponsors must commit by to make printed signage: 90 days before the show. */
export function sponsorCommitBy(show: ShowDateInfo): string {
  const d = new Date(`${show.event_date}T12:00:00`);
  d.setDate(d.getDate() - 90);
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

function priceRange(tiers: SponsorTier[]): string {
  const prices = tiers.map((t) => t.priceCents).filter((c) => c > 0);
  if (!prices.length) return "";
  const lo = Math.min(...prices);
  const hi = Math.max(...prices);
  return lo === hi ? formatDollars(lo) : `from ${formatDollars(lo)} to ${formatDollars(hi)}`;
}

const label = (text: string, color = GOLD_TEXT) =>
  `<p style="margin:0 0 8px; font-family:${SANS}; font-size:11px; font-weight:700; letter-spacing:0.2em; text-transform:uppercase; color:${color};">${text}</p>`;

const h2 = (text: string) =>
  `<h2 style="margin:0 0 24px; font-family:${SERIF}; font-weight:400; font-size:30px; line-height:1.2; color:${INK};">${text}</h2>`;

function tierCard(tier: SponsorTier, opts: { featured: boolean; yours: boolean; previousYear: number }): string {
  const detail = TIER_DETAILS[tier.name];
  const name = escapeHtml(tier.name);
  const price = escapeHtml(formatDollars(tier.priceCents));
  const yoursTag = opts.yours
    ? `<p style="margin:0 0 8px; font-family:${SANS}; font-size:11px; font-weight:700; letter-spacing:0.2em; text-transform:uppercase; color:${opts.featured ? GOLD_LIGHT : GOLD_TEXT};">Your level in ${opts.previousYear}</p>`
    : "";

  if (opts.featured) {
    return `
      <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px; background:${INK};">
        <tr><td style="padding:24px 24px 22px;">
          ${yoursTag}
          <table width="100%" cellpadding="0" cellspacing="0"><tr>
            <td style="font-family:${SERIF}; font-size:24px; color:#FFFFFF;">${name}</td>
            <td align="right" style="font-family:${SERIF}; font-size:22px; color:${GOLD_LIGHT}; white-space:nowrap;">${price}</td>
          </tr></table>
          ${detail?.note ? `<p style="margin:8px 0 10px; font-family:${SANS}; font-size:11px; font-weight:700; letter-spacing:0.2em; text-transform:uppercase; color:${GOLD_LIGHT};">${escapeHtml(detail.note)}</p>` : ""}
          ${detail ? `<p style="margin:${detail.note ? "0" : "8px 0 0"}; font-family:${SANS}; font-size:14px; line-height:1.6; color:#D6D6D6;">${escapeHtml(detail.benefits)}</p>` : ""}
        </td></tr>
      </table>`;
  }

  const border = opts.yours ? `2px solid ${GOLD}` : "1px solid #ECE6DB";
  return `
      <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 12px; border:${border};">
        <tr><td style="padding:20px 24px;">
          ${yoursTag}
          <table width="100%" cellpadding="0" cellspacing="0"><tr>
            <td style="font-family:${SERIF}; font-size:21px; color:${INK};">${name}</td>
            <td align="right" style="font-family:${SERIF}; font-size:19px; color:${GOLD_TEXT}; white-space:nowrap;">${price}</td>
          </tr></table>
          ${detail ? `<p style="margin:6px 0 0; font-family:${SANS}; font-size:14px; line-height:1.6; color:${MUTED};">${escapeHtml(detail.benefits)}</p>` : ""}
        </td></tr>
      </table>`;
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
  // Paragraph styling to match the design (the shared helper uses 15px #333).
  const bodyHtml = fill(markdownToEmailHtml(input.body || DEFAULT_SPONSOR_BODY), values)
    .replace(/font-size:15px; color:#333; line-height:1\.7;/g, `font-family:${SANS}; font-size:16px; color:${BODY}; line-height:1.6;`);

  const tiers = [...input.tiers].sort((a, b) => b.priceCents - a.priceCents);
  const range = priceRange(tiers);
  const levelsLine = range
    ? `${NUMBER_WORDS[tiers.length] ?? `${tiers.length} levels`}, ${range}. 100% of net proceeds go to the Crystal Lake Food Pantry.`
    : "100% of net proceeds go to the Crystal Lake Food Pantry.";
  const preheader = range
    ? `Sponsorships ${range}. 100% of net proceeds go to the Crystal Lake Food Pantry.`
    : levelsLine;
  const showDay = new Date(`${input.show.event_date}T12:00:00`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const previousYear = input.show.year - 1;
  const year = escapeHtml(values.year);

  const stats = SPONSOR_STATS.map(
    ([n, l]) => `
            <td class="stat" width="25%" valign="top" style="padding:0 6px 0 0;">
              <p style="margin:0; font-family:${SERIF}; font-size:30px; line-height:1.1; color:${INK};">${escapeHtml(n)}</p>
              <p style="margin:6px 0 0; font-family:${SANS}; font-size:11px; letter-spacing:0.12em; text-transform:uppercase; line-height:1.4; color:${MUTED};">${escapeHtml(l)}</p>
            </td>`
  ).join("");

  const reasons: [string, string][] = [
    ["Puts you in front of the right crowd", "A full day with 5,000+ local families, car owners and enthusiasts, right in the heart of downtown."],
    ["Keeps your name working for months", "Your logo on our website, social posts and show signage, from the first announcement through the awards."],
    ["Feeds your neighbors", "100% of net proceeds go to the Crystal Lake Food Pantry, which serves 800+ local families every month."],
  ];
  const why = reasons
    .map(
      ([title, text], i) => `
          <tr>
            <td width="48" valign="top" style="padding:0 0 20px;">
              <table cellpadding="0" cellspacing="0"><tr><td width="32" height="32" align="center" valign="middle" style="width:32px; height:32px; border-radius:16px; background:${INK}; font-family:${SERIF}; font-size:16px; color:${GOLD_LIGHT};">${i + 1}</td></tr></table>
            </td>
            <td valign="top" style="padding:0 0 20px;">
              <p style="margin:0 0 2px; font-family:${SANS}; font-size:16px; font-weight:700; color:${BODY};">${title}</p>
              <p style="margin:0; font-family:${SANS}; font-size:15px; line-height:1.6; color:${MUTED};">${text}</p>
            </td>
          </tr>`
    )
    .join("");

  const tierCards = tiers
    .map((t, i) => tierCard(t, { featured: i === 0 && tiers.length > 1, yours: t.name === input.lastLevel, previousYear }))
    .join("");

  const detail = (k: string, v: string) => `
              <p style="margin:0 0 2px; font-family:${SANS}; font-size:11px; font-weight:700; letter-spacing:0.2em; text-transform:uppercase; color:${GOLD_TEXT};">${k}</p>
              <p style="margin:0; font-family:${SANS}; font-size:15px; line-height:1.5; color:${BODY};">${v}</p>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="x-apple-disable-message-reformatting" />
  <title>${escapeHtml(subject)}</title>
  <style>
    @media only screen and (max-width: 620px) {
      .container { width: 100% !important; }
      .pad { padding-left: 20px !important; padding-right: 20px !important; }
      .stat { display: inline-block !important; width: 48% !important; padding-bottom: 16px !important; }
      .col { display: block !important; width: 100% !important; padding: 0 0 14px 0 !important; }
      .hero-title { font-size: 31px !important; }
    }
  </style>
</head>
<body style="margin:0; padding:0; background:#EFEBE4;">
  <div style="display:none; max-height:0; overflow:hidden; mso-hide:all;">${escapeHtml(preheader)}</div>
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#EFEBE4;">
    <tr><td align="center" style="padding:24px 0;">
      <table class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px; max-width:600px; background:#FFFFFF;">

        <!-- Header -->
        <tr><td class="pad" style="background:${INK}; padding:22px 32px;">
          <table width="100%" cellpadding="0" cellspacing="0"><tr>
            <td valign="middle">
              <table cellpadding="0" cellspacing="0"><tr>
                <td valign="middle" style="padding-right:12px;"><img src="${SITE}/images/CLCC_Logo2026.png" width="48" height="48" alt="CLCC" style="display:block; border:0; border-radius:24px;" /></td>
                <td valign="middle">
                  <p style="margin:0; font-family:${SERIF}; font-size:17px; letter-spacing:0.1em; color:#FFFFFF;">CRYSTAL LAKE</p>
                  <p style="margin:0; font-family:${SANS}; font-size:10px; letter-spacing:0.2em; text-transform:uppercase; color:#BFBFBF;">Cars &amp; Caffeine</p>
                </td>
              </tr></table>
            </td>
            <td align="right" valign="middle" style="font-family:${SANS}; font-size:10px; font-weight:600; letter-spacing:0.2em; text-transform:uppercase; color:${GOLD_LIGHT};">${year} Charity Car Show</td>
          </tr></table>
        </td></tr>

        <!-- Hero -->
        <tr><td style="background:${INK};"><img src="${SITE}/images/email/sponsor-hero.jpg" width="600" alt="Crowds walking past show cars in downtown Crystal Lake" style="display:block; width:100%; max-width:600px; height:auto; border:0;" /></td></tr>
        <tr><td class="pad" style="background:${INK}; padding:28px 32px 32px;">
          ${label(`${year} Sponsorship request &middot; ${escapeHtml(showDay)}`, GOLD_LIGHT)}
          <h1 class="hero-title" style="margin:0 0 12px; font-family:${SERIF}; font-weight:400; font-size:40px; line-height:1.1; color:#FFFFFF;">Sponsor Crystal Lake&#8217;s ${year} Charity Car Show.</h1>
          <p style="margin:0; font-family:${SANS}; font-size:15px; line-height:1.6; color:#E2E2E2;">${escapeHtml(levelsLine)}</p>
        </td></tr>

        <!-- Intro -->
        <tr><td class="pad" style="padding:40px 40px 8px;">
          <p style="margin:0 0 16px; font-family:${SANS}; font-size:16px; line-height:1.6; color:${BODY};">Hi ${escapeHtml(values.first_name)},</p>
          ${bodyHtml}
        </td></tr>

        <!-- Stats -->
        <tr><td class="pad" style="padding:16px 40px 0;">
          <table width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid ${GOLD};">
            <tr><td style="padding-top:20px;">
              <table width="100%" cellpadding="0" cellspacing="0"><tr>${stats}
              </tr></table>
            </td></tr>
          </table>
        </td></tr>

        <!-- Why -->
        <tr><td class="pad" style="padding:48px 40px 8px;">
          ${label("Why sponsor")}
          ${h2("What your sponsorship does")}
          <table width="100%" cellpadding="0" cellspacing="0">${why}
          </table>
        </td></tr>

        <!-- Photos -->
        <tr><td class="pad" style="padding:20px 40px 0;">
          <table width="100%" cellpadding="0" cellspacing="0"><tr>
            <td class="col" width="50%" style="padding-right:5px;"><img src="${SITE}/images/email/sponsor-ferrari.jpg" width="255" alt="A 2026 award winner beside his black Ferrari 512 BB" style="display:block; width:100%; height:auto; border:0;" /></td>
            <td class="col" width="50%" style="padding-left:5px;"><img src="${SITE}/images/email/sponsor-families.jpg" width="255" alt="Families strolling past show cars downtown" style="display:block; width:100%; height:auto; border:0;" /></td>
          </tr></table>
        </td></tr>

        <!-- Levels -->
        <tr><td class="pad" style="padding:48px 40px 8px;">
          ${label(`${year} levels`)}
          ${h2("Pick the level that fits")}
          ${tierCards}
        </td></tr>

        <!-- Details + CTA -->
        <tr><td class="pad" style="padding:28px 40px 0;">
          <table width="100%" cellpadding="0" cellspacing="0" style="background:${CREAM};">
            <tr><td style="padding:32px;">
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td class="col" width="50%" valign="top" style="padding:0 12px 18px 0;">${detail("Show day", `${escapeHtml(values.date)}<br/>7:30 AM to 2:00 PM`)}</td>
                  <td class="col" width="50%" valign="top" style="padding:0 0 18px 12px;">${detail("Where", "Historic Downtown Crystal Lake")}</td>
                </tr>
                <tr>
                  <td class="col" colspan="2" valign="top" style="padding:0 0 28px;">${detail("Commit by", `${escapeHtml(sponsorCommitBy(input.show))}<br/>to appear on printed signage`)}</td>
                </tr>
              </table>
              <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:${GOLD};">
                <a href="${escapeHtml(input.payUrl)}" style="display:block; padding:18px 24px; font-family:${SANS}; font-size:13px; font-weight:700; letter-spacing:0.15em; text-transform:uppercase; color:${INK}; text-decoration:none;">Reserve your sponsorship</a>
              </td></tr></table>
              <p style="margin:14px 0 0; text-align:center; font-family:${SANS}; font-size:14px; line-height:1.5; color:${MUTED};">Pick your level and pay by card or check on that page,<br/>or simply reply to this email and we&#8217;ll call you to walk through the options.</p>
            </td></tr>
          </table>
        </td></tr>

        <!-- Sign-off -->
        <tr><td class="pad" style="padding:40px 40px 44px;">
          <p style="margin:0 0 18px; font-family:${SANS}; font-size:16px; line-height:1.6; color:${BODY};">Thank you for considering it. A show like this only happens because local businesses step up, and we&#8217;d be proud to have you with us again in ${year}.</p>
          <p style="margin:0 0 4px; font-family:${SANS}; font-size:16px; color:${BODY};">Warm regards,</p>
          <p style="margin:0; font-family:${SERIF}; font-size:22px; color:${INK};">The CLCC Organizing Team</p>
          <p style="margin:2px 0 0; font-family:${SANS}; font-size:14px; color:${MUTED};">Crystal Lake Cars &amp; Caffeine</p>
        </td></tr>

        <!-- Footer -->
        <tr><td class="pad" style="background:${INK}; padding:28px 32px;">
          <table width="100%" cellpadding="0" cellspacing="0"><tr>
            <td class="col" valign="middle" style="padding-bottom:18px;">
              <table cellpadding="0" cellspacing="0"><tr>
                <td valign="middle" style="padding-right:12px;"><img src="${SITE}/images/CLCC_Logo2026.png" width="40" height="40" alt="" style="display:block; border:0;" /></td>
                <td valign="middle" style="font-family:${SANS}; font-size:13px; color:#BFBFBF;">Crystal Lake Cars &amp; Caffeine NFP &middot; Est. 2021</td>
              </tr></table>
            </td>
            <td class="col" align="right" valign="middle" style="padding-bottom:18px;">
              <table cellpadding="0" cellspacing="0"><tr><td style="background:#FFFFFF; padding:6px 10px;"><img src="${SITE}/images/2027/food-pantry-logo.png" height="32" alt="Crystal Lake Food Pantry" style="display:block; height:32px; width:auto; border:0;" /></td></tr></table>
            </td>
          </tr></table>
          <p style="margin:0 0 12px; font-family:${SANS}; font-size:13px; color:#BFBFBF;">
            <a href="${SITE}" style="color:#FFFFFF; text-decoration:underline;">crystallakecarshow.com</a> &middot;
            <a href="https://www.instagram.com/clccofficial" style="color:#FFFFFF; text-decoration:underline;">@clccofficial</a>
          </p>
          <p style="margin:0; font-family:${SANS}; font-size:11px; color:#9A9A9A;">
            You&#8217;re getting this because you sponsored the ${previousYear} show.
            <a href="${escapeHtml(input.unsubscribeUrl)}" style="color:#9A9A9A; text-decoration:underline;">Unsubscribe</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject, html };
}
