import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type CSSProperties,
  type ReactNode,
  type Ref,
} from "react";
import { Link, useSearchParams } from "react-router";
import type { ProductCategory } from "../../api/types";
import { useFeed } from "../feedQuery";
import { CATEGORY_PARAM, GENDER_PARAM } from "../filterLinks";
import {
  rememberedSection,
  sectionCategories,
  sectionInUrl,
  useSectionChoice,
  type Section,
} from "../genders";
import { GenderTabs } from "../GenderTabs/GenderTabs";
import { BurgerIcon, ChevronDownIcon, CloseIcon } from "../icons";
import { categoryLabels, categoryMenuTexts as t } from "../messages.uk";
import { SORT_PARAM } from "../productSort";
import { RESULTS_SCROLL_STATE } from "../resultsScroll";
import styles from "./CategoryMenu.module.css";

/**
 * The catalogue filtered by one category: shareable, the category is in the URL; with a section
 * («Жіноче» / «Чоловіче») the section too: «/?gender=women&category=dresses».
 */
export function categoryHref(
  key: ProductCategory,
  section: Section | null = null,
): string {
  const params = new URLSearchParams();
  if (section !== null) params.set(GENDER_PARAM, section);
  params.set(CATEGORY_PARAM, key);
  return `/?${params.toString()}`;
}

/** «Новинки»: the whole catalogue, the newest first (shared/productSort.ts). */
export const NEWEST_HREF = `/?${SORT_PARAM}=newest`;

/** How long the panel stays after the mouse left it (crossing the gap to the panel). */
const HOVER_CLOSE_MS = 200;

interface CategoryMenuProps {
  /** The page: the menu closes when it changes. */
  pathname: string;
}

/**
 * «Категорії» in the buyer header (left, opposite the icons). From --bp-tablet a low
 * panel under the header across the whole window, its links inside the page's container: the
 * quick links «Новинки» and «Всі товари», a thin line, and the categories that have products
 * in up to six columns. Its heading is for screen readers there (the button already says it). It opens on mouse hover, on a tap and from the
 * keyboard (Enter / Space on the button, then Tab into it); it closes when the mouse leaves,
 * on a click outside, on Esc and when a link is chosen. On a phone the button is a burger and
 * the list fills the screen. A disclosure: the button has aria-expanded / aria-controls and
 * the panel follows it in the DOM, so Tab goes straight into it. Every link carries
 * RESULTS_SCROLL_STATE: the catalogue then scrolls to its results and focuses their heading
 * (shared/resultsScroll.ts), also when the link was chosen on another page.
 */
export function CategoryMenu({ pathname }: CategoryMenuProps) {
  // Open only on the page where it was opened, so navigating closes it.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);

  const show = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    setOpenPath(pathname);
  }, [pathname]);
  const hide = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    setOpenPath(null);
  }, []);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!wrapperRef.current?.contains(event.target as Node)) hide();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      hide();
      buttonRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, hide]);

  // Mouse only: a touch opens and closes with the tap (onClick), never by «hover».
  const onPointerEnter = (event: ReactPointerEvent) => {
    if (event.pointerType === "mouse") show();
  };
  const onPointerLeave = (event: ReactPointerEvent) => {
    if (event.pointerType !== "mouse") return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(hide, HOVER_CLOSE_MS);
  };

  return (
    <CategoryMenuView
      open={open}
      // Only an open menu reads the feed (cached on the catalogue pages; elsewhere it is
      // loaded once the menu is opened). A closed one asks for nothing.
      categoryList={open ? <FeedCategoryList onChoose={hide} /> : null}
      wrapperRef={wrapperRef}
      buttonRef={buttonRef}
      onToggle={() => (open ? hide() : show())}
      onChoose={hide}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    />
  );
}

/**
 * «ЖІНОЧЕ» / «ЧОЛОВІЧЕ» and the categories that have products in that section, from the feed
 * (the open menu only). It opens in the page's section (?gender=), else the remembered one;
 * a tab here only changes the list, the chosen link takes the section along.
 */
function FeedCategoryList({ onChoose }: { onChoose: () => void }) {
  const feed = useFeed();
  const [params] = useSearchParams();
  const remembered = rememberedSection(useSectionChoice());
  const [section, setSection] = useState<Section | null>(
    () => sectionInUrl(params) ?? remembered,
  );
  return (
    <>
      <GenderTabs section={section} onSelect={setSection} compact />
      <CategoryList
        categories={
          feed.data ? sectionCategories(feed.data.items, section) : null
        }
        failed={feed.isError}
        onChoose={onChoose}
        section={section}
      />
    </>
  );
}

