import { QueryClientContext, useQuery } from "@tanstack/react-query";
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { Link } from "react-router";
import { EVENTS_PATH } from "../../features/events/eventsPath";
import { OPEN_CATALOG_EVENT } from "../catalogMenu";
import type { CatalogCounts, SectionCategories } from "../../api/types";
import { getCatalogCounts, getFeedCategories } from "../../api/client";
import { BRANDS_ANCHOR } from "../../features/catalog/BrandTiles";
import { useFeed } from "../feedQuery";
import { rememberedSection, useSectionChoice, type Section } from "../genders";
import {
  CatalogHangerIcon,
  ChevronDownIcon,
  CloseIcon,
  GridIcon,
} from "../icons";
import { catalogMenuTexts as t, feedRankingTexts } from "../messages";
import { lockPageScroll } from "../modalControl";
import { RESULTS_SCROLL_STATE } from "../resultsScroll";
import { useMediaQuery } from "../useMediaQuery";
import {
  DESKTOP_QUERY,
  MENU_GENDERS,
  NEW_HREF,
  categoriesHref,
  closeOn,
  countsOf,
  indexAfterKey,
  itemHref,
  lookHref,
  menuColumns,
  presentCategories,
  shownGroups,
  swipeHref,
  weeklyLook,
  type MenuColumn,
  type WeeklyLook,
} from "./catalogMenuRules";
import styles from "./CatalogMenu.module.css";

export const catalogCountsKey = ["catalog-counts"] as const;
export const feedCategoriesKey = ["feed-categories"] as const;

/** «Бренди»: the brands on the home page. */
export const BRANDS_HREF = `/#${BRANDS_ANCHOR}`;
/** «Образи»: every look of these 3 days (features/looks/LooksPage). */
export const LOOKS_HREF = "/looks";

/** What the menu shows; every part is null while it loads. */
export interface CatalogMenuData {
  categories: SectionCategories | null;
  /** undefined while loading or after an error: the accordion comes without numbers. */
  counts?: CatalogCounts;
  failed?: boolean;
  /** «Образ тижня»; null or missing: the block is not shown. */
  look?: WeeklyLook | null;
}

/**
 * «⊞ КАТАЛОГ» in the buyer header. From 1024px a quiet panel under the header: a narrow left
 * column (Жіноче, Чоловіче, then the links Бренди, Образи, Новинки and «Свайпати … →»), four text
 * columns of categories and «Образ тижня» under them. Under 1024px a full-screen sheet: the
 * gender switch, the accordion (always folded when the menu opens), the links, the look and
 * «Свайпати … →» fixed at the bottom. Esc, a click outside and ✕ close it and give the focus
 * back to the button; any link closes it too. Only an open menu asks the server for anything.
 */
