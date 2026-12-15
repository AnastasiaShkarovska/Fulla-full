import { QueryClientContext, useQuery } from "@tanstack/react-query";
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { Link } from "react-router";
import { OPEN_CATALOG_EVENT } from "../catalogMenu";
import type {
  BrandSummary,
  CatalogCounts,
  FeedCard,
  ProductCategory,
  SectionCategories,
} from "../../api/types";
import {
  getBrands,
  getCatalogCounts,
  getFeedCategories,
} from "../../api/client";
import {
  BRANDS_ANCHOR,
  brandsQueryKey,
} from "../../features/catalog/BrandTiles";
import { brandHref } from "../../features/catalog/catalog";
import { isSafeImageUrl } from "../../features/catalog/brandGrid";
import { fitsTheme } from "../../features/feed/feedCollections";
import type { CollectionTheme, Season } from "../../features/feed/feedRules";
import { seasonOf } from "../../features/feed/season";
import { COLOR_SWATCHES } from "../colors";
import { useFeed } from "../feedQuery";
import { rememberedSection, useSectionChoice, type Section } from "../genders";
import {
  CatalogHangerIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  DressIcon,
  GridIcon,
  HangerIcon,
  PercentIcon,
  SeasonIcon,
  ShirtIcon,
  SparkleIcon,
  SwipeIcon,
  TagIcon,
} from "../icons";
import {
  catalogMenuTexts as t,
  colorLabels,
  discountTexts,
  feedRankingTexts,
} from "../messages";
import { lockPageScroll } from "../modalControl";
import { RESULTS_SCROLL_STATE } from "../resultsScroll";
import { SALES_PATH, useSalesCount } from "../salesSummary";
import { useMediaQuery } from "../useMediaQuery";
import {
  CATALOG_SECTIONS,
  DESKTOP_QUERY,
  LOOK_THEMES,
  MENU_COLORS,
  POPULAR,
  categoriesHref,
  closeOn,
  colorHref,
  countsOf,
  hoverIntent,
  itemHref,
  lookHref,
  presentCategories,
  seasonCategories,
  sectionAfterKey,
  shownGroups,
  shownPopular,
  swipeHref,
  totalOf,
  type CatalogItem,
  type CatalogSection,
} from "./catalogMenuRules";
import styles from "./CatalogMenu.module.css";

/** At most this many logos under «Бренди» (the most products first); the rest on the home page. */
const MAX_BRANDS = 20;

export const catalogCountsKey = ["catalog-counts"] as const;
export const feedCategoriesKey = ["feed-categories"] as const;

/** What the menu shows; every part is null while it loads. */
export interface CatalogMenuData {
  categories: SectionCategories | null;
  /** undefined while loading or after an error: the lists come without numbers. */
  counts?: CatalogCounts;
  failed?: boolean;
  brands?: readonly BrandSummary[] | null;
  /** The photo of each look (its first fitting thing), by theme key. */
  lookPhotos?: Readonly<Record<string, string>>;
}

/**
 * «⊞ КАТАЛОГ» in the buyer header (left, opposite the icons). From 1024px a panel across the
 * whole window under the header (sections | «Популярне» | categories | «Свайпати» + colours)
 * over a darkened page; under 1024px a full-screen dialog in two levels (the sections, then one
 * section). Esc, a click outside and ✕ close it and give the focus back to the button; any link
 * closes it too. Only an open menu asks the server for anything.
 */
