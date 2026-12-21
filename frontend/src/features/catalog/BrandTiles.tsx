import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion } from "motion/react";
import { getBrands } from "../../api/client";
import type { LogoBackground } from "../../api/types";
import { Link, useLocation } from "react-router";
import { catalogTexts as t } from "../../shared/messages";
import { useContentHeight } from "../../shared/useContentHeight";
import { useMediaQuery } from "../../shared/useMediaQuery";
import { brandHref, type BrandOption } from "./catalog";
import {
  BRAND_TILE_MEDIA,
  BRAND_TILE_ROWS,
  brandTileColumns,
  hasHiddenBrandTiles,
  isLogoColor,
  logoBackgroundsByKey,
  logosByKey,
  monogram,
  monogramStyle,
  visibleBrandTiles,
} from "./brandGrid";
import { brandOrderSeed, brandStatsByKey, orderBrands } from "./brandOrder";
import { recordBrandClick } from "../../shared/brandClicks";
import { AwardChip } from "../../shared/RewardBadge/AwardChip";
import { useBrandAwards, type AwardKind } from "../../shared/rewards";
import styles from "./BrandTiles.module.css";

const TITLE_ID = "brand-tiles-title";
/** The block's anchor: «Усі бренди →» of the search page links to /#brands. */
export const BRANDS_ANCHOR = "brands";
const LIST_ID = "brand-tiles-list";
const NO_LOGOS: ReadonlyMap<string, string> = new Map();
const NO_LOGO_BACKGROUNDS: ReadonlyMap<string, LogoBackground> = new Map();

/**
 * GET /api/brands: the logos and the popularity for the tile order; the tiles themselves come
 * from the feed.
 */
export const brandsQueryKey = ["brands"] as const;

/**
 * «Бренди» on the home page: a square tile per brand of the catalogue (brandOptions of
 * GET /api/feed, no logos: PublicCard has none). A tile opens the brand page /?brand=<key>.
 * CatalogPage renders it only on the clean home page (showBrandTiles).
 * Order: alphabetical while GET /api/brands loads or after its error; then a weighted shuffle
 * by popularity and newness (brandOrder.ts), the same for the whole visit (seed per tab).
 */
export function BrandTiles({
  options,
}: {
  options: readonly BrandOption[] | null;
}) {
  const columns = brandTileColumns({
    tablet: useMediaQuery(BRAND_TILE_MEDIA.tablet),
    desktop: useMediaQuery(BRAND_TILE_MEDIA.desktop),
    wide: useMediaQuery(BRAND_TILE_MEDIA.wide),
  });
  const [expanded, setExpanded] = useState(false);
  const { ref, height } = useContentHeight<HTMLUListElement>();
  const reduceMotion = useReducedMotion() ?? false;
  // Logos are an extra: while loading or on an error every tile keeps its monogram.
  const brands = useQuery({ queryKey: brandsQueryKey, queryFn: getBrands });
  const logos = brands.data ? logosByKey(brands.data) : NO_LOGOS;
  const logoBackgrounds = brands.data
    ? logoBackgroundsByKey(brands.data)
    : NO_LOGO_BACKGROUNDS;
  // One seed per visit: «Назад» from a brand page shows the tiles in the same places. The time
  // for the newcomer bonus is fixed with it, so a re-render never reshuffles.
  const [seed] = useState(() => brandOrderSeed());
  const [now] = useState(() => Date.now());
  const ordered = useMemo(
    () =>
      options !== null && brands.data
        ? orderBrands(options, brandStatsByKey(brands.data), seed, now)
        : options,
    [options, brands.data, seed, now],
  );

  // /#brands («Усі бренди →» on /search): once the tiles are in, the block goes to the top.
  const { hash } = useLocation();
  const sectionLoaded = ordered !== null;
  useEffect(() => {
    if (hash !== `#${BRANDS_ANCHOR}` || !sectionLoaded) return;
    document.getElementById(BRANDS_ANCHOR)?.scrollIntoView({ block: "start" });
  }, [hash, sectionLoaded]);

  return (
    <BrandTilesView
      options={ordered}
      logos={logos}
      logoBackgrounds={logoBackgrounds}
      columns={columns}
      expanded={expanded}
      onToggle={() => setExpanded((open) => !open)}
      listRef={ref}
      height={height}
      reduceMotion={reduceMotion}
    />
  );
}