export function CatalogMenu({ pathname }: { pathname: string }) {
  // Open only on the page where it was opened, so navigating closes it.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const desktop = useMediaQuery(DESKTOP_QUERY);
  const remembered = rememberedSection(useSectionChoice());
  const [section, setSection] = useState<Section>(remembered ?? "women");
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const close = useCallback((focusButton: boolean) => {
    setOpenPath(null);
    if (focusButton) buttonRef.current?.focus();
  }, []);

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
    buttonRef,
    panelRef,
    onToggle: () => (open ? close(true) : setOpenPath(pathname)),
    onClose: () => close(true),
    onChoose: () => close(false),
    onGender: setSection,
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

/** The open menu with its data: categories, counters and «Образ тижня». */
function LoadedCatalogMenu(props: CatalogMenuViewProps) {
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
  const feed = useFeed({ enabled: true });
  const look = useMemo(
    () => weeklyLook(feed.data?.items ?? [], new Date()),
    [feed.data],
  );
  return (
    <CatalogMenuView
      {...props}
      data={{
        categories: categories.data ?? null,
        counts: counts.data,
        failed: categories.isError,
        look,
      }}
    />
  );
}

/* ---------- The markup (rendered by the tests without a DOM) ---------- */

export interface CatalogMenuViewProps {
  open: boolean;
  /** ≥ 1024px: the panel under the header; else the full-screen sheet. */
  desktop: boolean;
  section: Section;
  data?: CatalogMenuData;
  buttonRef?: Ref<HTMLButtonElement>;
  panelRef?: Ref<HTMLDivElement>;
  onToggle?: () => void;
  /** ✕, the darkened page: close and focus the button. */
  onClose?: () => void;
  /** A link was chosen: the menu closes. */
  onChoose?: () => void;
  /** Жіноче / Чоловіче: on a laptop on hover or focus already, on a phone by the switch. */
  onGender?: (section: Section) => void;
}

const NOOP = () => undefined;

export function CatalogMenuView({
  open,
  desktop,
  section,
  data = { categories: null },
  buttonRef,
  panelRef,
  onToggle = NOOP,
  onClose = NOOP,
  onChoose = NOOP,
  onGender = NOOP,
}: CatalogMenuViewProps) {
  const panelId = useId();
  const titleId = `${panelId}-title`;
  const contentId = `${panelId}-content`;
  const columns = columnsOf(data, section);
  const swipe = (
    <MenuLink
      to={swipeHref(section)}
      className={styles.swipeLink}
      data-swipe=""
      onChoose={onChoose}
    >
      {t.swipe[section]}
      <span aria-hidden="true"> →</span>
    </MenuLink>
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
              <div className={styles.left}>
                <LeftList
                  section={section}
                  contentId={contentId}
                  onGender={onGender}
                  onChoose={onChoose}
                />
                <div className={styles.leftRule} aria-hidden="true" />
                {swipe}
              </div>
              <div
                id={contentId}
                className={styles.content}
                role="region"
                aria-label={t.sections[section]}
                data-section={section}
              >
                {columns.kind === "columns" ? (
                  <Columns
                    columns={columns.columns}
                    section={section}
                    onChoose={onChoose}
                  />
                ) : (
                  <Status kind={columns.kind} />
                )}
                {data.look != null && (
                  <WeeklyLookBlock
                    look={data.look}
                    layout="desktop"
                    onChoose={onChoose}
                  />
                )}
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
        >
          <div className={styles.sheetHead}>
            <h2 id={titleId} className={styles.sheetTitle}>
              {t.title}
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
          <div
            className={styles.genderSwitch}
            role="group"
            aria-label={t.genderSwitch}
          >
            {MENU_GENDERS.map((gender) => (
              <button
                key={gender}
                type="button"
                className={styles.genderButton}
                aria-pressed={gender === section}
                data-gender={gender}
                onClick={() => onGender(gender)}
              >
                {t.sections[gender]}
              </button>
            ))}
          </div>
          <div className={styles.sheetBody} data-section={section}>
            {columns.kind === "columns" ? (
              <Accordion
                columns={columns.columns}
                section={section}
                onChoose={onChoose}
              />
            ) : (
              <Status kind={columns.kind} />
            )}
            <ul className={styles.moreLinks}>
              <MoreLinks onChoose={onChoose} />
            </ul>
            {data.look != null && (
              <WeeklyLookBlock
                look={data.look}
                layout="mobile"
                onChoose={onChoose}
              />
            )}
          </div>
          <div className={styles.sheetFoot}>{swipe}</div>
        </div>
      )}
    </div>
  );
}

type ColumnsState =
  | { kind: "columns"; columns: MenuColumn[] }
  | { kind: "loading" | "error" | "empty" };

/** The four columns of a gender, or why there are none yet. */
function columnsOf(data: CatalogMenuData, section: Section): ColumnsState {
  if (data.categories === null) {
    return { kind: data.failed ? "error" : "loading" };
  }
  const present = presentCategories(data.categories, section);
  const counts = countsOf(data.counts, section);
  const columns = menuColumns(shownGroups(present, counts));
  return columns.length === 0
    ? { kind: "empty" }
    : { kind: "columns", columns };
}

function Status({ kind }: { kind: "loading" | "error" | "empty" }) {
  if (kind === "empty") return <p className={styles.status}>{t.empty}</p>;
  return (
    <p className={styles.status} role="status">
      {kind === "error" ? t.error : t.loading}
    </p>
  );
}

/* ---------- Laptop ---------- */

/**
 * Жіноче and Чоловіче (buttons: the columns switch on hover or focus, without a click), then the
 * links Бренди, Образи, Новинки. ↑ / ↓ (round), Home / End move between them; → goes into the
 * columns.
 */
function LeftList({
  section,
  contentId,
  onGender,
  onChoose,
}: {
  section: Section;
  contentId: string;
  onGender: (section: Section) => void;
  onChoose: () => void;
}) {
  function onKeyDown(event: ReactKeyboardEvent<HTMLUListElement>) {
    const items = [
      ...event.currentTarget.querySelectorAll<HTMLElement>("[data-left-item]"),
    ];
    const at = items.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    if (event.key === "ArrowRight") {
      const first = document
        .getElementById(contentId)
        ?.querySelector<HTMLElement>("a, button");
      if (first) {
        event.preventDefault();
        first.focus();
      }
      return;
    }
    const next = indexAfterKey(at, items.length, event.key);
    if (next === null) return;
    event.preventDefault();
    items[next]?.focus();
  }
  return (
    <ul
      className={styles.leftList}
      aria-label={t.sectionsLabel}
      onKeyDown={onKeyDown}
    >
      {MENU_GENDERS.map((gender) => {
        const active = gender === section;
        return (
          <li key={gender}>
            <button
              type="button"
              className={styles.leftItem}
              data-left-item=""
              data-gender={gender}
              aria-current={active ? "true" : undefined}
              aria-controls={contentId}
              onClick={() => onGender(gender)}
              onFocus={() => onGender(gender)}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") onGender(gender);
              }}
            >
              {t.sections[gender]}
            </button>
          </li>
        );
      })}
      <MoreLinks onChoose={onChoose} left />
    </ul>
  );
}

