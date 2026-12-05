import Image from "next/image";
import type { ReactNode } from "react";
import { SPONSOR_REASONS, SPONSOR_STATS } from "@/lib/sponsor-levels";
import styles from "./Sponsor.module.css";

/** Photo hero shared by the sponsor pages. */
export function SponsorHero({
  badge,
  title,
  children,
  actions,
}: {
  badge: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className={styles.hero}>
      <Image
        src="/images/2026-show/crowd-street.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        className={styles.heroImg}
      />
      <div className={styles.heroShade} aria-hidden="true" />
      <div className={styles.heroInner}>
        <p className={styles.badge}>{badge}</p>
        <h1 className={styles.heroTitle}>{title}</h1>
        {children && <p className={styles.heroText}>{children}</p>}
        {actions && <div className={styles.heroActions}>{actions}</div>}
      </div>
    </section>
  );
}

export function SponsorStats() {
  return (
    <section aria-label="The 2026 show by the numbers" className={styles.stats}>
      <div className={styles.statsInner}>
        {SPONSOR_STATS.map(([n, l]) => (
          <div key={l}>
            <span className={styles.statNum}>{n}</span>
            <span className={styles.statLabel}>{l}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export function SponsorReasons() {
  return (
    <ol className={styles.reasons}>
      {SPONSOR_REASONS.map(([title, text], i) => (
        <li key={title} className={styles.reason}>
          <span className={styles.reasonNum} aria-hidden="true">{i + 1}</span>
          <div>
            <h3 className={styles.reasonTitle}>{title}</h3>
            <p className={styles.reasonText}>{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
