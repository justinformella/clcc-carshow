"use client";

import { LEVELS_FOOTNOTE, TIER_DETAILS, tierBenefits } from "@/lib/sponsor-levels";
import styles from "./Sponsor.module.css";

export type LevelOption = {
  id: string;
  name: string;
  priceCents: number;
  /** Admin-edited benefits text from sponsorship_tiers, if any. */
  benefits?: string | null;
};

const dollars = (cents: number) => `$${(cents / 100).toLocaleString("en-US")}`;

/**
 * This year's sponsorship levels, highest first. The top level is drawn dark.
 * Pass `onSelect` to make them a radio group (payment page); omit it for a
 * read-only list (public page).
 */
export default function LevelCards({
  levels,
  selected,
  onSelect,
  tagFor,
  priceFor,
  name = "level",
}: {
  levels: LevelOption[];
  selected?: string;
  onSelect?: (name: string) => void;
  /** Extra labels per level, e.g. "Your level in 2026" or "Upgrade". */
  tagFor?: (level: LevelOption) => string[];
  /** Override the shown price for a level (custom sponsor amounts). */
  priceFor?: (level: LevelOption) => number;
  name?: string;
}) {
  const sorted = [...levels].sort((a, b) => b.priceCents - a.priceCents);

  return (
    <div className={styles.levels} role={onSelect ? "radiogroup" : undefined} aria-label={onSelect ? "Sponsorship level" : undefined}>
      {sorted.map((level, i) => {
        const featured = i === 0 && sorted.length > 1;
        const isSelected = selected === level.name;
        const tags = [...(TIER_DETAILS[level.name]?.note ? [TIER_DETAILS[level.name].note!] : []), ...(tagFor?.(level) ?? [])];
        const benefits = tierBenefits(level.name, level.benefits);
        const cls = [
          styles.level,
          featured ? styles.levelFeatured : "",
          onSelect ? styles.levelSelectable : "",
          onSelect && isSelected ? styles.levelSelected : "",
        ].join(" ");

        const body = (
          <>
            <div className={styles.levelHead}>
              {onSelect && <span className={styles.radioDot} aria-hidden="true" />}
              <span className={styles.levelName}>{level.name}</span>
              <span className={styles.levelPrice}>{dollars(priceFor ? priceFor(level) : level.priceCents)}</span>
            </div>
            {tags.length > 0 && (
              <p className={styles.levelTags}>
                {tags.map((t) => (
                  <span key={t} className={styles.tag}>{t}</span>
                ))}
              </p>
            )}
            {benefits && <p className={styles.levelBenefits}>{benefits}</p>}
          </>
        );

        if (!onSelect) {
          return (
            <div key={level.id} className={cls}>
              {body}
            </div>
          );
        }
        return (
          <label key={level.id} className={cls}>
            <input
              type="radio"
              name={name}
              value={level.name}
              checked={isSelected}
              onChange={() => onSelect(level.name)}
              className={styles.levelRadio}
            />
            {body}
          </label>
        );
      })}
      <p className={styles.note} style={{ margin: "0.35rem 0 0" }}>{LEVELS_FOOTNOTE}</p>
    </div>
  );
}
