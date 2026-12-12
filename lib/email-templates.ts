import type { Registration, Sponsor, HelpRequest } from "@/types/database";
import { escapeHtml } from "@/lib/escapeHtml";
import { googleCalendarUrl, showDateLong, type ShowDateInfo } from "@/lib/showDates";

// Always use production URL — emails should never link to localhost
const SITE_URL = "https://crystallakecarshow.com";

const GOOGLE_MAPS_URL =
  "https://www.google.com/maps/search/?api=1&query=Grant+Brink+Williams+Streets+Crystal+Lake+IL";

function htmlShell(content: string): string {
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
</head>
<body style="margin:0; padding:0; background:#f8f5f0; font-family:Arial,Helvetica,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f8f5f0; padding:24px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px; width:100%;">
        <!-- Header -->
        <tr>
          <td style="background:#2c2c2c; padding:28px 32px; text-align:center;">
            <img src="https://crystallakecarshow.com/images/CLCC_Logo2026.png" alt="CLCC Logo" width="60" height="60" style="display:block; margin:0 auto 12px; border:0;" />
            <span style="font-size:22px; font-weight:700; color:#c9a84c; letter-spacing:0.08em;">
              CRYSTAL LAKE CARS &amp; CAFFEINE
            </span>
            <br/>
            <span style="font-size:12px; color:#a0a0a0; letter-spacing:0.06em;">
              Est. 2021 &middot; Crystal Lake, Illinois
            </span>
          </td>
        </tr>
        <!-- Body -->
        <tr>
          <td style="background:#ffffff; padding:32px;">
            ${content}
          </td>
        </tr>
        <!-- Footer -->
        <tr>
          <td style="padding:20px 32px; text-align:center; font-size:12px; color:#999;">
            Crystal Lake Cars &amp; Caffeine &middot; Crystal Lake, IL<br/>
            <a href="${SITE_URL}" style="color:#c9a84c; text-decoration:none;">${SITE_URL.replace(/^https?:\/\//, "")}</a>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function confirmationEmail(reg: Registration, show: ShowDateInfo): { subject: string; html: string } {
  const content = `
    <!-- Heading -->
    <h1 style="margin:0 0 24px; font-size:26px; color:#2c2c2c; text-align:center;">
      &#9989; You're Registered!
    </h1>

    <!-- Car Number Badge -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
      <tr><td align="center">
        <table cellpadding="0" cellspacing="0" style="border:2px solid #c9a84c; border-radius:8px; padding:16px 28px; text-align:center;">
          <tr>
            <td>
              <span style="font-size:13px; color:#888; letter-spacing:0.06em; text-transform:uppercase;">Your Car Number</span><br/>
              <span style="font-size:32px; font-weight:700; color:#2c2c2c; letter-spacing:0.04em;">CAR #${reg.car_number}</span><br/>
              <span style="font-size:15px; color:#555;">${reg.vehicle_year} ${reg.vehicle_make} ${reg.vehicle_model}</span>
            </td>
          </tr>
        </table>
      </td></tr>
    </table>

    <!-- Event Details Card -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px; background:#f8f5f0; border-radius:8px;">
      <tr>
        <td style="padding:20px 24px;">
          <p style="margin:0 0 4px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">Event Details</p>
          <p style="margin:0 0 8px; font-size:17px; font-weight:700; color:#2c2c2c;">${showDateLong(show)}</p>
          <p style="margin:0 0 8px; font-size:15px; color:#444;">Grant, Brink &amp; Williams Streets<br/>Downtown Crystal Lake, IL</p>
          <a href="${GOOGLE_MAPS_URL}" style="font-size:14px; color:#c9a84c; text-decoration:none; font-weight:600;">View on Google Maps &rarr;</a>
        </td>
      </tr>
    </table>

    <!-- Schedule -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
      <tr>
        <td>
          <p style="margin:0 0 12px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">Schedule</p>
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; width:90px; vertical-align:top;">7:30 AM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Check-in &amp; Day-of Registration</td>
            </tr>
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; vertical-align:top;">9:30 AM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Registration Closes</td>
            </tr>
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; vertical-align:top;">10:00 AM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Show Starts</td>
            </tr>
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; vertical-align:top;">12:30 PM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Awards Ceremony</td>
            </tr>
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; vertical-align:top;">2:00 PM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Show Ends</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- Arrival Instructions -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
      <tr>
        <td>
          <p style="margin:0 0 12px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">Arrival Instructions</p>
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="padding:4px 0; font-size:14px; color:#333; line-height:1.5;">&#8226;&nbsp; Arrive between 7:30 &ndash; 9:30 AM for check-in</td>
            </tr>
            <tr>
              <td style="padding:4px 0; font-size:14px; color:#333; line-height:1.5;">&#8226;&nbsp; Drive your vehicle to the registration area on Grant Street</td>
            </tr>
            <tr>
              <td style="padding:4px 0; font-size:14px; color:#333; line-height:1.5;">&#8226;&nbsp; You'll receive your car number placard at check-in</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- Add to Calendar Button -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
      <tr><td align="center">
        <a href="${googleCalendarUrl(show)}" style="display:inline-block; padding:14px 32px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:700; font-size:15px; border-radius:6px; letter-spacing:0.02em;">
          Add to Calendar
        </a>
      </td></tr>
    </table>

    ${reg.donation_cents > 0 ? `
    <!-- Donation Acknowledgment -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px; background:#e8f5e9; border-radius:8px;">
      <tr>
        <td style="padding:16px 24px; text-align:center;">
          <p style="margin:0; font-size:16px; font-weight:700; color:#2e7d32;">
            Thank you for your $${(reg.donation_cents / 100).toFixed(0)} donation!
          </p>
          <p style="margin:4px 0 0; font-size:13px; color:#388e3c;">
            Your generous contribution to the Crystal Lake Food Pantry makes a real difference.
          </p>
        </td>
      </tr>
    </table>
    ` : ""}

    <!-- Charity Note -->
    <p style="margin:0; font-size:13px; color:#888; text-align:center; line-height:1.5;">
      100% of net proceeds benefit the Crystal Lake Food Pantry
    </p>
  `;

  return {
    subject: `You're Registered! Car #${reg.car_number} — Crystal Lake Cars & Caffeine`,
    html: htmlShell(content),
  };
}

export function multiVehicleConfirmationEmail(
  registrations: Registration[],
  show: ShowDateInfo
): { subject: string; html: string } {
  const carNumbers = registrations.map((r) => `#${r.car_number}`).join(", ");
  const totalDonation = registrations.reduce((sum, r) => sum + (r.donation_cents || 0), 0);

  const badges = registrations
    .map(
      (reg) => `
        <table cellpadding="0" cellspacing="0" style="border:2px solid #c9a84c; border-radius:8px; padding:16px 28px; text-align:center; margin-bottom:12px;">
          <tr>
            <td>
              <span style="font-size:13px; color:#888; letter-spacing:0.06em; text-transform:uppercase;">Your Car Number</span><br/>
              <span style="font-size:32px; font-weight:700; color:#2c2c2c; letter-spacing:0.04em;">CAR #${reg.car_number}</span><br/>
              <span style="font-size:15px; color:#555;">${reg.vehicle_year} ${reg.vehicle_make} ${reg.vehicle_model}</span>
            </td>
          </tr>
        </table>`
    )
    .join("");

  const content = `
    <!-- Heading -->
    <h1 style="margin:0 0 24px; font-size:26px; color:#2c2c2c; text-align:center;">
      &#9989; You're Registered!
    </h1>

    <p style="margin:0 0 20px; font-size:16px; color:#555; text-align:center;">
      ${registrations.length} vehicles registered
    </p>

    <!-- Car Number Badges -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
      <tr><td align="center">
        ${badges}
      </td></tr>
    </table>

    <!-- Event Details Card -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px; background:#f8f5f0; border-radius:8px;">
      <tr>
        <td style="padding:20px 24px;">
          <p style="margin:0 0 4px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">Event Details</p>
          <p style="margin:0 0 8px; font-size:17px; font-weight:700; color:#2c2c2c;">${showDateLong(show)}</p>
          <p style="margin:0 0 8px; font-size:15px; color:#444;">Grant, Brink &amp; Williams Streets<br/>Downtown Crystal Lake, IL</p>
          <a href="${GOOGLE_MAPS_URL}" style="font-size:14px; color:#c9a84c; text-decoration:none; font-weight:600;">View on Google Maps &rarr;</a>
        </td>
      </tr>
    </table>

    <!-- Schedule -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
      <tr>
        <td>
          <p style="margin:0 0 12px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">Schedule</p>
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; width:90px; vertical-align:top;">7:30 AM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Check-in &amp; Day-of Registration</td>
            </tr>
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; vertical-align:top;">9:30 AM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Registration Closes</td>
            </tr>
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; vertical-align:top;">10:00 AM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Show Starts</td>
            </tr>
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; vertical-align:top;">12:30 PM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Awards Ceremony</td>
            </tr>
            <tr>
              <td style="padding:6px 0; font-size:14px; color:#c9a84c; font-weight:700; vertical-align:top;">2:00 PM</td>
              <td style="padding:6px 0; font-size:14px; color:#333;">Show Ends</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- Arrival Instructions -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
      <tr>
        <td>
          <p style="margin:0 0 12px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">Arrival Instructions</p>
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="padding:4px 0; font-size:14px; color:#333; line-height:1.5;">&#8226;&nbsp; Arrive between 7:30 &ndash; 9:30 AM for check-in</td>
            </tr>
            <tr>
              <td style="padding:4px 0; font-size:14px; color:#333; line-height:1.5;">&#8226;&nbsp; Drive your vehicle to the registration area on Grant Street</td>
            </tr>
            <tr>
              <td style="padding:4px 0; font-size:14px; color:#333; line-height:1.5;">&#8226;&nbsp; You'll receive your car number placards at check-in</td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- Add to Calendar Button -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
      <tr><td align="center">
        <a href="${googleCalendarUrl(show)}" style="display:inline-block; padding:14px 32px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:700; font-size:15px; border-radius:6px; letter-spacing:0.02em;">
          Add to Calendar
        </a>
      </td></tr>
    </table>

    ${totalDonation > 0 ? `
    <!-- Donation Acknowledgment -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px; background:#e8f5e9; border-radius:8px;">
      <tr>
        <td style="padding:16px 24px; text-align:center;">
          <p style="margin:0; font-size:16px; font-weight:700; color:#2e7d32;">
            Thank you for your $${(totalDonation / 100).toFixed(0)} donation!
          </p>
          <p style="margin:4px 0 0; font-size:13px; color:#388e3c;">
            Your generous contribution to the Crystal Lake Food Pantry makes a real difference.
          </p>
        </td>
      </tr>
    </table>
    ` : ""}

    <!-- Charity Note -->
    <p style="margin:0; font-size:13px; color:#888; text-align:center; line-height:1.5;">
      100% of net proceeds benefit the Crystal Lake Food Pantry
    </p>
  `;

  return {
    subject: `You're Registered! Cars ${carNumbers} — Crystal Lake Cars & Caffeine`,
    html: htmlShell(content),
  };
}

export function adminNotificationEmail(
  reg: Registration,
  adminDetailUrl: string
): { subject: string; html: string } {
  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">New Registration</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      A new registration has been submitted and paid:
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888; width:140px;">Name</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${reg.first_name} ${reg.last_name}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Email</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${reg.email}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Vehicle</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${reg.vehicle_year} ${reg.vehicle_make} ${reg.vehicle_model}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Car Number</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c; font-weight:600;">#${reg.car_number}</td>
      </tr>
    </table>
    <a href="${adminDetailUrl}" style="display:inline-block; padding:12px 24px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:600; font-size:14px; border-radius:6px;">
      View Registration
    </a>
  `;

  return {
    subject: `New Registration: ${reg.first_name} ${reg.last_name} — #${reg.car_number}`,
    html: htmlShell(content),
  };
}

export function sponsorAdminNotificationEmail(
  sponsor: Sponsor,
  adminDetailUrl: string
): { subject: string; html: string } {
  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">New Sponsor Inquiry</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      A new sponsorship inquiry has been submitted:
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888; width:140px;">Name</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.name}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Company</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.company}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Email</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.email}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Phone</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.phone || "—"}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Level</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.sponsorship_level}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Message</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.message || "—"}</td>
      </tr>
    </table>
    <a href="${adminDetailUrl}" style="display:inline-block; padding:12px 24px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:600; font-size:14px; border-radius:6px;">
      View Sponsor
    </a>
  `;

  return {
    subject: `New Sponsor Inquiry: ${sponsor.company} — ${sponsor.sponsorship_level}`,
    html: htmlShell(content),
  };
}

export function sponsorPaymentLinkEmail(
  sponsor: Sponsor,
  tierName: string,
  amountDollars: string,
  paymentUrl: string
): { subject: string; html: string } {
  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">Sponsorship Payment</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      Hi ${sponsor.name},
    </p>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      Thank you for your support of Crystal Lake Cars &amp; Caffeine! Your sponsorship details are below.
      Click the button to review your information and complete payment.
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888; width:140px;">Company</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.company}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Sponsorship Level</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${tierName}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Amount</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c; font-weight:600;">${amountDollars}</td>
      </tr>
    </table>
    <a href="${paymentUrl}" style="display:inline-block; padding:12px 24px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:600; font-size:14px; border-radius:6px;">
      Review &amp; Pay
    </a>
    <p style="margin:20px 0 0; font-size:13px; color:#888; line-height:1.5;">
      If you have any questions, reply to this email or contact us at info@crystallakecarshow.com.
    </p>
  `;

  return {
    subject: "Crystal Lake Cars & Caffeine — Sponsorship Payment",
    html: htmlShell(content),
  };
}

export function sponsorReceiptEmail(
  sponsor: Sponsor,
  tierName: string,
  tierAmountDollars: string,
  donationDollars: string | null,
  totalDollars: string,
  benefits: string
): { subject: string; html: string } {
  const benefitsHtml = benefits
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      const text = line.replace(/^-\s*/, "").replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
      return `<li style="padding:4px 0; font-size:14px; color:#333;">${text}</li>`;
    })
    .join("");

  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">Sponsorship Receipt</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      Thank you, ${sponsor.name}! Your sponsorship payment has been received.
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888; width:140px;">Company</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.company}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Sponsorship Level</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${tierName}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Sponsorship Amount</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${tierAmountDollars}</td>
      </tr>
      ${donationDollars ? `
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Additional Donation</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${donationDollars}</td>
      </tr>
      ` : ""}
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888; border-top:1px solid #eee;">Total Paid</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c; font-weight:600; border-top:1px solid #eee;">${totalDollars}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Payment Method</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.payment_method === "stripe" ? "Credit Card" : sponsor.payment_method === "check" ? "Check" : "—"}</td>
      </tr>
    </table>
    ${benefitsHtml ? `
    <h2 style="margin:0 0 12px; font-size:18px; color:#2c2c2c;">Your Sponsorship Includes</h2>
    <ul style="margin:0 0 24px; padding-left:20px;">${benefitsHtml}</ul>
    ` : ""}
    <div style="background:#f8f5f0; padding:20px; margin:0 0 24px; border-left:4px solid #c9a84c;">
      <h3 style="margin:0 0 8px; font-size:16px; color:#2c2c2c;">Tax Receipt Information</h3>
      <p style="margin:0; font-size:13px; color:#555; line-height:1.6;">
        <strong>Organization:</strong> Downtown Crystal Lake / Main Street<br/>
        <strong>Type:</strong> 501(c)(3) not-for-profit, founded 1996<br/>
        <strong>Address:</strong> Raue House, 25 W. Crystal Lake Avenue, Crystal Lake, IL 60014<br/>
        <strong>Phone:</strong> 815-479-0835<br/>
        <strong>Website:</strong> downtowncl.org
      </p>
    </div>
    <p style="margin:0; font-size:13px; color:#888; line-height:1.5;">
      If you have any questions, contact us at info@crystallakecarshow.com.
    </p>
  `;

  return {
    subject: "Sponsorship Receipt — Crystal Lake Cars & Caffeine",
    html: htmlShell(content),
  };
}

export function sponsorPaymentAdminNotificationEmail(
  sponsor: Sponsor,
  tierName: string,
  amountDollars: string,
  paymentMethod: "stripe" | "check",
  upgradedFrom: string | null,
  adminDetailUrl: string
): { subject: string; html: string } {
  const isCheck = paymentMethod === "check";
  const upgradeNote = upgradedFrom
    ? `<tr>
        <td style="padding:8px 0; font-size:14px; color:#e65100; width:140px;">Upgraded From</td>
        <td style="padding:8px 0; font-size:14px; color:#e65100; font-weight:600;">${upgradedFrom}</td>
      </tr>`
    : "";

  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">
      ${isCheck ? "Sponsor Check Pending" : "Sponsor Payment Received"}
    </h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      ${isCheck
        ? `${sponsor.company} has chosen to pay by check.`
        : `${sponsor.company} has completed their sponsorship payment.`}
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888; width:140px;">Company</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.company}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Contact</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.name} (${sponsor.email})</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Level</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${tierName}</td>
      </tr>
      ${upgradeNote}
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Amount</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c; font-weight:600;">${amountDollars}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Payment Method</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${isCheck ? "Check" : "Credit Card (Stripe)"}</td>
      </tr>
      ${isCheck && sponsor.check_note ? `
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Check Note</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${sponsor.check_note}</td>
      </tr>
      ` : ""}
    </table>
    <a href="${adminDetailUrl}" style="display:inline-block; padding:12px 24px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:600; font-size:14px; border-radius:6px;">
      View Sponsor
    </a>
  `;

  return {
    subject: isCheck
      ? `Sponsor Check Pending: ${sponsor.company}`
      : `Sponsor Payment: ${sponsor.company}`,
    html: htmlShell(content),
  };
}

