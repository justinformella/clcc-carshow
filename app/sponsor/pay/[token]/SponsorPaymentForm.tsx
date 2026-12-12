"use client";

import { useState } from "react";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import LevelCards, { type LevelOption } from "@/components/sponsor/LevelCards";
import { SponsorHero } from "@/components/sponsor/SponsorParts";
import styles from "@/components/sponsor/Sponsor.module.css";
import { rainDateLong, showDateLong } from "@/lib/showDates";
import { sponsorCommitBy } from "@/lib/sponsor-levels";
import type { Sponsor, SponsorshipTier } from "@/types/database";

type Props = {
  sponsor: Sponsor;
  tiers: SponsorshipTier[];
  token: string;
  event: { year: number; event_date: string; rain_date: string | null } | null;
};

const DONATION_PRESETS = [0, 100, 250, 500];
const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

export default function SponsorPaymentForm({ sponsor, tiers, token, event }: Props) {
  const [form, setForm] = useState({
    name: sponsor.name,
    company: sponsor.company,
    email: sponsor.email,
    phone: sponsor.phone || "",
    website: sponsor.website || "",
  });
  // Match the sponsor's level to a tier; handles old values like "Premier Sponsor ($1,000)".
  const matchTier = (level: string | null) => (level ? tiers.find((t) => level.startsWith(t.name)) : undefined);
  const assignedTier = matchTier(sponsor.sponsorship_level);
  const lastYearTier = matchTier(sponsor.original_level);

  const [selectedLevel, setSelectedLevel] = useState(assignedTier?.name || sponsor.sponsorship_level);
  const [donationAmount, setDonationAmount] = useState(0);
  const [customDonation, setCustomDonation] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"card" | "check" | null>(null);
  const [checkNote, setCheckNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkSubmitted, setCheckSubmitted] = useState(false);

  const year = event?.year ?? null;
  const rainDate = event ? rainDateLong(event) : null;
  const currentTier = tiers.find((t) => t.name === selectedLevel);
  // A custom amount set by an admin replaces the list price.
  const sponsorAmountCents = sponsor.sponsorship_amount > 0 ? sponsor.sponsorship_amount : null;
  const effectivePriceCents = sponsorAmountCents ?? (currentTier?.price_cents || 0);
  const totalDollars = effectivePriceCents / 100 + donationAmount;

  const levels: LevelOption[] = tiers.map((t) => ({ id: t.id, name: t.name, priceCents: t.price_cents, benefits: t.benefits }));
  const tagFor = (l: LevelOption) => {
    const tags: string[] = [];
    if (lastYearTier?.name === l.name && year) tags.push(`Your level in ${year - 1}`);
    else if (assignedTier?.name === l.name && !lastYearTier) tags.push("Your level");
    const anchor = lastYearTier ?? assignedTier;
    if (anchor && l.priceCents > anchor.price_cents) tags.push("Upgrade");
    return tags;
  };
  const priceFor = (l: LevelOption) => (l.name === selectedLevel && sponsorAmountCents ? sponsorAmountCents : l.priceCents);

  const payload = () => ({
    token,
    sponsor_id: sponsor.id,
    name: form.name,
    company: form.company,
    email: form.email,
    phone: form.phone || null,
    website: form.website || null,
    selected_level: selectedLevel,
    donation_cents: donationAmount * 100,
  });

  const missing = !form.name.trim() || !form.company.trim() || !form.email.trim() || !currentTier;

  const handleCardPayment = async () => {
    if (missing) return setError("Please fill in your name, company and email, and pick a level.");
    setSubmitting(true);
    setPaymentMethod("card");
    setError(null);
    try {
      const res = await fetch("/api/sponsors/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start checkout");
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setSubmitting(false);
    }
  };

  const handleCheckPayment = async () => {
    if (missing) return setError("Please fill in your name, company and email, and pick a level.");
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/sponsors/pay-by-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload(), check_note: checkNote }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to submit");
      setCheckSubmitted(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setSubmitting(false);
    }
  };

  const shell = (content: React.ReactNode) => (
    <div className={styles.page}>
      <Header />
      {content}
      <Footer />
    </div>
  );

  const doneCard = (title: string, text: string, detail: string) =>
    shell(
      <>
        <SponsorHero badge={`${year ?? ""} Sponsorship`.trim()} title={title} />
        <section className={`${styles.section} ${styles.narrow}`}>
          <div className={`${styles.card} ${styles.done}`}>
            <div className={styles.doneMark} aria-hidden="true">
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12l5 5L20 7" />
              </svg>
            </div>
            <p className={styles.lead} style={{ margin: "0 auto 1rem" }}>{text}</p>
            <p style={{ fontFamily: "'Playfair Display', serif", fontSize: "1.5rem", color: "var(--charcoal)", margin: "0 0 0.25rem" }}>{form.company}</p>
            <p style={{ margin: 0, color: "var(--text-light)" }}>{detail}</p>
          </div>
        </section>
      </>
    );

  if (sponsor.status === "paid") {
    return doneCard("Thank you!", "Your sponsorship payment has been received. We’ll be in touch about logos, booth space and show-day details.", sponsor.sponsorship_level);
  }
  if (checkSubmitted) {
    return doneCard(
      "Check payment noted",
      "Thanks! We’ve recorded that a check is on the way and will confirm once it arrives.",
      `${selectedLevel} · ${dollars(totalDollars)}`
    );
  }

  const greeting = (sponsor.name || "").trim().split(/\s+/)[0];

  return shell(
    <>
      <SponsorHero
        badge={`${year ?? ""} Sponsorship · ${sponsor.company}`.replace(/^ · /, "")}
        title={greeting ? `Welcome back, ${greeting}.` : "Reserve your sponsorship."}
      >
        {event
          ? `Pick your level for the ${event.year} Crystal Lake Charity Car Show on ${showDateLong(event)}. 100% of net proceeds go to the Crystal Lake Food Pantry.`
          : "Pick your level below. 100% of net proceeds go to the Crystal Lake Food Pantry."}
      </SponsorHero>

      <section className={styles.section}>
        <div className={styles.split}>
          <div className={styles.splitMain}>
            {error && (
              <div className={styles.error} role="alert">
                {error}
              </div>
            )}

            <span className={styles.label}>Step 1</span>
            <h2 className={styles.title}>Pick your level</h2>
            <p className={styles.lead} style={{ marginBottom: "1.5rem" }}>
              {lastYearTier
                ? `Your ${lastYearTier.name} level from last year is selected. You can keep it or choose another level.`
                : "Choose the level that fits your business."}
            </p>
            <LevelCards levels={levels} selected={selectedLevel} onSelect={setSelectedLevel} tagFor={tagFor} priceFor={priceFor} />

            <div className={styles.card} style={{ marginTop: "3rem" }}>
              <h2 className={styles.cardTitle}>Your details</h2>
              <div className={styles.fields}>
                <label className={styles.field}>
                  Name
                  <input className={styles.input} type="text" autoComplete="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </label>
                <label className={styles.field}>
                  Company
                  <input className={styles.input} type="text" autoComplete="organization" required value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
                </label>
                <label className={styles.field}>
                  Email
                  <input className={styles.input} type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </label>
                <label className={styles.field}>
                  Phone
                  <input className={styles.input} type="tel" autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                </label>
                <label className={`${styles.field} ${styles.fieldWide}`}>
                  Website
                  <input className={styles.input} type="url" autoComplete="url" placeholder="https://" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                </label>
              </div>

              <h2 className={styles.cardTitle} style={{ marginTop: "2.25rem" }}>Add a donation (optional)</h2>
              <p className={styles.note} style={{ margin: "-0.5rem 0 1rem" }}>
                Want to give a little extra? Additional donations help feed families through the Crystal Lake Food Pantry.
              </p>
              <div className={styles.chips} role="group" aria-label="Donation amount">
                {DONATION_PRESETS.map((amt) => {
                  const on = donationAmount === amt && !customDonation;
                  return (
                    <button
                      key={amt}
                      type="button"
                      aria-pressed={on}
                      className={`${styles.chip} ${on ? styles.chipOn : ""}`}
                      onClick={() => {
                        setDonationAmount(amt);
                        setCustomDonation("");
                      }}
                    >
                      {amt === 0 ? "None" : dollars(amt)}
                    </button>
                  );
                })}
                <label className={styles.field} style={{ flexDirection: "row", alignItems: "center", gap: "0.4rem" }}>
                  <span>Other $</span>
                  <input
                    className={`${styles.input} ${customDonation ? styles.chipOn : ""}`}
                    style={{ width: 110 }}
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={customDonation}
                    onChange={(e) => {
                      setCustomDonation(e.target.value);
                      const val = parseInt(e.target.value, 10);
                      setDonationAmount(val > 0 ? val : 0);
                    }}
                  />
                </label>
              </div>

              {currentTier && (
                <div className={styles.total}>
                  <span>
                    {currentTier.name} {dollars(effectivePriceCents / 100)}
                    {donationAmount > 0 && ` + donation ${dollars(donationAmount)}`}
                  </span>
                  <span className={styles.totalAmount}>{dollars(totalDollars)}</span>
                </div>
              )}

              <div className={styles.buttons}>
                <button type="button" className={styles.btnGold} onClick={handleCardPayment} disabled={submitting}>
                  {submitting && paymentMethod === "card" ? "Opening secure checkout…" : "Pay by card"}
                </button>
                <button type="button" className={styles.btnDark} onClick={() => setPaymentMethod("check")} disabled={submitting} aria-expanded={paymentMethod === "check"}>
                  Pay by check
                </button>
              </div>
              <p className={styles.note}>Card payments are processed securely by Stripe.</p>

              {paymentMethod === "check" && (
                <div className={styles.checkBox}>
                  <p style={{ margin: "0 0 0.75rem", lineHeight: 1.6 }}>
                    Please make checks payable to <strong>Downtown Crystal Lake / Main Street</strong> and mail to:
                  </p>
                  <p style={{ margin: "0 0 1.25rem", lineHeight: 1.6, fontWeight: 600 }}>
                    Raue House<br />
                    25 W. Crystal Lake Avenue<br />
                    Crystal Lake, IL 60014
                  </p>
                  <label className={styles.field} style={{ marginBottom: "1rem" }}>
                    When do you plan to send the check?
                    <textarea
                      className={styles.input}
                      value={checkNote}
                      onChange={(e) => setCheckNote(e.target.value)}
                      placeholder="e.g. Mailing this week, or dropping it off at the office"
                    />
                  </label>
                  <button type="button" className={styles.btnGold} style={{ flex: "0 1 auto" }} onClick={handleCheckPayment} disabled={submitting}>
                    {submitting ? "Submitting…" : "Confirm check payment"}
                  </button>
                </div>
              )}
            </div>
          </div>

          <aside className={styles.splitSide} aria-label="Show details">
            <dl className={styles.facts}>
              {event && (
                <div>
                  <dt>Show day</dt>
                  <dd>
                    {showDateLong(event)}
                    <br />
                    7:30 AM to 2:00 PM
                  </dd>
                </div>
              )}
              {rainDate && (
                <div>
                  <dt>Rain date</dt>
                  <dd>{rainDate}</dd>
                </div>
              )}
              <div>
                <dt>Where</dt>
                <dd>Historic Downtown Crystal Lake</dd>
              </div>
              {event && (
                <div>
                  <dt>Commit by</dt>
                  <dd>
                    {sponsorCommitBy(event)}
                    <br />
                    to appear on printed signage
                  </dd>
                </div>
              )}
              <div>
                <dt>Questions?</dt>
                <dd>
                  Email <a href="mailto:info@crystallakecarshow.com">info@crystallakecarshow.com</a> and we&apos;ll call you to walk through the options.
                </dd>
              </div>
            </dl>
          </aside>
        </div>
      </section>
    </>
  );
}
