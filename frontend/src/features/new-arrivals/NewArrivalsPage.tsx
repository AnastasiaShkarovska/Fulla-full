import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { getSearchPage } from "../../api/client";
import type { FeedCard, SearchPageResponse } from "../../api/types";
import { useFavoritesLimit } from "../../shared/favoritesLimit";
import {
  BRAND_PARAM,
  CATEGORY_PARAM,
  GENDER_PARAM,
} from "../../shared/filterLinks";
import { useBlockingQuery } from "../../shared/HedgehogScreen/blockingLoad";
import { newArrivalsTexts as t } from "../../shared/messages";
import {
  groupNewArrivals,
  isNewArrivalsView,
  NEW_PARAM,
  type NewArrivalGroup,
} from "../../shared/newArrivals";
import { clampPage, PAGE_SIZE, pageInUrl } from "../../shared/pagination";
import { Pagination } from "../../shared/Pagination/Pagination";
import { favoriteList, useProductList } from "../../shared/productLists";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import { CatalogPage, CatalogResults } from "../catalog/CatalogPage";
import catalogStyles from "../catalog/CatalogPage.module.css";
import { CatalogTile } from "../catalog/CatalogTile";
import {
  backSteps,
  closeAction,
  productOfUrl,
  withProduct,
  type ProductModalState,
} from "../catalog/productParam";
import styles from "./NewArrivalsPage.module.css";

const NO_CARDS: readonly FeedCard[] = [];

/** The URL parameters «Новинки» passes on to GET /api/search: the menu's section and categories. */
const PASSED_PARAMS = [GENDER_PARAM, CATEGORY_PARAM, BRAND_PARAM] as const;

/** GET /api/search?new=true&… of this page's URL (ADR-0036: the server decides the window). */
export function newArrivalsQuery(
  params: URLSearchParams,
  page: number,
): URLSearchParams {
  const query = new URLSearchParams();
  for (const name of PASSED_PARAMS) {
    for (const value of params.getAll(name)) query.append(name, value);
  }
  query.set(NEW_PARAM, "true");
  query.set("page", String(page));
  query.set("pageSize", String(PAGE_SIZE));
  return query;
}

/**
 * «Новинки» (/categories?new=true, ADR-0036): the cards first published within the last 14
 * days — the last month while fewer than 12 are new — the newest first, in «Цього тижня» /
 * «Минулого тижня» (/ «Раніше цього місяця»). The window and the order are the server's.
 */
export function NewArrivalsPage() {
  const [params, setParams] = useSearchParams();
  const page = pageInUrl(params);
  const apiKey = newArrivalsQuery(params, page).toString();
  const results = useQuery({
    queryKey: ["search", apiKey],
    queryFn: () => getSearchPage(new URLSearchParams(apiKey)),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  useBlockingQuery(results);

  const favorites = useProductList(favoriteList);
  const favoriteIds = useMemo(
    () => new Set(favorites.map((f) => f.id)),
    [favorites],
  );
  const { limit } = useFavoritesLimit();
  // The groups count from the page load («оновлюється щодня»: the server's window moves daily).
  const [now] = useState(() => Date.now());
  const location = useLocation();
  const navigate = useNavigate();
  const items = results.data?.items ?? NO_CARDS;
  const openCard = productOfUrl(params, items);
  const openProduct = (card: FeedCard) => {
    const state: ProductModalState = { productModal: true };
    setParams(withProduct(params, card.id), { state });
  };
  const closeProduct = () => {
    const action = closeAction(location.state, params);
    if (action.kind === "back") void navigate(backSteps(action));
    else setParams(action.params, { replace: true });
  };

  return (
    <div className={catalogStyles.page}>
      <NewArrivalsView
        status={results.status}
        data={results.data}
        page={page}
        now={now}
        favoriteIds={favoriteIds}
        favoritesLimit={limit}
        onRetry={() => void results.refetch()}
        onOpenProduct={openProduct}
      />
      <ProductModal product={openCard} onClose={closeProduct} />
    </div>
  );
}

interface NewArrivalsViewProps {
  status: "pending" | "error" | "success";
  data: SearchPageResponse | undefined;
  page: number;
  now: number;
  favoriteIds: ReadonlySet<string>;
  favoritesLimit?: number;
  onRetry: () => void;
  onOpenProduct: (card: FeedCard) => void;
}

/** Hook-free part of the page: the heading, the week groups, the empty state, the pages. */
export function NewArrivalsView({
  status,
  data,
  page,
  now,
  favoriteIds,
  favoritesLimit,
  onRetry,
  onOpenProduct,
}: NewArrivalsViewProps) {
  const items = data?.items ?? NO_CARDS;
  const groups = groupNewArrivals(items, now);
  const windowDays = data?.newWindowDays;
  const totalPages = data?.totalPages ?? 0;

  return (
    <section className={styles.page} aria-labelledby="new-arrivals-title">
      <header className={styles.header}>
        <h1 id="new-arrivals-title" className={styles.title}>
          {t.title}
          {status === "success" &&
            data !== undefined &&
            data.totalItems > 0 && (
              <span className={catalogStyles.count}>{data.totalItems}</span>
            )}
        </h1>
        {windowDays !== undefined && (
          <p className={styles.subtitle}>{t.subtitle(windowDays)}</p>
        )}
      </header>

      {status !== "success" ? (
        <CatalogResults
          status={status}
          items={NO_CARDS}
          chips={[]}
          favoriteIds={favoriteIds}
          onRetry={onRetry}
          onResetAll={onRetry}
          onOpenProduct={onOpenProduct}
        />
      ) : items.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyText}>{t.empty}</p>
          <Link to="/" className={styles.emptyLink}>
            {t.emptyLink}
          </Link>
        </div>
      ) : (
        <>
          {groups.map(({ group, cards }) => (
            <NewArrivalsGroup
              key={group}
              group={group}
              cards={cards}
              offset={items.indexOf(cards[0]!)}
              favoriteIds={favoriteIds}
              favoritesLimit={favoritesLimit}
              onOpenProduct={onOpenProduct}
            />
          ))}
          <Pagination
            page={clampPage(page, totalPages)}
            totalPages={totalPages}
            totalItems={data?.totalItems ?? 0}
          />
        </>
      )}
    </section>
  );
}

function NewArrivalsGroup({
  group,
  cards,
  offset,
  favoriteIds,
  favoritesLimit,
  onOpenProduct,
}: {
  group: NewArrivalGroup;
  cards: readonly FeedCard[];
  offset: number;
  favoriteIds: ReadonlySet<string>;
  favoritesLimit?: number;
  onOpenProduct: (card: FeedCard) => void;
}) {
  const id = `new-arrivals-${group}`;
  return (
    <section className={styles.group} aria-labelledby={id} data-group={group}>
      <h2 id={id} className={styles.groupTitle}>
        {t.groups[group]}
      </h2>
      <ul className={catalogStyles.grid}>
        {cards.map((card, index) => (
          <li key={card.id}>
            <CatalogTile
              card={card}
              isFavorite={favoriteIds.has(card.id)}
              index={offset + index}
              onOpen={onOpenProduct}
              favoritesLimit={favoritesLimit}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** /categories: «Новинки» with ?new=true (the menus' link), else the catalogue's «Категорії». */
export function CategoriesRoute() {
  const [params] = useSearchParams();
  return isNewArrivalsView(params) ? (
    <NewArrivalsPage />
  ) : (
    <CatalogPage view="categories" />
  );
}