export function adminInviteEmail(
  name: string,
  inviteLink: string
): { subject: string; html: string } {
  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">You're Invited</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      Hi ${name}, you've been invited to join the Crystal Lake Cars &amp; Caffeine admin team.
    </p>
    <p style="margin:0 0 24px; font-size:15px; color:#333; line-height:1.6;">
      Click the button below to set your password and access the admin dashboard.
    </p>
    <a href="${inviteLink}" style="display:inline-block; padding:12px 24px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:600; font-size:14px; border-radius:6px;">
      Accept Invite
    </a>
    <p style="margin:24px 0 0; font-size:12px; color:#999; line-height:1.5;">
      If you didn't expect this invite, you can safely ignore this email.
    </p>
  `;

  return {
    subject: "You're invited to Crystal Lake Cars & Caffeine Admin",
    html: htmlShell(content),
  };
}

export function adminPasswordResetEmail(
  name: string,
  resetLink: string
): { subject: string; html: string } {
  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">Reset Your Password</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      Hi ${name}, a password reset was requested for your Crystal Lake Cars &amp; Caffeine admin account.
    </p>
    <p style="margin:0 0 24px; font-size:15px; color:#333; line-height:1.6;">
      Click the button below to set a new password.
    </p>
    <a href="${resetLink}" style="display:inline-block; padding:12px 24px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:600; font-size:14px; border-radius:6px;">
      Reset Password
    </a>
    <p style="margin:24px 0 0; font-size:12px; color:#999; line-height:1.5;">
      If you didn't request this, you can safely ignore this email. This link will expire in 24 hours.
    </p>
  `;

  return {
    subject: "Reset Your Password — Crystal Lake Cars & Caffeine Admin",
    html: htmlShell(content),
  };
}

