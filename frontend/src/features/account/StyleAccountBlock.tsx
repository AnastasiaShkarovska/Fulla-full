import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { getBrands } from "../../api/client";
import type { StylePreferences } from "../../api/types";
import { COLOR_SWATCHES, isColorKey } from "../../shared/colors";
import { PencilIcon } from "../../shared/icons";
import { colorLabels, styleTexts as t } from "../../shared/messages";
import {
  choiceCount,
  useStylePreferences,
} from "../../shared/style/stylePreferences";
import { dismissStyleOffer } from "../../shared/style/offerDismissal";
import { brandsQueryKey } from "../catalog/BrandTiles";
import styles from "./AccountPage.module.css";

/** How many brand names the card names before «+N». */
export const STYLE_CARD_BRANDS = 3;

/** «Твій стиль» on /account: the chosen brands, colours and sizes, or a hint to set them up. */
export function StyleAccountBlock() {
  const prefs = useStylePreferences();
  // The same list as /account/style (GET /api/brands, one cached query): a key → its name.
  const brands = useQuery({ queryKey: brandsQueryKey, queryFn: getBrands });
  const names = new Map(
    (brands.data ?? []).map((brand) => [brand.key, brand.name]),
  );
  return (
    <StyleAccountView
      prefs={prefs}
      brandName={(key) => names.get(key) ?? key}
    />
  );
}

/** «Lviv, Gunia, Cher'17 +2»: up to STYLE_CARD_BRANDS names, then how many more. */
export function brandsSummary(names: readonly string[]): string {
  const shown = names.slice(0, STYLE_CARD_BRANDS).join(", ");
  const more = names.length - STYLE_CARD_BRANDS;
  return more > 0 ? `${shown} +${more}` : shown;
}

/** The chosen sizes, tops then bottoms, each once («M» chosen for both shows once). */
export function chosenSizes(prefs: StylePreferences): string[] {
  return [...new Set([...prefs.topSizes, ...prefs.bottomSizes])];
}

/**
 * Hook-free markup of the card (rendered by the tests without a DOM): «Твій стиль» with
 * «✎ Налаштувати» in its head, like «Особисті дані»; nothing chosen yet → the hint and
 * «Налаштувати стиль →»; else the chosen brands, colours (swatches) and sizes (chips).
 */
export function StyleAccountView({
  prefs,
  brandName = (key) => key,
}: {
  prefs: StylePreferences;
  brandName?: (key: string) => string;
}) {
  const empty = choiceCount(prefs) === 0;
  const colors = prefs.colors.filter(isColorKey);
  const sizes = chosenSizes(prefs);
  return (
    <section
      className={`${styles.favorites} ${styles.styleCard}`}
      aria-labelledby="account-style"
    >
      <div className={styles.cardHead}>
        <h2 id="account-style" className={styles.favoritesTitle}>
          {t.accountTitle}
        </h2>
        <Link
          to="/account/style"
          className={styles.editLink}
          onClick={dismissStyleOffer}
        >
          <PencilIcon className={styles.editIcon} />
          <span>{t.configure}</span>
        </Link>
      </div>
      {empty ? (
        <>
          <p className={styles.count}>{t.accountHintEmpty}</p>
          <Link
            to="/account/style"
            className={styles.cardLink}
            onClick={dismissStyleOffer}
          >
            {t.configureStyle}
            <span aria-hidden="true"> →</span>
          </Link>
        </>
      ) : (
        <dl className={`${styles.personal} ${styles.styleChosen}`}>
          <div className={styles.wide}>
            <dt>{t.accountBrands}</dt>
            <dd className={prefs.brands.length === 0 ? styles.notSet : ""}>
              {prefs.brands.length === 0
                ? t.accountNotChosen
                : brandsSummary(prefs.brands.map(brandName))}
            </dd>
          </div>
          <div>
            <dt>{t.accountColors}</dt>
            <dd className={colors.length === 0 ? styles.notSet : ""}>
              {colors.length === 0 ? (
                t.accountNotChosen
              ) : (
                <ul className={styles.styleSwatches}>
                  {colors.map((key) => (
                    <li
                      key={key}
                      className={styles.styleSwatch}
                      style={{ background: COLOR_SWATCHES[key] }}
                      title={colorLabels[key]}
                    >
                      <span className={styles.visuallyHidden}>
                        {colorLabels[key]}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
          <div>
            <dt>{t.accountSizes}</dt>
            <dd className={sizes.length === 0 ? styles.notSet : ""}>
              {sizes.length === 0 ? (
                t.accountNotChosen
              ) : (
                <ul className={styles.styleSizes}>
                  {sizes.map((size) => (
                    <li key={size} className={styles.styleSize}>
                      {size}
                    </li>
                  ))}
                </ul>
              )}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