interface CategoryListProps {
  /** Categories with products; null while the feed is loading. */
  categories: readonly ProductCategory[] | null;
  failed?: boolean;
  onChoose?: () => void;
  /** The section the links open (?gender=); null = all cards. */
  section?: Section | null;
}

/** Rows that `count` links need in `columns` columns (at least one). */
export function menuRows(count: number, columns: number): number {
  return Math.max(1, Math.ceil(count / columns));
}

/** The category links (hook-free, for the tests). */
export function CategoryList({
  categories,
  failed = false,
  onChoose = () => undefined,
  section = null,
}: CategoryListProps) {
  if (categories === null) {
    return (
      <p className={styles.status} role="status">
        {failed ? t.error : t.loading}
      </p>
    );
  }
  return (
    <ul
      className={styles.categoryList}
      aria-label={t.categories}
      // The columns are filled top to bottom: the rows for 3 (tablet), 4 (desktop) and
      // 6 (wide laptop) columns.
      style={
        {
          "--menu-rows-3": menuRows(categories.length, 3),
          "--menu-rows-4": menuRows(categories.length, 4),
          "--menu-rows-6": menuRows(categories.length, 6),
        } as CSSProperties
      }
    >
      {categories.map((key) => (
        <li key={key}>
          <Link
            to={categoryHref(key, section)}
            state={RESULTS_SCROLL_STATE}
            className={styles.link}
            onClick={onChoose}
          >
            {categoryLabels[key]}
          </Link>
        </li>
      ))}
    </ul>
  );
}

interface CategoryMenuViewProps {
  open: boolean;
  /** The categories part of the panel (CategoryList). */
  categoryList?: ReactNode;
  wrapperRef?: Ref<HTMLDivElement>;
  buttonRef?: Ref<HTMLButtonElement>;
  onToggle?: () => void;
  /** A link was chosen: the menu closes (also when the page stays /). */
  onChoose?: () => void;
  onPointerEnter?: (event: ReactPointerEvent) => void;
  onPointerLeave?: (event: ReactPointerEvent) => void;
}

/** Hook-free markup of the menu (rendered by the tests without a DOM). */
export function CategoryMenuView({
  open,
  categoryList = null,
  wrapperRef,
  buttonRef,
  onToggle = () => undefined,
  onChoose = () => undefined,
  onPointerEnter,
  onPointerLeave,
}: CategoryMenuViewProps) {
  const panelId = useId();
  const titleId = `${panelId}-title`;
  return (
    <div
      ref={wrapperRef}
      className={styles.menu}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <button
        ref={buttonRef}
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t.trigger}
        onClick={onToggle}
      >
        {/* ☰ alone on a phone; from the tablet ☰ «Категорії» ⌄ (the ⌄ turns up while open). */}
        <span className={styles.burgerIcon} aria-hidden="true">
          <BurgerIcon />
        </span>
        <span className={styles.triggerText}>{t.trigger}</span>
        <span className={styles.chevron} aria-hidden="true">
          <ChevronDownIcon />
        </span>
      </button>

      {open && (
        <nav id={panelId} className={styles.panel} aria-labelledby={titleId}>
          <div className={styles.inner}>
            <div className={styles.head}>
              <h2 id={titleId} className={styles.title}>
                {t.title}
              </h2>
              {/* Phone: the list fills the screen, so it has its own «×». */}
              <button
                type="button"
                className={styles.close}
                aria-label={t.close}
                onClick={onToggle}
              >
                <CloseIcon />
              </button>
            </div>
            <div className={styles.columns}>
              <ul className={styles.quick} aria-label={t.quickLinks}>
                <li>
                  <Link
                    to={NEWEST_HREF}
                    state={RESULTS_SCROLL_STATE}
                    className={styles.link}
                    onClick={onChoose}
                  >
                    {t.newest}
                  </Link>
                </li>
                <li>
                  <Link
                    to="/"
                    state={RESULTS_SCROLL_STATE}
                    className={styles.link}
                    onClick={onChoose}
                  >
                    {t.all}
                  </Link>
                </li>
              </ul>
              <div className={styles.categories}>{categoryList}</div>
            </div>
          </div>
        </nav>
      )}
    </div>
  );
}
