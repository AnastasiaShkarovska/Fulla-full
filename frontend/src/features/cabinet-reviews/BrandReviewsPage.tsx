import {
  QueryClientContext,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useContext, useEffect, useRef, useState } from "react";
import { Link, NavLink, useSearchParams } from "react-router";
import type {
  BrandReview,
  BrandReviewFilter,
  BrandReviewStats,
  ReviewInsight,
} from "../../api/types";
import { ConfirmDialog } from "../../shared/ConfirmDialog";
import { useDocumentTitle } from "../../shared/documentTitle";
import { errorMessage } from "../../shared/errors";
import { cabinetReviewTexts as t, reviewTexts } from "../../shared/messages";
import { StarsLine } from "../../shared/reviews/ReviewEntry";
import { Star } from "../../shared/reviews/Star";
import {
  authorName,
  insightText,
  sizeFitLine,
  timeAgo,
} from "../../shared/reviews/reviewLogic";
import {
  REVIEW_TEXT_MAX,
  brandReviewInsightsKey,
  brandReviewsKey,
  brandReviewsNewCountKey,
  formatAverage,
  getBrandReviewInsights,
  getBrandReviews,
  getBrandReviewsNewCount,
  markReviewsSeen,
  putBrandReply,
  reportReview,
} from "../../shared/reviews/reviewsApi";
import { useBrandProducts } from "../cabinet-products/queries";
import styles from "./BrandReviewsPage.module.css";

export const BRAND_REVIEW_FILTERS: readonly BrandReviewFilter[] = [
  "all",
  "new",
  "unanswered",
  "low",
];

/** The filter of the address (?filter=new); anything else is «Усі». */
export function parseFilter(search: URLSearchParams): BrandReviewFilter {
  const value = search.get("filter");
  return BRAND_REVIEW_FILTERS.find((filter) => filter === value) ?? "all";
}

/** The address of /brand/reviews with a filter and a product (both optional). */
export function brandReviewsHref(
  filter: BrandReviewFilter,
  productId: string | null,
): string {
  const params = new URLSearchParams();
  if (filter !== "all") params.set("filter", filter);
  if (productId !== null) params.set("productId", productId);
  const query = params.toString();
  return `/brand/reviews${query === "" ? "" : `?${query}`}`;
}

/** The reviews of the list that the brand sees for the first time (POST …/seen). */
export function unseenIds(
  reviews: readonly Pick<BrandReview, "id" | "isNew">[],
  sent: ReadonlySet<string>,
): string[] {
  return reviews
    .filter((review) => review.isNew && !sent.has(review.id))
    .map((review) => review.id);
}

/* ---------- The menu ---------- */

/** «Відгуки» of the cabinet menu with the badge of new reviews. */
export function ReviewsNavLabel({ count }: { count: number }) {
  return (
    <>
      {t.nav}
      {count > 0 && (
        <span className={styles.navBadge} aria-label={t.navNew(count)}>
          {count > 99 ? "99+" : count}
        </span>
      )}
    </>
  );
}

export function BrandReviewsNavLink() {
  if (useContext(QueryClientContext) === undefined) return null;
  return <BrandReviewsNavLinkInner />;
}

function BrandReviewsNavLinkInner() {
  const count = useQuery({
    queryKey: brandReviewsNewCountKey,
    queryFn: getBrandReviewsNewCount,
    refetchInterval: 60_000,
  });
  return (
    <NavLink to="/brand/reviews">
      <ReviewsNavLabel count={count.data?.count ?? 0} />
    </NavLink>
  );
}

/* ---------- The page's parts, without hooks ---------- */

export function StatsTiles({ stats }: { stats: BrandReviewStats | null }) {
  const average =
    stats?.average === null || stats === null
      ? t.noAverage
      : formatAverage(stats.average);
  return (
    <dl className={styles.tiles}>
      <div className={styles.tile}>
        <dt className={styles.tileLabel}>{t.tileAverage}</dt>
        <dd className={styles.tileValue}>
          {average !== t.noAverage && (
            <>
              <Star className={styles.star} />{" "}
            </>
          )}
          {average}
        </dd>
      </div>
      <div className={styles.tile}>
        <dt className={styles.tileLabel}>{t.tileNew}</dt>
        <dd className={styles.tileValue}>{stats?.new ?? 0}</dd>
      </div>
      <div className={styles.tile}>
        <dt className={styles.tileLabel}>{t.tileUnanswered}</dt>
        <dd className={styles.tileValue}>{stats?.unanswered ?? 0}</dd>
      </div>
    </dl>
  );
}

