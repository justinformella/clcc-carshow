"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useEffect } from "react";

type SponsorEntry = {
  company: string;
  sponsorship_level: string;
  logo_url: string | null;
  website: string | null;
};

type SponsorTier = {
  label: string;
  sponsors: SponsorEntry[];
  isPresenting: boolean;
};

export default function SponsorsSection() {
  const [tiers, setTiers] = useState<SponsorTier[]>([]);

  useEffect(() => {
    fetch("/api/sponsors/public")
      .then((res) => res.json())
      .then((data) => setTiers(data.tiers || []))
      .catch(() => {});
  }, []);

  return (
    <section className="sponsors" id="sponsors">
      <div className="section-inner">
        <div className="section-header">
          <span className="section-label">Our Partners</span>
          <h2 className="section-title">Event Sponsors</h2>
          <p className="section-subtitle">
            We are grateful to the businesses that make this event possible
          </p>
        </div>

        {tiers.map((tier) =>
          tier.isPresenting ? (
            <PresentingSponsorTier key={tier.label} tier={tier} />
          ) : (
            <StandardSponsorTier key={tier.label} tier={tier} />
          )
        )}

        {/* Why Sponsor */}
        <div className="sponsor-why">
          <h3 className="sponsor-why-heading">Why Sponsor?</h3>
          <p className="sponsor-why-text">
            Put your brand in front of thousands of engaged attendees in the
            heart of downtown Crystal Lake. Our sponsors get prominent logo
            placement, on-site signage, PA mentions, and a direct connection to
            the community&mdash;all while supporting the Crystal Lake Food Pantry.
          </p>
          <div className="sponsor-why-stats">
            <div className="sponsor-why-stat">
              <p className="sponsor-why-stat-number">6,000+</p>
              <p className="sponsor-why-stat-label">Attendees</p>
            </div>
            <div className="sponsor-why-stat">
              <p className="sponsor-why-stat-number">200+</p>
              <p className="sponsor-why-stat-label">Show Vehicles</p>
            </div>
            <div className="sponsor-why-stat">
              <p className="sponsor-why-stat-number">3</p>
              <p className="sponsor-why-stat-label">City Blocks</p>
            </div>
            <div className="sponsor-why-stat">
              <p className="sponsor-why-stat-number">4th</p>
              <p className="sponsor-why-stat-label">Annual Event</p>
            </div>
          </div>
        </div>

        <div className="sponsor-cta">
          <h3>Become a Sponsor</h3>
          <p>
            Put your business in front of thousands of car fans in downtown
            Crystal Lake. 100% of net proceeds go to the Crystal Lake Food Pantry.
          </p>
          <Link href="/sponsor" className="hero-cta" style={{ marginTop: "1rem" }}>
            See sponsorship levels
          </Link>
        </div>
      </div>
    </section>
  );
}

function SponsorImage({ src, alt, maxHeight, maxWidth }: { src: string; alt: string; maxHeight: number; maxWidth: number }) {
  return (
    <Image
      src={src}
      alt={alt}
      width={maxWidth}
      height={maxHeight}
      style={{ maxHeight: `${maxHeight}px`, maxWidth: `${maxWidth}px`, width: "auto", height: "auto", objectFit: "contain" }}
      unoptimized={src.includes("google.com/s2/favicons")}
    />
  );
}

function getLogoSrc(sponsor: SponsorEntry): string | null {
  if (sponsor.logo_url) return sponsor.logo_url;
  if (sponsor.website) {
    const domain = sponsor.website.replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    return `https://www.google.com/s2/favicons?domain=${domain}&sz=128`;
  }
  return null;
}

function SponsorLink({ sponsor, children }: { sponsor: SponsorEntry; children: React.ReactNode }) {
  if (sponsor.website) {
    return (
      <a
        href={sponsor.website.startsWith("http") ? sponsor.website : `https://${sponsor.website}`}
        target="_blank"
        rel="noopener noreferrer"
        style={{ textDecoration: "none", color: "inherit" }}
      >
        {children}
      </a>
    );
  }
  return <>{children}</>;
}

/* ─── Presenting Sponsor: Hero-level treatment ─── */
function PresentingSponsorTier({ tier }: { tier: SponsorTier }) {
  return (
    <div style={{ marginBottom: "4rem" }}>
      <p className="sponsor-tier-label" style={{ color: "var(--gold)" }}>
        Presented by
      </p>
      {tier.sponsors.map((s) => {
        const logoSrc = getLogoSrc(s);
        return (
          <SponsorLink key={s.company} sponsor={s}>
            <div
              className="sponsor-presenting-card"
              style={{
                background: "var(--white)",
                border: "2px solid var(--gold)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                maxWidth: "600px",
                margin: "0 auto",
                position: "relative",
                transition: "transform 0.3s ease, box-shadow 0.3s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateY(-4px)";
                e.currentTarget.style.boxShadow = "0 16px 48px rgba(201,168,76,0.15)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
                e.currentTarget.style.boxShadow = "none";
              }}
            >
              {/* Gold corner accents */}
              <div style={{ position: "absolute", top: "-2px", left: "-2px", width: "24px", height: "24px", borderTop: "3px solid var(--gold)", borderLeft: "3px solid var(--gold)" }} />
              <div style={{ position: "absolute", top: "-2px", right: "-2px", width: "24px", height: "24px", borderTop: "3px solid var(--gold)", borderRight: "3px solid var(--gold)" }} />
              <div style={{ position: "absolute", bottom: "-2px", left: "-2px", width: "24px", height: "24px", borderBottom: "3px solid var(--gold)", borderLeft: "3px solid var(--gold)" }} />
              <div style={{ position: "absolute", bottom: "-2px", right: "-2px", width: "24px", height: "24px", borderBottom: "3px solid var(--gold)", borderRight: "3px solid var(--gold)" }} />

              {logoSrc && (
                <SponsorImage src={logoSrc} alt={s.company} maxHeight={120} maxWidth={320} />
              )}
            </div>
          </SponsorLink>
        );
      })}
    </div>
  );
}

/* ─── Standard tiers: Premier, Gold, Community ─── */
function StandardSponsorTier({ tier }: { tier: SponsorTier }) {
  return (
    <div className="sponsor-tier-row">
      <p className="sponsor-tier-label">{tier.label}</p>
      <div className="sponsor-tier-grid">
        {tier.sponsors.map((s) => {
          const logoSrc = getLogoSrc(s);
          return (
            <SponsorLink key={s.company} sponsor={s}>
              <div
                className="sponsor-card"
                style={{ cursor: s.website ? "pointer" : "default" }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = "translateY(-4px)";
                  e.currentTarget.style.boxShadow = "0 12px 36px rgba(0,0,0,0.08)";
                  e.currentTarget.style.borderColor = "var(--gold)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = "translateY(0)";
                  e.currentTarget.style.boxShadow = "none";
                  e.currentTarget.style.borderColor = "rgba(0,0,0,0.08)";
                }}
              >
                {logoSrc && (
                  <SponsorImage src={logoSrc} alt={s.company} maxHeight={80} maxWidth={240} />
                )}
              </div>
            </SponsorLink>
          );
        })}
      </div>
    </div>
  );
}