export function announcementEmail(
  emailSubject: string,
  body: string,
  recipientName: string
): { subject: string; html: string } {
  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">${emailSubject}</h1>
    <p style="margin:0 0 8px; font-size:14px; color:#888;">Hi ${recipientName},</p>
    <div style="margin:0 0 24px; font-size:15px; color:#333; line-height:1.6; white-space:pre-wrap;">${body}</div>
    <p style="margin:0; font-size:14px; color:#888;">
      — Crystal Lake Cars &amp; Caffeine Team
    </p>
  `;

  return {
    subject: emailSubject,
    html: htmlShell(content),
  };
}

export function helpRequestConfirmationEmail(
  name: string,
  requestNumber: number,
  subject: string
): { subject: string; html: string } {
  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">We Received Your Request</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      Hi ${name}, thanks for reaching out! We've received your request and will get back to you as soon as possible.
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px; background:#f8f5f0; border-radius:8px;">
      <tr>
        <td style="padding:20px 24px;">
          <p style="margin:0 0 4px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">Subject</p>
          <p style="margin:0; font-size:15px; color:#2c2c2c;">${subject}</p>
        </td>
      </tr>
    </table>
    <p style="margin:0; font-size:13px; color:#888; line-height:1.5;">
      You don't need to do anything else &mdash; we'll reply to this email address when we have an update.
    </p>
  `;

  return {
    subject: `Request Received — Crystal Lake Cars & Caffeine`,
    html: htmlShell(content),
  };
}