/** Бренди, Образи, Події, Новинки: plain links to their pages (on a phone with «→»). */
function MoreLinks({
  onChoose,
  left = false,
}: {
  onChoose: () => void;
  left?: boolean;
}) {
  const links: [string, string, string][] = [
    ["brands", BRANDS_HREF, t.sections.brands],
    ["looks", LOOKS_HREF, t.sections.looks],
    ["events", EVENTS_PATH, t.sections.events],
    ["new", NEW_HREF, t.sections.new],
  ];
  return (
    <>
      {links.map(([key, href, label]) => (
        <li key={key}>
          <MenuLink
            to={href}
            className={left ? styles.leftItem : styles.moreLink}
            data-left-item={left ? "" : undefined}
            data-more={key}
            onChoose={onChoose}
          >
            {label}
            {!left && (
              <span className={styles.arrow} aria-hidden="true">
                →
              </span>
            )}
          </MenuLink>
        </li>
      ))}
    </>
  );
}

/** Four text columns between thin lines; each heading links to the whole column. */
function Columns({
  columns,
  section,
  onChoose,
}: {
  columns: readonly MenuColumn[];
  section: Section;
  onChoose: () => void;
}) {
  return (
    <div className={styles.columns} data-columns="">
      {columns.map((column) => {
        const title = t.columns[column.key];
        return (
          <div key={column.key} className={styles.column}>
            <h3 className={styles.columnHead}>
              <MenuLink
                to={categoriesHref(column.categories, { section })}
                className={styles.columnTitle}
                data-group={column.key}
                aria-label={t.columnAllLabel(title)}
                onChoose={onChoose}
              >
                {title}
              </MenuLink>
            </h3>
            <ItemList items={column} section={section} onChoose={onChoose} />
          </div>
        );
      })}
    </div>
  );
}

function ItemList({
  items,
  section,
  onChoose,
  className = styles.itemList,
}: {
  items: MenuColumn;
  section: Section;
  onChoose: () => void;
  className?: string;
}) {
  return (
    <ul className={className}>
      {items.items.map((item) => (
        <li key={`${item.category}-${item.key}`}>
          <MenuLink
            to={itemHref(item, { section })}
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
}

/* ---------- Phone and tablet ---------- */

/**
 * The categories as an accordion; every row starts folded each time the menu opens (the sheet
 * is mounted anew). An open row: «Усе в "…" · N», then its subcategories.
 */
function Accordion({
  columns,
  section,
  onChoose,
}: {
  columns: readonly MenuColumn[];
  section: Section;
  onChoose: () => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const baseId = useId();
  return (
    <ul className={styles.accordion} data-accordion="">
      {columns.map((column) => {
        const title = t.accordion[column.key];
        const open = expanded === column.key;
        const bodyId = `${baseId}-${column.key}`;
        return (
          <li key={column.key} className={styles.accRow}>
            <h3 className={styles.accHeading}>
              <button
                type="button"
                className={styles.accButton}
                aria-expanded={open}
                aria-controls={bodyId}
                data-summary={column.key}
                onClick={() => setExpanded(open ? null : column.key)}
              >
                <span>{title}</span>
                <ChevronDownIcon
                  className={styles.accChevron}
                  aria-hidden="true"
                />
              </button>
            </h3>
            <div id={bodyId} className={styles.accBody} hidden={!open}>
              <MenuLink
                to={categoriesHref(column.categories, { section })}
                className={styles.itemLink}
                data-group={column.key}
                onChoose={onChoose}
              >
                {t.accordionAll(title, column.count)}
              </MenuLink>
              <ItemList
                items={column}
                section={section}
                onChoose={onChoose}
                className={styles.accItems}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- «Образ тижня» ---------- */

function WeeklyLookBlock({
  look,
  layout,
  onChoose,
}: {
  look: WeeklyLook;
  layout: "desktop" | "mobile";
  onChoose: () => void;
}) {
  const title = feedRankingTexts.collections[look.theme.key] ?? look.theme.key;
  return (
    <MenuLink
      to={lookHref(look.theme)}
      className={styles.weekly}
      data-weekly={look.theme.key}
      data-layout={layout}
      aria-label={t.weeklyLabel(title)}
      onChoose={onChoose}
    >
      <span className={styles.weeklyPhoto} aria-hidden="true">
        {look.photo !== null && (
          <img src={look.photo} alt="" loading="lazy" decoding="async" />
        )}
      </span>
      <span className={styles.weeklyText}>
        {layout === "desktop" && (
          <span className={styles.weeklyKicker}>{t.weekly}</span>
        )}
        <span className={styles.weeklyTitle}>
          {title}
          {layout === "mobile" && <span aria-hidden="true"> →</span>}
        </span>
        {layout === "desktop" && (
          <span className={styles.weeklyMeta}>
            {t.weeklyMeta(look.items, look.brands)}
            <span aria-hidden="true"> →</span>
          </span>
        )}
      </span>
    </MenuLink>
  );
}

interface MenuLinkProps {
  to: string;
  className?: string;
  onChoose: () => void;
  children?: ReactNode;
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
