import type { ReactNode } from "react";
import styles from "./SellPage.module.css";

/** A titled block of the pages for brands (/sell, /advertise); `id` is its anchor. */
export function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  const titleId = `section-${id}-title`;
  return (
    <section id={id} className={styles.section} aria-labelledby={titleId}>
      <h2 id={titleId}>{title}</h2>
      {children}
    </section>
  );
}