export function helpRequestAdminNotificationEmail(
  request: HelpRequest,
  message: string,
  adminDetailUrl: string,
  registrationLink?: string,
  isReply = false
): { subject: string; html: string } {
  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">${isReply ? `New Reply on Request #${request.request_number}` : "New Help Request"}</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      ${isReply ? `${request.name} replied to their help request:` : "A new help request has been submitted:"}
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888; width:140px;">Name</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${request.name}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Email</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${request.email}</td>
      </tr>
      <tr>
        <td style="padding:8px 0; font-size:14px; color:#888;">Subject</td>
        <td style="padding:8px 0; font-size:14px; color:#2c2c2c;">${request.subject}</td>
      </tr>
    </table>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px; background:#f8f5f0; border-radius:8px;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0 0 4px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">${isReply ? "Their reply" : "Message"}</p>
          <p style="margin:0; font-size:14px; color:#333; line-height:1.6; white-space:pre-wrap;">${message}</p>
        </td>
      </tr>
    </table>
    ${registrationLink ? `
    <p style="margin:0 0 16px; font-size:13px; color:#888;">
      This submitter has a <a href="${registrationLink}" style="color:#c9a84c;">linked registration</a>.
    </p>
    ` : ""}
    <a href="${adminDetailUrl}" style="display:inline-block; padding:12px 24px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:600; font-size:14px; border-radius:6px;">
      View Request
    </a>
  `;

  return {
    subject: isReply
      ? `New Reply: ${request.subject} (#${request.request_number})`
      : `New Help Request: ${request.subject}`,
    html: htmlShell(content),
  };
}