export function FilterChips({
  filter,
  onFilter,
}: {
  filter: BrandReviewFilter;
  onFilter: (filter: BrandReviewFilter) => void;
}) {
  return (
    <div className={styles.chips} role="group" aria-label={t.filtersLabel}>
      {BRAND_REVIEW_FILTERS.map((value) => (
        <button
          key={value}
          type="button"
          className={styles.chip}
          aria-pressed={filter === value}
          onClick={() => onFilter(value)}
        >
          {t.filters[value]}
        </button>
      ))}
    </div>
  );
}

export function InsightsBlock({
  insights,
}: {
  insights: readonly ReviewInsight[];
}) {
  const lines = insights
    .map((insight) => ({ id: insight.productId, text: insightText(insight) }))
    .filter((line): line is { id: string; text: string } => line.text !== null);
  if (lines.length === 0) return null;
  return (
    <section className={styles.insights} aria-labelledby="review-insights">
      <h2 id="review-insights" className={styles.insightsTitle}>
        {t.insightsTitle}
      </h2>
      <ul className={styles.insightList}>
        {lines.map((line) => (
          <li key={line.id}>{line.text}</li>
        ))}
      </ul>
    </section>
  );
}

export interface ReviewCardViewProps {
  review: BrandReview;
  now: number;
  /** The reply being written or edited; null = not editing. */
  draft: string | null;
  busy: boolean;
  error: string | null;
  menuOpen: boolean;
  onDraft: (text: string | null) => void;
  onSend: () => void;
  onRemoveReply: () => void;
  onMenu: (open: boolean) => void;
  onReport: () => void;
}

/**
 * One review in the cabinet: the thumbnail, the product (a link to it in the cabinet), the
 * buyer, the stars, the size and fit, «2 год тому», «нове», the text; «Відповісти…» with
 * «Надіслати», or the reply with «Редагувати» and «Прибрати»; «⋯» → «Поскаржитися».
 */