interface BrandTilesViewProps {
  /** null while the catalogue is loading: skeleton tiles. */
  options: readonly BrandOption[] | null;
  /** Logo URL per brand key (GET /api/brands); a brand without one shows its monogram. */
  logos?: ReadonlyMap<string, string>;
  /** Background of the logo area per brand key ("dark" or "#rrggbb"); missing → white. */
  logoBackgrounds?: ReadonlyMap<string, LogoBackground>;
  columns: number;
  expanded: boolean;
  onToggle: () => void;
  listRef?: Ref<HTMLUListElement>;
  /** Measured height of the list; the wrapper animates to it. */
  height?: number | "auto";
  reduceMotion?: boolean;
}

/** Hook-free part of the block: heading, grid, «Усі бренди (N)» / «Згорнути». */
export function BrandTilesView({
  options,
  logos = NO_LOGOS,
  logoBackgrounds = NO_LOGO_BACKGROUNDS,
  columns,
  expanded,
  onToggle,
  listRef,
  height = "auto",
  reduceMotion = false,
}: BrandTilesViewProps) {
  const loading = options === null;
  const all = options ?? [];
  const shown = visibleBrandTiles(all, columns, expanded);
  const canExpand = hasHiddenBrandTiles(all, columns);

  return (
    <section
      id={BRANDS_ANCHOR}
      className={styles.section}
      aria-labelledby={TITLE_ID}
      aria-busy={loading || undefined}
    >
      <h2 id={TITLE_ID} className={styles.title}>
        {t.brandsTitle}
        {!loading && (
          <span className={styles.count}>{t.brandsCount(all.length)}</span>
        )}
      </h2>

      {loading ? (
        <>
          <p className={styles.visuallyHidden} role="status">
            {t.brandsLoading}
          </p>
          <div className={styles.grid} aria-hidden="true">
            {Array.from({ length: columns * BRAND_TILE_ROWS }, (_, index) => (
              <div key={index} className={styles.skeleton} />
            ))}
          </div>
        </>
      ) : (
        <motion.div
          className={styles.listBox}
          // Not animated until the list is measured: a change from "auto" makes motion measure
          // the page and put the scroll back where it was, which stops a scroll in progress
          // (the catalogue's scroll to «Усі товари», shared/resultsScroll.ts).
          animate={height === "auto" ? undefined : { height }}
          initial={false}
          transition={{ duration: reduceMotion ? 0 : 0.3, ease: "easeOut" }}
        >
          <ul
            ref={listRef}
            id={LIST_ID}
            className={`${styles.grid} ${styles.list}`}
          >
            {shown.map((option) => (
              <li key={option.key}>
                <BrandTile
                  option={option}
                  logoUrl={logos.get(option.key) ?? null}
                  logoBackground={logoBackgrounds.get(option.key) ?? "light"}
                />
              </li>
            ))}
          </ul>
        </motion.div>
      )}

      {canExpand && (
        <div className={styles.more}>
          <button
            type="button"
            className={styles.moreButton}
            aria-expanded={expanded}
            aria-controls={LIST_ID}
            onClick={onToggle}
          >
            {expanded ? t.brandsCollapse : t.brandsAll(all.length)}
          </button>
        </div>
      )}
    </section>
  );
}

interface BrandTileProps {
  option: BrandOption;
  /** From GET /api/brands; null → the monogram. */
  logoUrl?: string | null;
  /** From GET /api/brands: "dark" for a white logo. */
  logoBackground?: LogoBackground;
}

/**
 * One square tile. With a logo URL the square shows the logo; when there is none, or the image
 * fails to load, the coloured monogram (the logo is never required).
 */