export function CatalogMenu({ pathname }: { pathname: string }) {
  // Open only on the page where it was opened, so navigating closes it.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const remembered = rememberedSection(useSectionChoice());
  const [section, setSection] = useState<CatalogSection>(remembered ?? "women");
  // The phone's second level (one section) is open.
  const [level2, setLevel2] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [hover] = useState(() => hoverIntent<CatalogSection>(setSection));
  const season = seasonOf(new Date());

  const close = useCallback(
    (focusButton: boolean) => {
      hover.cancel();
      setOpenPath(null);
      setLevel2(false);
      if (focusButton) buttonRef.current?.focus();
    },
    [hover],
  );

  useEffect(() => hover.cancel, [hover]);

  // «⊞ Каталог» in the side menu (shared/SideMenu, shared/catalogMenu.ts) opens this menu.
  useEffect(() => {
    function onRequest(event: Event) {
      event.preventDefault();
      setOpenPath(pathname);
    }
    window.addEventListener(OPEN_CATALOG_EVENT, onRequest);
    return () => window.removeEventListener(OPEN_CATALOG_EVENT, onRequest);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function act(how: "focus" | "quiet" | null) {
      if (how !== null) close(how === "focus");
    }
    function onKeyDown(event: KeyboardEvent) {
      act(closeOn({ kind: "key", key: event.key }));
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      act(
        closeOn({
          kind: "pointer",
          inside:
            panelRef.current?.contains(target) === true ||
            buttonRef.current?.contains(target) === true,
        }),
      );
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, close]);

  // The phone's full screen: the page under it stays still, the focus goes in.
  useEffect(() => {
    if (!open || desktop) return;
    const unlock = lockPageScroll(document.body);
    panelRef.current?.querySelector<HTMLElement>("button, a")?.focus();
    return unlock;
  }, [open, desktop]);

  const view: CatalogMenuViewProps = {
    open,
    desktop,
    section,
    level2,
    season,
    buttonRef,
    panelRef,
    onToggle: () => (open ? close(true) : setOpenPath(pathname)),
    onClose: () => close(true),
    onChoose: () => close(false),
    onSection: (next) => {
      hover.cancel();
      setSection(next);
      setLevel2(true);
    },
    onHoverSection: hover.enter,
    onHoverEnd: hover.cancel,
    onBack: () => setLevel2(false),
  };
  // Only an open menu reads anything (and only inside the app's QueryClientProvider: the
  // header's static renders in tests have none).
  const hasClient = useContext(QueryClientContext) !== undefined;
  return open && hasClient ? (
    <LoadedCatalogMenu {...view} />
  ) : (
    <CatalogMenuView {...view} />
  );
}

/** The open menu with its data: categories, counters, brands and the looks' photos. */
function LoadedCatalogMenu(props: CatalogMenuViewProps) {
  const { section } = props;
  const categories = useQuery({
    queryKey: feedCategoriesKey,
    queryFn: getFeedCategories,
    staleTime: 5 * 60_000,
  });
  const counts = useQuery({
    queryKey: catalogCountsKey,
    queryFn: getCatalogCounts,
    staleTime: 5 * 60_000,
  });
  const brands = useQuery({
    queryKey: brandsQueryKey,
    queryFn: getBrands,
    enabled: section === "brands",
  });
  // «Акції» in the left column only while some card is on a brand's sale.
  const salesCount = useSalesCount();
  const showLooks = section === "looks";
  const feed = useFeed({ enabled: showLooks });
  const lookPhotos = useMemo(
    () => (showLooks ? photosOfLooks(feed.data?.items ?? []) : {}),
    [showLooks, feed.data],
  );
  return (
    <CatalogMenuView
      {...props}
      salesCount={salesCount}
      data={{
        categories: categories.data ?? null,
        counts: counts.data,
        failed: categories.isError,
        brands: brands.data ?? null,
        lookPhotos,
      }}
    />
  );
}

/** The photo of each look: the first thing of the catalogue that fits its theme. */
export function photosOfLooks(
  items: readonly FeedCard[],
): Record<string, string> {
  const photos: Record<string, string> = {};
  for (const theme of LOOK_THEMES) {
    const found = items.find(
      (item) => item.photoUrl !== "" && fitsTheme(item, theme),
    );
    if (found !== undefined) photos[theme.key] = found.photoUrl;
  }
  return photos;
}

/* ---------- The markup (no hooks but useId: rendered by the tests without a DOM) ---------- */

export interface CatalogMenuViewProps {
  open: boolean;
  /** ≥ 1024px: the wide panel; else the phone's full-screen dialog. */
  desktop: boolean;
  section: CatalogSection;
  /** Phone: the section's own screen (level 2) instead of the list of sections. */
  level2?: boolean;
  season: Season;
  data?: CatalogMenuData;
  buttonRef?: Ref<HTMLButtonElement>;
  panelRef?: Ref<HTMLDivElement>;
  onToggle?: () => void;
  /** ✕, the darkened page: close and focus the button. */
  onClose?: () => void;
  /** A link was chosen: the menu closes. */
  onChoose?: () => void;
  /** A click (or Enter) on a section; on a phone it opens its screen. */
  onSection?: (section: CatalogSection) => void;
  /** The mouse rests on a section (the container waits HOVER_DELAY_MS). */
  onHoverSection?: (section: CatalogSection) => void;
  onHoverEnd?: () => void;
  onBack?: () => void;
  /** Cards on a brand's sale now: «Акції» under the sections when > 0. */
  salesCount?: number;
}

const NOOP = () => undefined;

export function CatalogMenuView({
  open,
  desktop,
  section,
  level2 = false,
  season,
  data = { categories: null },
  buttonRef,
  panelRef,
  onToggle = NOOP,
  onClose = NOOP,
  onChoose = NOOP,
  onSection = NOOP,
  onHoverSection = NOOP,
  onHoverEnd = NOOP,
  onBack = NOOP,
  salesCount = 0,
}: CatalogMenuViewProps) {
  const panelId = useId();
  const titleId = `${panelId}-title`;
  const contentId = `${panelId}-content`;
  const label = sectionLabel(section, season);
  const content = (
    <SectionContent
      section={section}
      season={season}
      data={data}
      layout={desktop ? "desktop" : "mobile"}
      onChoose={onChoose}
    />
  );
  return (
    <div className={styles.menu}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={open ? t.close : t.open}
        onClick={onToggle}
      >
        {/* ⊞ on a phone / tablet, the hanger on a laptop (CSS picks one); ✕ while open. */}
        <span className={styles.triggerIcon} aria-hidden="true">
          {open ? (
            <CloseIcon />
          ) : (
            <>
              <GridIcon className={styles.gridIcon} />
              <CatalogHangerIcon className={styles.hangerIcon} />
            </>
          )}
        </span>
        <span className={styles.triggerText}>{t.trigger}</span>
      </button>

      {open && desktop && (
        <>
          <div
            className={styles.backdrop}
            data-catalog-backdrop=""
            aria-hidden="true"
            onClick={onClose}
          />
          <nav
            ref={panelRef}
            id={panelId}
            className={styles.panel}
            aria-label={t.title}
            data-catalog-panel="desktop"
          >
            <div className={styles.inner}>
              <SectionList
                section={section}
                season={season}
                contentId={contentId}
                onSection={onSection}
                onHoverSection={onHoverSection}
                onHoverEnd={onHoverEnd}
                salesCount={salesCount}
                onChoose={onChoose}
              />
              <div
                id={contentId}
                className={styles.content}
                role="region"
                aria-label={label}
                data-section={section}
              >
                {content}
              </div>
            </div>
          </nav>
        </>
      )}

      {open && !desktop && (
        <div
          ref={panelRef}
          id={panelId}
          className={styles.sheet}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          data-catalog-panel="mobile"
          data-level={level2 ? 2 : 1}
        >
          <div className={styles.sheetHead}>
            {level2 && (
              <button
                type="button"
                className={styles.back}
                aria-label={t.backLabel}
                onClick={onBack}
              >
                <ChevronLeftIcon aria-hidden="true" />
                <span>{t.back}</span>
              </button>
            )}
            <h2 id={titleId} className={styles.sheetTitle}>
              {level2 ? label : t.title}
            </h2>
            <button
              type="button"
              className={styles.close}
              aria-label={t.close}
              onClick={onClose}
            >
              <CloseIcon aria-hidden="true" />
            </button>
          </div>
          <div className={styles.sheetBody}>
            {level2 ? (
              <div data-section={section}>{content}</div>
            ) : (
              <SectionList
                section={null}
                season={season}
                onSection={onSection}
                salesCount={salesCount}
                onChoose={onChoose}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function sectionLabel(section: CatalogSection, season: Season): string {
  return section === "season"
    ? t.sections.season(t.seasons[season])
    : t.sections[section];
}

function SectionIcon({ section }: { section: CatalogSection }) {
  switch (section) {
    case "women":
      return <DressIcon />;
    case "men":
      return <ShirtIcon />;
    case "brands":
      return <TagIcon />;
    case "looks":
      return <HangerIcon />;
    case "new":
      return <SparkleIcon />;
    case "season":
      return <SeasonIcon />;
  }
}

interface SectionListProps {
  /** The active section (laptop); null on the phone's first level. */
  section: CatalogSection | null;
  season: Season;
  contentId?: string;
  onSection: (section: CatalogSection) => void;
  onHoverSection?: (section: CatalogSection) => void;
  onHoverEnd?: () => void;
  /** «Акції» (a link to /sales) after the sections when > 0. */
  salesCount?: number;
  onChoose?: () => void;
}

/**
 * The sections, a list of buttons in a white card (the /account menu). Laptop: the active one
 * is dark and bolder (aria-current), no fill;
 * ↑ / ↓ move between them (and choose), → goes into the content.
 */
function SectionList({
  section,
  season,
  contentId,
  onSection,
  onHoverSection = NOOP,
  onHoverEnd = NOOP,
  salesCount = 0,
  onChoose = NOOP,
}: SectionListProps) {
  function onKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    const current = event.currentTarget.dataset.section as CatalogSection;
    if (event.key === "ArrowRight" && contentId !== undefined) {
      const first = document
        .getElementById(contentId)
        ?.querySelector<HTMLElement>("a, button, summary");
      if (first) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    const next = sectionAfterKey(current, event.key);
    if (next === null) return;
    event.preventDefault();
    onSection(next);
    event.currentTarget
      .closest("ul")
      ?.querySelector<HTMLElement>(`[data-section="${next}"]`)
      ?.focus();
  }
  return (
    <ul className={styles.sections} aria-label={t.sectionsLabel}>
      {CATALOG_SECTIONS.map((key) => {
        const active = key === section;
        return (
          <li key={key}>
            <button
              type="button"
              className={styles.sectionButton}
              data-section={key}
              aria-current={active ? "true" : undefined}
              aria-controls={active ? contentId : undefined}
              onClick={() => onSection(key)}
              onKeyDown={onKeyDown}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") onHoverSection(key);
              }}
              onPointerLeave={onHoverEnd}
            >
              <span className={styles.sectionIcon} aria-hidden="true">
                <SectionIcon section={key} />
              </span>
              <span className={styles.sectionText}>
                {sectionLabel(key, season)}
              </span>
              <span className={styles.sectionArrow} aria-hidden="true">
                <ChevronRightIcon />
              </span>
            </button>
          </li>
        );
      })}
      {salesCount > 0 && (
        <li>
          <MenuLink
            to={SALES_PATH}
            onChoose={onChoose}
            className={styles.sectionButton}
            data-sales-link=""
          >
            <span className={styles.sectionIcon} aria-hidden="true">
              <PercentIcon />
            </span>
            <span className={styles.sectionText}>
              {discountTexts.menuSales}
            </span>
          </MenuLink>
        </li>
      )}
    </ul>
  );
}

interface ContentProps {
  section: CatalogSection;
  season: Season;
  data: CatalogMenuData;
  layout: "desktop" | "mobile";
  onChoose: () => void;
}

function SectionContent({
  section,
  season,
  data,
  layout,
  onChoose,
}: ContentProps) {
  if (section === "brands") {
    return <Brands brands={data.brands ?? null} onChoose={onChoose} />;
  }
  if (section === "looks") {
    return <Looks photos={data.lookPhotos ?? {}} onChoose={onChoose} />;
  }
  if (data.categories === null) {
    return (
      <p className={styles.status} role="status">
        {data.failed ? t.error : t.loading}
      </p>
    );
  }
  const gender: Section | null =
    section === "women" || section === "men" ? section : null;
  const present = presentCategories(data.categories, gender);
  const counts = countsOf(data.counts, gender);
  const newest = section === "new";
  const only = section === "season" ? seasonCategories(season) : null;
  const groups = shownGroups(present, counts, only);
  const popular =
    gender !== null
      ? shownPopular(gender, present)
      : newest
        ? newPopular(present)
        : [];
  const swipe =
    gender !== null
      ? {
          label: t.swipe[gender],
          href: swipeHref(gender),
          count: totalOf(counts),
        }
      : newest
        ? {
            label: t.swipe.new,
            href: swipeHref(null, [], { newest: true }),
            count: null,
          }
        : {
            label: t.swipe.season,
            href: swipeHref(null, only ?? []),
            count: totalOf(counts, only),
          };
  if (groups.length === 0) {
    return <p className={styles.status}>{t.empty}</p>;
  }
  const swipeTile = (
    <MenuLink
      to={swipe.href}
      className={styles.swipeTile}
      data-swipe=""
      onChoose={onChoose}
    >
      <span className={styles.swipeIcon} aria-hidden="true">
        {/* The header's «Свайпати» icon; white: the pill's text colour (currentColor). */}
        <SwipeIcon />
      </span>
      <span className={styles.swipeTitle}>{swipe.label}</span>
      {swipe.count !== null && (
        <>
          {/* The pill shows the number; a screen reader hears «932 речі». */}
          <span className={styles.swipeCount} aria-hidden="true">
            {swipe.count}
          </span>
          <span className={styles.visuallyHidden}>
            {" "}
            {t.swipeCount(swipe.count)}
          </span>
        </>
      )}
    </MenuLink>
  );
  return (
    <div className={styles.sectionGrid} data-layout={layout}>
      {/* The top row: the cherry «Свайпати …» first, «Популярне» beside it (under it when
          there is no room). */}
      <div className={styles.top} data-top="">
        {swipeTile}
        {popular.length > 0 && (
          <div className={styles.popular}>
            <h3 className={styles.blockTitle}>{t.popular}</h3>
            <ul className={styles.popularList} data-popular="">
              {popular.map((item) => (
                <li key={item.key}>
                  <MenuLink
                    to={itemHref(item, { section: gender, newest })}
                    className={styles.popularLink}
                    onChoose={onChoose}
                  >
                    {t.items[item.key]}
                  </MenuLink>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {/* The groups' cards and «Колір» in one grid. */}
      <div className={styles.groups} data-groups="">
        {groups.map(({ group, categories, items, count }) => {
          const title = t.groups[group.key as keyof typeof t.groups];
          const heading = (
            <>
              <span>{title}</span>
              {count !== null && (
                <span className={styles.count}> {t.groupCount(count)}</span>
              )}
            </>
          );
          const list = (
            <ul className={styles.itemList}>
              {items.map((item) => (
                <li key={`${item.category}-${item.key}`}>
                  <MenuLink
                    to={itemHref(item, { section: gender, newest })}
                    className={styles.itemLink}
                    data-item={item.key}
                    onChoose={onChoose}
                  >
                    {t.items[item.key]}
                  </MenuLink>
                </li>
              ))}
            </ul>
          );
          // «Переглянути все →» on the right of the card's title row.
          const groupLink = (
            <MenuLink
              to={categoriesHref(categories, { section: gender, newest })}
              className={styles.groupLink}
              data-group={group.key}
              aria-label={
                count === null
                  ? t.groupAllLabel(title)
                  : t.groupCountLabel(title, count)
              }
              onChoose={onChoose}
            >
              {t.groupAll}
            </MenuLink>
          );
          return layout === "desktop" ? (
            <div key={group.key} className={styles.group}>
              <div className={styles.groupHead}>
                <h3 className={styles.groupTitle}>{heading}</h3>
                {groupLink}
              </div>
              {list}
            </div>
          ) : (
            // Phone: a card with an accordion; the group's own link first, on the right (a
            // link can't sit inside <summary>, the accordion's button).
            <details key={group.key} className={styles.accordion}>
              <summary className={styles.summary} data-summary={group.key}>
                {heading}
              </summary>
              <div className={styles.accordionBody}>
                <p className={styles.accordionAll}>{groupLink}</p>
                {list}
              </div>
            </details>
          );
        })}
        {gender !== null && (
          <div className={styles.colors}>
            <h3 className={styles.blockTitle}>{t.color}</h3>
            <ul className={styles.colorList}>
              {MENU_COLORS.map((color) => (
                <li key={color}>
                  <MenuLink
                    to={colorHref(color, gender)}
                    className={styles.colorDot}
                    data-color={color}
                    aria-label={t.colorLabel(colorLabels[color])}
                    title={colorLabels[color]}
                    style={{ background: COLOR_SWATCHES[color] }}
                    onChoose={onChoose}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/** «Новинки»: the quick searches of both sections, once each. */
function newPopular(present: ReadonlySet<ProductCategory>): CatalogItem[] {
  const seen = new Set<string>();
  return [...POPULAR.women, ...POPULAR.men]
    .filter((item) => present.has(item.category))
    .filter((item) => !seen.has(item.key) && seen.add(item.key))
    .slice(0, 8);
}

function Brands({
  brands,
  onChoose,
}: {
  brands: readonly BrandSummary[] | null;
  onChoose: () => void;
}) {
  if (brands === null) {
    return (
      <p className={styles.status} role="status">
        {t.loading}
      </p>
    );
  }
  const top = [...brands]
    .filter((brand) => brand.productCount > 0)
    .sort((a, b) => b.productCount - a.productCount)
    .slice(0, MAX_BRANDS);
  return (
    <div className={styles.brands}>
      <ul className={styles.brandGrid}>
        {top.map((brand) => {
          const logo =
            brand.logoUrl !== null && isSafeImageUrl(brand.logoUrl)
              ? brand.logoUrl
              : null;
          return (
            <li key={brand.key}>
              <MenuLink
                to={brandHref(brand.name)}
                className={styles.brandLink}
                data-brand={brand.key}
                onChoose={onChoose}
              >
                {logo === null ? (
                  // No logo: the name itself, in the logo's place.
                  <span className={styles.brandLogo}>
                    <span className={styles.brandText}>{brand.name}</span>
                  </span>
                ) : (
                  <>
                    <span className={styles.brandLogo} aria-hidden="true">
                      <img src={logo} alt="" loading="lazy" decoding="async" />
                    </span>
                    <span className={styles.brandName}>{brand.name}</span>
                  </>
                )}
              </MenuLink>
            </li>
          );
        })}
      </ul>
      <MenuLink
        to={`/#${BRANDS_ANCHOR}`}
        className={styles.allLink}
        aria-label={t.allBrandsLabel}
        onChoose={onChoose}
      >
        {t.allBrands}
      </MenuLink>
    </div>
  );
}

function Looks({
  photos,
  onChoose,
}: {
  photos: Readonly<Record<string, string>>;
  onChoose: () => void;
}) {
  return (
    <ul className={styles.looks}>
      {LOOK_THEMES.map((theme: CollectionTheme) => {
        const title = feedRankingTexts.collections[theme.key] ?? theme.key;
        const photo = photos[theme.key];
        return (
          <li key={theme.key}>
            <MenuLink
              to={lookHref(theme)}
              className={styles.lookTile}
              data-look={theme.key}
              aria-label={t.lookLabel(title)}
              onChoose={onChoose}
            >
              <span className={styles.lookPhoto} aria-hidden="true">
                {photo !== undefined && (
                  <img src={photo} alt="" loading="lazy" decoding="async" />
                )}
              </span>
              <span className={styles.lookTitle}>{title}</span>
            </MenuLink>
          </li>
        );
      })}
    </ul>
  );
}

interface MenuLinkProps {
  to: string;
  className?: string;
  onChoose: () => void;
  children?: ReactNode;
  style?: CSSProperties;
  title?: string;
  "aria-label"?: string;
  [data: `data-${string}`]: string | undefined;
}

/**
 * Every link of the menu: it closes the menu, and the catalogue it opens scrolls to its results
 * (RESULTS_SCROLL_STATE, shared/resultsScroll.ts).
 */
function MenuLink({ to, onChoose, children, ...rest }: MenuLinkProps) {
  return (
    <Link to={to} state={RESULTS_SCROLL_STATE} onClick={onChoose} {...rest}>
      {children}
    </Link>
  );
}
