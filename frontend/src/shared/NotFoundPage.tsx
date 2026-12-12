import { Link } from "react-router";
import { commonTexts } from "./messages";
import styles from "./NotFoundPage.module.css";

export function NotFoundPage() {
  return (
    <section className={styles.page}>
      <h1 className={styles.title}>{commonTexts.notFoundTitle}</h1>
      <Link className={styles.homeLink} to="/">
        {commonTexts.toHome}
      </Link>
    </section>
  );
}