export function ReviewCardView({
  review,
  now,
  draft,
  busy,
  error,
  menuOpen,
  onDraft,
  onSend,
  onRemoveReply,
  onMenu,
  onReport,
}: ReviewCardViewProps) {
  const sizeFit = sizeFitLine(review.sizeLabel, review.fit);
  const replyId = `reply-${review.id}`;
  const editing = draft !== null;
  const value = draft ?? "";
  return (
    <li className={styles.item} data-review-id={review.id}>
      {review.productPhotoUrl !== null ? (
        <img
          className={styles.thumb}
          src={review.productPhotoUrl}
          alt=""
          loading="lazy"
        />
      ) : (
        <span className={styles.thumb} aria-hidden="true" />
      )}
      <div className={styles.body}>
        <div className={styles.itemHead}>
          <Link
            className={styles.product}
            to={`/brand/products/${encodeURIComponent(review.productId)}`}
          >
            {review.productName}
          </Link>
          <div className={styles.menuWrap}>
            <button
              type="button"
              className={styles.menuButton}
              aria-label={t.actions}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => onMenu(!menuOpen)}
            >
              ⋯
            </button>
            {menuOpen && (
              <ul className={styles.menu} role="menu">
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.menuItem}
                    onClick={onReport}
                  >
                    {t.report}
                  </button>
                </li>
              </ul>
            )}
          </div>
        </div>
        <p className={styles.metaRow}>
          <strong>{authorName(review.author)}</strong>
          <StarsLine rating={review.rating} />
          {sizeFit !== null && <span className={styles.muted}>{sizeFit}</span>}
          <span className={styles.muted}>
            <time dateTime={review.updatedAt}>
              {timeAgo(review.updatedAt, now)}
            </time>
          </span>
          {review.isNew && (
            <span className={styles.newBadge}>{t.newBadge}</span>
          )}
          {review.verifiedPurchase && (
            <span className={styles.verified}>{reviewTexts.verified}</span>
          )}
        </p>
        <p className={styles.text}>{review.text}</p>

        {review.brandReply !== null && !editing && (
          <div className={styles.reply}>
            <p className={styles.replyLabel}>{t.yourReply}</p>
            <p className={styles.replyText}>{review.brandReply}</p>
            <div className={styles.row}>
              <button
                type="button"
                className={styles.textButton}
                disabled={busy}
                onClick={() => onDraft(review.brandReply)}
              >
                {t.edit}
              </button>
              <button
                type="button"
                className={styles.textButton}
                disabled={busy}
                onClick={onRemoveReply}
              >
                {t.remove}
              </button>
            </div>
          </div>
        )}
        {(review.brandReply === null || editing) && (
          <form
            className={styles.replyForm}
            onSubmit={(event) => {
              event.preventDefault();
              onSend();
            }}
          >
            <label className={styles.muted} htmlFor={replyId}>
              {t.replyLabel}
            </label>
            <textarea
              id={replyId}
              className={styles.textarea}
              value={value}
              maxLength={REVIEW_TEXT_MAX}
              placeholder={t.replyPlaceholder}
              onChange={(event) => onDraft(event.target.value)}
            />
            <div className={styles.row}>
              <button type="submit" disabled={busy || value.trim() === ""}>
                {busy ? t.sending : t.send}
              </button>
              {editing && review.brandReply !== null && (
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => onDraft(null)}
                >
                  {t.cancel}
                </button>
              )}
            </div>
          </form>
        )}
        {error !== null && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
      </div>
    </li>
  );
}

/* ---------- With hooks ---------- */