export function BrandTile({
  option,
  logoUrl = null,
  logoBackground = "light",
}: BrandTileProps) {
  // The URL that failed: a new URL (fresh data) gets a new try.
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const nameRef = useRef<HTMLSpanElement>(null);
  const truncated = useIsTruncated(nameRef, option.label);
  const [award] = useBrandAwards(option.label);
  return (
    <BrandTileView
      option={option}
      award={award}
      logoUrl={logoUrl !== null && logoUrl !== failedUrl ? logoUrl : null}
      onLogoError={() => setFailedUrl(logoUrl)}
      logoBackground={logoBackground}
      nameRef={nameRef}
      truncated={truncated}
    />
  );
}

/**
 * Whether the one-line name is cut off with «…» (wider than its box). Measured after render
 * and again when the tile changes size; false on the server and until measured.
 */
function useIsTruncated(
  ref: { current: HTMLElement | null },
  text: string,
): boolean {
  const [truncated, setTruncated] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return;
    const measure = () =>
      setTruncated(element.scrollWidth > element.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, text]);
  return truncated;
}

interface BrandTileViewProps {
  option: BrandOption;
  /** The logo to show, or null for the monogram. */
  logoUrl: string | null;
  onLogoError: () => void;
  /** "dark": a white logo, shown on the dark background. Default "light". */
  logoBackground?: LogoBackground;
  /** The name's <span>, measured by BrandTile. */
  nameRef?: Ref<HTMLSpanElement>;
  /** The name is cut off: the full name is shown over this tile on hover and focus. */
  truncated?: boolean;
  /** ADR-0037: the brand's heaviest award, a small chip over the tile's corner. */
  award?: AwardKind;
}

/**
 * Hook-free markup of a tile: logo or monogram, the name on one line, the product count.
 *
 * No native `title`: the browser draws it next to the mouse pointer, not over the tile, so on the
 * grid it covered the neighbouring tile — and it only repeated the name shown under the logo.
 * Only a name cut off with «…» gets the full name, drawn inside this tile's own box (so it can't
 * cover another tile or leave the screen). Screen readers get the full name from aria-label.
 */
export function BrandTileView({
  option,
  logoUrl,
  onLogoError,
  logoBackground = "light",
  nameRef,
  truncated = false,
  award,
}: BrandTileViewProps) {
  return (
    <div className={styles.tileWrap}>
      <Link
        to={brandHref(option.key)}
        className={styles.tile}
        style={monogramStyle(option.key) as CSSProperties}
        aria-label={t.brandTileLabel(option.label, option.count)}
        // The brand page starts at its top, like «← Увесь каталог».
        onClick={() => {
          recordBrandClick(option.key);
          window.scrollTo({ top: 0 });
        }}
      >
        {logoUrl !== null ? (
          <span
            className={logoBoxClass(logoBackground)}
            style={logoBoxStyle(logoBackground)}
          >
            <img
              className={styles.logo}
              src={logoUrl}
              alt={t.brandLogoAlt(option.label)}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onError={onLogoError}
            />
          </span>
        ) : (
          <span className={styles.monogram} aria-hidden="true">
            {monogram(option.label)}
          </span>
        )}
        <span className={styles.caption} aria-hidden="true">
          <span ref={nameRef} className={styles.name}>
            {option.label}
          </span>
          <span className={styles.tileCount}>
            {t.brandTileCount(option.count)}
          </span>
        </span>
      </Link>
      {truncated && (
        <span className={styles.tooltip} aria-hidden="true">
          {option.label}
        </span>
      )}
      {/* Beside the link, not in it (a button inside a link is not allowed). */}
      {award !== undefined && (
        <span className={styles.award}>
          <AwardChip kind={award} size="sm" />
        </span>
      )}
    </div>
  );
}

/** White by default; "dark" for a white logo; a colour gets its own class and variable. */
function logoBoxClass(background: LogoBackground): string {
  const base = styles.logoBox ?? "";
  if (background === "dark") return `${base} ${styles.logoBoxDark ?? ""}`;
  if (isLogoColor(background)) return `${base} ${styles.logoBoxColor ?? ""}`;
  return base;
}

/** Only a checked `#rrggbb` ever reaches the inline style. */
function logoBoxStyle(background: LogoBackground): CSSProperties | undefined {
  return isLogoColor(background)
    ? ({ "--logo-box-bg": background } as CSSProperties)
    : undefined;
}
