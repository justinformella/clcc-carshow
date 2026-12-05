"use client";

import { useState } from "react";
import styles from "./Sponsor.module.css";

/** New-sponsor inquiry; creates an "inquired" sponsor and notifies the admins. */
export default function SponsorInquiryForm({ levels }: { levels: string[] }) {
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const f = new FormData(e.currentTarget);
    try {
      const res = await fetch("/api/sponsors/inquire", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: f.get("name"),
          company: f.get("company"),
          email: f.get("email"),
          phone: f.get("phone"),
          sponsorship_level: f.get("sponsorship_level"),
          message: f.get("message"),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <div className={`${styles.card} ${styles.done}`} role="status">
        <div className={styles.doneMark} aria-hidden="true">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </div>
        <h3 style={{ margin: "0 0 0.5rem", fontSize: "1.6rem", color: "var(--charcoal)" }}>Thank you!</h3>
        <p className={styles.lead} style={{ margin: "0 auto" }}>
          We&apos;ve got your details and will be in touch shortly with your personal sponsorship link.
        </p>
      </div>
    );
  }

  return (
    <form className={styles.card} onSubmit={handleSubmit}>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      <div className={styles.fields}>
        <label className={styles.field}>
          Your name
          <input className={styles.input} name="name" type="text" autoComplete="name" required />
        </label>
        <label className={styles.field}>
          Company
          <input className={styles.input} name="company" type="text" autoComplete="organization" required />
        </label>
        <label className={styles.field}>
          Email
          <input className={styles.input} name="email" type="email" autoComplete="email" required />
        </label>
        <label className={styles.field}>
          Phone
          <input className={styles.input} name="phone" type="tel" autoComplete="tel" />
        </label>
        <label className={`${styles.field} ${styles.fieldWide}`}>
          Level you&apos;re interested in
          <select className={styles.input} name="sponsorship_level" defaultValue="Other / Not Sure">
            {levels.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
            <option value="Other / Not Sure">Not sure yet</option>
          </select>
        </label>
        <label className={`${styles.field} ${styles.fieldWide}`}>
          Anything we should know? (optional)
          <textarea className={styles.input} name="message" maxLength={2000} />
        </label>
      </div>
      <div className={styles.buttons} style={{ marginTop: "1.5rem" }}>
        <button type="submit" className={styles.btnGold} disabled={submitting}>
          {submitting ? "Sending…" : "Send inquiry"}
        </button>
      </div>
    </form>
  );
}