function ReviewCard({
  review,
  now,
  onReport,
}: {
  review: BrandReview;
  now: number;
  onReport: (review: BrandReview) => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const reply = useMutation({
    mutationFn: (text: string) => putBrandReply(review.id, text),
    onSuccess: async () => {
      setDraft(null);
      await queryClient.invalidateQueries({ queryKey: brandReviewsKey });
    },
  });
  return (
    <ReviewCardView
      review={review}
      now={now}
      draft={draft}
      busy={reply.isPending}
      error={reply.isError ? errorMessage(reply.error) : null}
      menuOpen={menuOpen}
      onDraft={setDraft}
      onSend={() => reply.mutate((draft ?? "").trim())}
      onRemoveReply={() => reply.mutate("")}
      onMenu={setMenuOpen}
      onReport={() => {
        setMenuOpen(false);
        onReport(review);
      }}
    />
  );
}

/**
 * /brand/reviews: the reviews of the brand's products. The tiles (average, new, without a
 * reply), the chips «Усі / Нові / Без відповіді / 1–3 ★» and «Товар» (both in the address),
 * «Підказки», the list. The reviews shown are marked seen once (the «нове» badge stays until
 * the page is opened again).
 */
export function BrandReviewsPage() {
  useDocumentTitle(`${t.title} — FULLA`);
  const queryClient = useQueryClient();
  const [search, setSearch] = useSearchParams();
  const filter = parseFilter(search);
  const productId = search.get("productId");
  // «2 год тому» is counted from when the page opened.
  const [now] = useState(() => Date.now());
  const [reporting, setReporting] = useState<BrandReview | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const products = useBrandProducts();
  const pages = useInfiniteQuery({
    queryKey: [...brandReviewsKey, "list", filter, productId],
    queryFn: ({ pageParam }) => getBrandReviews(filter, productId, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.nextCursor,
  });
  const insights = useQuery({
    queryKey: brandReviewInsightsKey,
    queryFn: getBrandReviewInsights,
  });
  const report = useMutation({
    mutationFn: (id: string) => reportReview(id),
    onSuccess: async () => {
      setNotice(t.reported);
      await queryClient.invalidateQueries({ queryKey: brandReviewsKey });
    },
    onError: (error) => setNotice(errorMessage(error)),
  });

  const reviews = pages.data?.pages.flatMap((page) => page.items) ?? [];
  const stats = pages.data?.pages[0]?.stats ?? null;

  // Seen: every new review shown, once per id; the menu's badge follows.
  const sent = useRef(new Set<string>());
  const newKey = reviews
    .filter((review) => review.isNew)
    .map((review) => review.id)
    .join(",");
  useEffect(() => {
    if (newKey === "") return;
    const ids = unseenIds(
      newKey.split(",").map((id) => ({ id, isNew: true })),
      sent.current,
    );
    if (ids.length === 0) return;
    ids.forEach((id) => sent.current.add(id));
    void markReviewsSeen(ids).then(() =>
      queryClient.invalidateQueries({ queryKey: brandReviewsNewCountKey }),
    );
  }, [newKey, queryClient]);

  const setParams = (next: BrandReviewFilter, product: string | null) => {
    const params = new URLSearchParams();
    if (next !== "all") params.set("filter", next);
    if (product !== null) params.set("productId", product);
    setSearch(params, { replace: true });
  };

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t.title}</h1>
      <StatsTiles stats={stats} />
      <InsightsBlock insights={insights.data ?? []} />
      <div className={styles.toolbar}>
        <FilterChips
          filter={filter}
          onFilter={(next) => setParams(next, productId)}
        />
        <label className={styles.productField}>
          {t.productLabel}
          <select
            className={styles.select}
            value={productId ?? ""}
            onChange={(event) =>
              setParams(
                filter,
                event.target.value === "" ? null : event.target.value,
              )
            }
          >
            <option value="">{t.allProducts}</option>
            {(products.data ?? []).map((product) => (
              <option key={product.id} value={product.id}>
                {product.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {notice !== null && <p role="status">{notice}</p>}
      {pages.isPending && <p role="status">{t.loading}</p>}
      {pages.isError && (
        <p className={styles.error} role="alert">
          {t.loadError}
        </p>
      )}
      {pages.isSuccess && reviews.length === 0 && (
        <p className={styles.empty}>
          {filter === "all" && productId === null ? t.empty : t.emptyFilter}
        </p>
      )}
      <ul className={styles.list}>
        {reviews.map((review) => (
          <ReviewCard
            key={review.id}
            review={review}
            now={now}
            onReport={setReporting}
          />
        ))}
      </ul>
      {pages.hasNextPage && (
        <button
          type="button"
          className={styles.more}
          disabled={pages.isFetchingNextPage}
          onClick={() => void pages.fetchNextPage()}
        >
          {t.more}
        </button>
      )}
      <ConfirmDialog
        open={reporting !== null}
        title={`${t.reportTitle} ${t.reportText}`}
        confirmLabel={t.reportConfirm}
        onCancel={() => setReporting(null)}
        onConfirm={() => {
          if (reporting !== null) report.mutate(reporting.id);
          setReporting(null);
        }}
      />
    </div>
  );
}

/* ---------- The product page ---------- */

/** «★ 4.6 · 12 відгуків» → /brand/reviews?productId=…; «Відгуків ще немає» without them. */
export function ProductRatingView({
  productId,
  stats,
}: {
  productId: string;
  stats: BrandReviewStats | null;
}) {
  if (stats === null) return null;
  if (stats.count === 0 || stats.average === null) {
    return (
      <p className={`${styles.productRating} ${styles.muted}`}>
        {t.productNoReviews}
      </p>
    );
  }
  return (
    <p className={styles.productRating}>
      <Link className={styles.product} to={brandReviewsHref("all", productId)}>
        {t.productRating(formatAverage(stats.average), stats.count)}
      </Link>
    </p>
  );
}

export function ProductRating({ productId }: { productId: string }) {
  const stats = useQuery({
    queryKey: [...brandReviewsKey, "list", "all", productId, "stats"],
    queryFn: () => getBrandReviews("all", productId),
    select: (page) => page.stats,
  });
  return <ProductRatingView productId={productId} stats={stats.data ?? null} />;
}
