// Sponsorship copy shared by the sponsor ask email, the public /sponsor page
// and the personal payment page. Pure data and helpers; safe on client and server.

import type { ShowDateInfo } from "@/lib/showDates";

/** Shown under the level cards on the email and both sponsor pages. */
export const LEVELS_FOOTNOTE =
  "Every level includes your handout in the registration handouts given to show cars the morning of the show. 100% of net proceeds go to the Crystal Lake Food Pantry.";

/** What each level includes, by tier name. A tier's own `benefits` text (admin-edited) wins when set. */
export const TIER_DETAILS: Record<string, { note?: string; benefits: string }> = {
  "Presenting Sponsor": {
    benefits:
      "“Presented by” billing on all advertising and show signage, your logo on every trophy, an optional 10x10 booth, and a show car space.",
  },
  "Premier Sponsor": {
    benefits:
      "Name a trophy category (“Best in Show, presented by you”) and hand out the award on stage. Plus a large logo on the website and main banner, branding on all advertising, a 10x10 booth on the show street, and a show car space.",
  },
  "Community Sponsor": {
    benefits: "A 10x10 booth, a show car space, and branding on all advertising.",
  },
};

/** Headline numbers from the 2026 show (207 registered cars; $19.4K to the pantry). */
export const SPONSOR_STATS: [string, string][] = [
  ["200+", "Show cars in 2026"],
  ["5,000+", "Spectators downtown"],
  ["$19K+", "Raised for the pantry"],
  ["100%", "Of net proceeds donated"],
];

export const SPONSOR_REASONS: [string, string][] = [
  ["Puts you in front of the right crowd", "A full day with 5,000+ local families, car owners and enthusiasts, right in the heart of downtown."],
  ["Keeps your name working for months", "Your logo on our website and show signage, from the first announcement through the awards."],
  ["Feeds your neighbors", "100% of net proceeds go to the Crystal Lake Food Pantry, which serves 800+ local families every month."],
];

/** Benefits text for a tier: the admin-edited text if any, else the standard copy. */
export function tierBenefits(name: string, adminBenefits?: string | null): string {
  return (adminBenefits || "").trim() || TIER_DETAILS[name]?.benefits || "";
}

/** The date sponsors must commit by to make printed signage: 90 days before the show. */
export function sponsorCommitBy(show: ShowDateInfo): string {
  const d = new Date(`${show.event_date}T12:00:00`);
  d.setDate(d.getDate() - 90);
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}
