import type { Metadata } from "next";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import LevelCards from "@/components/sponsor/LevelCards";
import { SponsorHero, SponsorReasons, SponsorStats } from "@/components/sponsor/SponsorParts";
import SponsorInquiryForm from "@/components/sponsor/SponsorInquiryForm";
import styles from "@/components/sponsor/Sponsor.module.css";
import { getCurrentEvent } from "@/lib/events";
import { rainDateLong, showDateLong } from "@/lib/showDates";
import { sponsorCommitBy } from "@/lib/sponsor-levels";
import { createServerClient } from "@/lib/supabase-server";

export const revalidate = 300;

export const metadata: Metadata = {
  title: "Sponsor the Show | Crystal Lake Cars & Caffeine",
  description:
    "Sponsor the Crystal Lake Cars & Caffeine Charity Car Show in Historic Downtown Crystal Lake. 100% of net proceeds go to the Crystal Lake Food Pantry.",
};

export default async function SponsorPage() {
  const supabase = createServerClient();
  const event = await getCurrentEvent(supabase).catch(() => null);
  const { data: tiers } = event
    ? await supabase
        .from("sponsorship_tiers")
        .select("id, name, price_cents, benefits")
        .eq("event_id", event.id)
        .eq("is_active", true)
        .order("display_order", { ascending: true })
    : { data: [] };

  const levels = (tiers ?? []).map((t) => ({ id: t.id, name: t.name, priceCents: t.price_cents, benefits: t.benefits }));
  const prices = levels.map((l) => l.priceCents / 100);
  const rainDate = event ? rainDateLong(event) : null;
  const range = prices.length ? `$${Math.min(...prices).toLocaleString()} to $${Math.max(...prices).toLocaleString()}` : null;

  return (
    <div className={styles.page}>
      <Header />

      <SponsorHero
        badge={event ? `${event.year} Sponsorships` : "Sponsorships"}
        title={event ? `Sponsor Crystal Lake’s ${event.year} Charity Car Show.` : "Sponsor the Charity Car Show."}
        actions={
          <>
            <a href="#levels" className={styles.btnGold} style={{ flex: "0 1 auto" }}>See the levels</a>
            <a href="#inquire" className={styles.btnOutline}>Get in touch</a>
          </>
        }
      >
        {event ? `${showDateLong(event)} in Historic Downtown Crystal Lake${rainDate ? ` (rain date ${rainDate})` : ""}. ` : ""}
        {range ? `Levels from ${range}. ` : ""}100% of net proceeds go to the Crystal Lake Food Pantry.
      </SponsorHero>

      <SponsorStats />

      <section className={styles.section}>
        <span className={styles.label}>Why sponsor</span>
        <h2 className={styles.title}>What your sponsorship does</h2>
        <p className={styles.lead}>
          Every May, Grant, Brink and Williams Streets fill with everything from Ferraris to hot rods, and thousands of
          neighbors come downtown to see them.
        </p>
        <SponsorReasons />
      </section>

      <section id="levels" className={styles.cream}>
        <div className={styles.section}>
          <div className={styles.split}>
            <div className={styles.splitMain}>
              <span className={styles.label}>{event ? `${event.year} levels` : "Levels"}</span>
              <h2 className={styles.title}>Pick the level that fits</h2>
              {levels.length ? (
                <LevelCards levels={levels} />
              ) : (
                <p className={styles.lead}>This year&apos;s levels are being finalized. Get in touch below and we&apos;ll send them over.</p>
              )}
            </div>
            <aside className={styles.splitSide} aria-label="Show details">
              <dl className={styles.facts} style={{ background: "var(--white)" }}>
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
              </dl>
            </aside>
          </div>
        </div>
      </section>

      <section id="inquire" className={`${styles.section} ${styles.narrow}`}>
        <span className={styles.label}>Get in touch</span>
        <h2 className={styles.title}>Reserve your spot</h2>
        <p className={styles.lead}>
          Tell us a little about your business and the level you&apos;re interested in. We&apos;ll reply with a personal
          link to confirm your level and pay by card or check.
        </p>
        <SponsorInquiryForm levels={levels.map((l) => l.name)} />
      </section>

      <Footer />
    </div>
  );
}