export function freeCarDefaultSubject(year: number): string {
  return `CLCC ${year} Car Show - Complimentary extra car registration`;
}
export const FREE_CAR_DEFAULT_BODY = `Over the past few weeks we've been approached by show members who have multiple cars in their collection that have expressed interest in exhibiting an additional car. In recognition to our core members who have registered in advance, we're extending to you a code for an additional complimentary registration.

Just click the link below — your promo code is already applied.`;

export function freeCarOfferEmail(
  firstName: string,
  promoCode: string,
  registerUrl: string,
  customSubject: string | undefined,
  customBody: string | undefined,
  show: ShowDateInfo,
  unsubscribeUrl?: string
): { subject: string; html: string } {
  const emailSubject = customSubject || freeCarDefaultSubject(show.year);

  const bodyText = customBody || FREE_CAR_DEFAULT_BODY;
  const bodyHtml = bodyText
    .split(/\n\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">${p.replace(/\n/g, "<br/>").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\*(.+?)\*/g, "<em>$1</em>")}</p>`)
    .join("\n");

  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c; text-align:center;">${emailSubject}</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      Hi ${escapeHtml(firstName)},
    </p>
    ${bodyHtml}

    <!-- CTA button -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr><td align="center">
        <a href="${registerUrl}" style="display:inline-block; padding:16px 40px; background:#c9a84c; color:#2c2c2c; text-decoration:none; font-weight:700; font-size:16px; letter-spacing:0.04em;">
          Register Your Free Car
        </a>
      </td></tr>
    </table>

    <!-- Promo code display -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;">
      <tr><td align="center">
        <table cellpadding="0" cellspacing="0" style="border:2px solid #c9a84c; padding:16px 32px; text-align:center;">
          <tr>
            <td>
              <span style="font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.1em;">Your Promo Code</span><br/>
              <span style="font-size:28px; font-weight:700; color:#2c2c2c; letter-spacing:0.15em;">${promoCode}</span>
            </td>
          </tr>
        </table>
      </td></tr>
    </table>

    <p style="margin:0 0 20px; font-size:13px; color:#888; line-height:1.5; text-align:center;">
      This code is valid for one free vehicle registration and is tied to your email address.
    </p>

    <!-- Event details -->
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px; background:#f8f5f0;">
      <tr>
        <td style="padding:16px 24px;">
          <p style="margin:0 0 8px; font-size:11px; color:#888; text-transform:uppercase; letter-spacing:0.08em;">Event Details</p>
          <p style="margin:0; font-size:14px; color:#333;">
            <strong>${showDateLong(show)}</strong><br/>
            Grant, Brink &amp; Williams Streets &middot; Downtown Crystal Lake, IL
          </p>
        </td>
      </tr>
    </table>

    <p style="margin:0; font-size:14px; color:#888;">
      See you at the show,<br/>
      Crystal Lake Cars &amp; Caffeine Team
    </p>
    ${unsubscribeUrl ? `
    <p style="margin:24px 0 0; font-size:11px; color:#999; text-align:center;">
      <a href="${unsubscribeUrl}" style="color:#999; text-decoration:underline;">Unsubscribe from future emails</a>
    </p>` : ""}
  `;

  return {
    subject: emailSubject,
    html: htmlShell(content),
  };
}

export function helpRequestReplyNotificationEmail(
  submitterName: string,
  requestNumber: number,
  subject: string,
  replyBody: string,
  adminName: string
): { subject: string; html: string } {
  const content = `
    <h1 style="margin:0 0 16px; font-size:24px; color:#2c2c2c;">Update on Your Request</h1>
    <p style="margin:0 0 20px; font-size:15px; color:#333; line-height:1.6;">
      Hi ${submitterName}, you have a new reply on your request:
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px; background:#f8f5f0; border-radius:8px;">
      <tr>
        <td style="padding:20px 24px;">
          <p style="margin:0 0 8px; font-size:13px; color:#888;">
            <strong>${adminName}</strong> replied:
          </p>
          <div style="margin:0; font-size:15px; color:#333; line-height:1.6; white-space:pre-wrap;">${replyBody}</div>
        </td>
      </tr>
    </table>
    <p style="margin:0; font-size:13px; color:#888; line-height:1.5;">
      If you need anything else, just reply to this email or submit a new request on our website.
    </p>
  `;

  return {
    subject: `Re: ${subject} — Crystal Lake Cars & Caffeine`,
    html: htmlShell(content),
  };
}
