import { htmlLang } from "../shared/language";
import { APP_LANGUAGE } from "../shared/locale";
import type {
  CabinetRewards,
  PublicRewards,
  CsvImportReport,
  ApiErrorBody,
  BrandCard,
  BulkPublishResponse,
  BulkUnpublishResponse,
  ImportStatus,
  SiteVerifyResponse,
  UpdateProductRequest,
  BrandClickRequest,
  BrandSummary,
  CatalogCounts,
  SectionCategories,
  CreateProductRequest,
  ErrorCode,
  CompleteTheLookResponse,
  RecommendationsGuestRequest,
  RecommendationsResponse,
  FeedPageResponse,
  FeedSignals,
  ProductLikeRequest,
  SwipeItem,
  SwipesResponse,
  SearchPageResponse,
  SearchSuggestions,
  ImageUploadResponse,
  BonusAccount,
  LuckyOfferResponse,
  PriceDropsResponse,
  PromoRequest,
  Quote,
  QuoteRequest,
  SalesSummary,
} from "./types";

/** Any non-2xx answer from /api, reduced to what the UI needs. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode;
  readonly fields: Partial<Record<string, ErrorCode>>;

  constructor(
    status: number,
    code: ErrorCode,
    fields: Partial<Record<string, ErrorCode>> = {},
  ) {
    super(code);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== "object" || value === null || !("error" in value))
    return false;
  const error = (value as { error: unknown }).error;
  return typeof error === "object" && error !== null && "code" in error;
}

async function toApiError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null);
  if (isErrorBody(body)) {
    return new ApiError(response.status, body.error.code, body.error.fields);
  }
  // No envelope: the proxy or the network answered, not the API.
  return new ApiError(response.status, "SERVICE_UNAVAILABLE");
}

/** The XSRF-TOKEN cookie is set by GET /api/session; read on every call (ADR-0006). */
function csrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

/** No session on a cabinet or buyer endpoint: send the user to the right login page. */
function redirectToLogin(path: string): void {
  let loginPage: string | null = null;
  // Uploading an image is a brand action (api.md §2.1).
  if (path.startsWith("/api/brand/") || path.startsWith("/api/images")) {
    // The «Вхід для бренду» tab of the single login page.
    loginPage = "/login?tab=brand";
  }
  if (path.startsWith("/api/me/") || path === "/api/try-on") {
    loginPage = "/login";
  }
  // Returns and exchanges (ADR-0034): the brand's and the buyer's; the admin login is its own.
  if (path.startsWith("/api/cabinet/")) loginPage = "/login?tab=brand";
  if (path === "/api/returns" || path.startsWith("/api/returns/"))
    loginPage = "/login";
  if (path.startsWith("/api/admin/") && path !== "/api/admin/login")
    loginPage = "/admin/login";
  if (loginPage === null || typeof location === "undefined") return;
  if (location.pathname + location.search !== loginPage) {
    location.assign(loginPage);
  }
}

async function request<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    // UA / EN: the few human texts the server writes (e.g. «For you» row titles) follow it.
    "Accept-Language": htmlLang(APP_LANGUAGE),
  };
  if (method !== "GET") {
    const token = csrfToken();
    if (token !== null) headers["X-XSRF-TOKEN"] = token;
  }
  // For multipart the browser sets the Content-Type with the boundary itself.
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(path, {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined || isForm ? body : JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const error = await toApiError(response);
    // By code, not by status: a wrong password is also a 401 (INVALID_CREDENTIALS).
    if (error.code === "UNAUTHENTICATED") redirectToLogin(path);
    throw error;
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>("GET", path);
}

export function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>("POST", path, body);
}

export function apiPut<T>(path: string, body: unknown): Promise<T> {
  return request<T>("PUT", path, body);
}

/** `signal` stops the request (a timeout of the caller, e.g. profileApi.withTimeout). */
export function apiPatch<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<T> {
  return request<T>("PATCH", path, body, signal);
}

/** DELETE without a body; a 204 resolves to undefined. */
export function apiDelete<T>(path: string): Promise<T> {
  return request<T>("DELETE", path);
}

/**
 * POST with a JSON body whose answer is a picture (POST /api/try-on, ADR-0030): the same CSRF,
 * error envelope and 401 handling as every other call; the bytes come back as a Blob.
 */
export async function apiPostForBlob(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<{ blob: Blob; mode: string | null }> {
  const headers: Record<string, string> = {
    Accept: "image/png, image/jpeg, image/webp, application/json",
    "Accept-Language": htmlLang(APP_LANGUAGE),
    "Content-Type": "application/json",
  };
  const token = csrfToken();
  if (token !== null) headers["X-XSRF-TOKEN"] = token;
  const response = await fetch(path, {
    method: "POST",
    headers,
    credentials: "same-origin",
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) {
    const error = await toApiError(response);
    if (error.code === "UNAUTHENTICATED") redirectToLogin(path);
    throw error;
  }
  return {
    blob: await response.blob(),
    mode: response.headers.get("X-Try-On-Mode"),
  };
}

/** Multipart POST (image upload). */
export function apiUpload<T>(path: string, form: FormData): Promise<T> {
  return request<T>("POST", path, form);
}

/** POST /api/brand/import/csv (ADR-0017 addendum (3)): the brand's products as a table. */
export function uploadProductsCsv(file: File): Promise<CsvImportReport> {
  const form = new FormData();
  form.append("file", file);
  return apiUpload<CsvImportReport>("/api/brand/import/csv", form);
}

/**
 * One page of the Published cards in the feed order (api.md §2.2 «Feed pages»); with `brand`
 * (a brand key of GET /api/brands), only that brand's cards.
 */
export function getFeedPage(
  cursor: string | null,
  limit: number,
  brand?: string,
): Promise<FeedPageResponse> {
  const query = new URLSearchParams({ limit: String(limit) });
  if (cursor !== null) query.set("cursor", cursor);
  if (brand !== undefined && brand !== "") query.set("brand", brand);
  return apiGet<FeedPageResponse>(`/api/feed?${query.toString()}`);
}

/** The «сезонний профіль» and the popular products for the feed (ADR-0031); `place` as cities.ts stores it. */
/** ADR-0037: «Бренд тижня» and the brands' levels, badges and feed boosts. */
export function getRewards(): Promise<PublicRewards> {
  return apiGet<PublicRewards>("/api/rewards");
}

export function getCabinetRewards(): Promise<CabinetRewards> {
  return apiGet<CabinetRewards>("/api/cabinet/rewards");
}

export function getFeedSignals(place: string): Promise<FeedSignals> {
  const query = new URLSearchParams({ place });
  return apiGet<FeedSignals>(`/api/feed/signals?${query.toString()}`);
}

/** One anonymous like for «Популярне зараз» (ADR-0031 п. 6). */
export function postProductLike(body: ProductLikeRequest): Promise<void> {
  return apiPost<void>("/api/feed/likes", body);
}

/** The buyer's swipes of the last 14 days (ADR-0031 п. 3). */
export function getSwipes(): Promise<SwipesResponse> {
  return apiGet<SwipesResponse>("/api/me/swipes");
}

/** Adds swipes (idempotent; a later time wins) and returns all of the last 14 days. */
export function postSwipes(items: SwipeItem[]): Promise<SwipesResponse> {
  return apiPost<SwipesResponse>("/api/me/swipes", { items });
}

/** «Повернути попередню» of a buyer: the swipe is forgotten on the server too. */
export function deleteSwipe(productId: string): Promise<void> {
  return apiDelete<void>(`/api/me/swipes/${encodeURIComponent(productId)}`);
}

/** «Доповни образ»: the cards that go with a product (api.md §2.2). */
/** «Для тебе» of a logged-in buyer: from the account's likes, purchases and swipes. */
export function getRecommendations(
  gender?: "women" | "men" | null,
): Promise<RecommendationsResponse> {
  const section = gender ? `?gender=${gender}` : "";
  return apiGet<RecommendationsResponse>(`/api/recommendations${section}`);
}

/** «Для тебе» of a guest: the likes and skips kept in this browser. */
export function postRecommendations(
  body: RecommendationsGuestRequest,
  gender?: "women" | "men" | null,
): Promise<RecommendationsResponse> {
  const section = gender ? `?gender=${gender}` : "";
  return apiPost<RecommendationsResponse>(
    `/api/recommendations${section}`,
    body,
  );
}

export function getCompleteTheLook(
  productId: string,
  gender?: "women" | "men" | null,
): Promise<CompleteTheLookResponse> {
  const section = gender ? `?gender=${gender}` : "";
  return apiGet<CompleteTheLookResponse>(
    `/api/products/${encodeURIComponent(productId)}/complete-the-look${section}`,
  );
}

/** A page of search results (api.md §2.2 «Search»); `query` holds q, filters, sort, page, pageSize. */
export function getSearchPage(
  query: URLSearchParams,
): Promise<SearchPageResponse> {
  return apiGet<SearchPageResponse>(`/api/search?${query.toString()}`);
}

/** Suggestions while typing: ≤ 3 brands, ≤ 3 categories, ≤ 5 products (api.md §2.2). */
export function getSearchSuggestions(q: string): Promise<SearchSuggestions> {
  return apiGet<SearchSuggestions>(
    `/api/search/suggest?${new URLSearchParams({ q }).toString()}`,
  );
}

/** Brands of the catalogue with their logos (api.md §2.2, ADR-0015). */
export function getBrands(): Promise<BrandSummary[]> {
  return apiGet<BrandSummary[]>("/api/brands");
}

/** The categories with Published cards in each section («Каталог» in the header). */
export function getFeedCategories(): Promise<SectionCategories> {
  return apiGet<SectionCategories>("/api/feed/categories");
}

/** The Published cards per category in each section («Каталог»: «Верхній одяг · 12»). */
export function getCatalogCounts(): Promise<CatalogCounts> {
  return apiGet<CatalogCounts>("/api/catalog/counts");
}

/** One click on a brand for the order of the «Бренди» tiles (api.md §2.2); 204, no body. */
export function postBrandClick(body: BrandClickRequest): Promise<void> {
  return apiPost<void>("/api/brands/clicks", body);
}

export function getBrandProducts(): Promise<BrandCard[]> {
  return apiGet<BrandCard[]>("/api/brand/products");
}

export function createBrandProduct(
  body: CreateProductRequest,
): Promise<BrandCard> {
  return apiPost<BrandCard>("/api/brand/products", body);
}

/** PUT /api/brand/products/{id}: only a Draft (409 CARD_NOT_EDITABLE otherwise). */
export function updateBrandProduct(
  id: string,
  body: UpdateProductRequest,
): Promise<BrandCard> {
  return apiPut<BrandCard>(
    `/api/brand/products/${encodeURIComponent(id)}`,
    body,
  );
}

/** Draft → Published (US-31, api.md §4.2); no body. 409 CONSENT_REQUIRED without consent. */
export function publishBrandProduct(id: string): Promise<BrandCard> {
  return apiPost<BrandCard>(
    `/api/brand/products/${encodeURIComponent(id)}/publish`,
  );
}

/** «Прибрати зі списку»: hides a «Немає на сайті» card from the cabinet list (204, ADR-0017). */
export function removeBrandProductFromList(id: string): Promise<void> {
  return apiPost<void>(
    `/api/brand/products/${encodeURIComponent(id)}/remove-from-list`,
  );
}

/** Published → Draft (US-31 CL); no body. 404 for an unknown or another brand's card. */
export function unpublishBrandProduct(id: string): Promise<BrandCard> {
  return apiPost<BrandCard>(
    `/api/brand/products/${encodeURIComponent(id)}/unpublish`,
  );
}

/** POST /api/brand/products/unpublish: «Зняти вибрані з публікації». */
export function unpublishBrandProducts(
  ids: string[],
): Promise<BulkUnpublishResponse> {
  return apiPost<BulkUnpublishResponse>("/api/brand/products/unpublish", {
    ids,
  });
}

/** POST /api/brand/products/publish: many drafts with the consent gate (ADR-0017). */
export function publishBrandProducts(
  ids: string[],
): Promise<BulkPublishResponse> {
  return apiPost<BulkPublishResponse>("/api/brand/products/publish", { ids });
}

/** POST /api/brand/site/verify (ADR-0017). */
export function verifyBrandSite(): Promise<SiteVerifyResponse> {
  return apiPost<SiteVerifyResponse>("/api/brand/site/verify");
}

/** POST /api/brand/import: starts the import in the background (202, RUNNING). */
export function startBrandImport(): Promise<ImportStatus> {
  return apiPost<ImportStatus>("/api/brand/import");
}

export function getBrandImportStatus(): Promise<ImportStatus> {
  return apiGet<ImportStatus>("/api/brand/import/status");
}

/** The multipart field name `file` is an assumption: api.md does not name it. */
export function uploadImage(file: File): Promise<ImageUploadResponse> {
  const form = new FormData();
  form.append("file", file);
  return apiUpload<ImageUploadResponse>("/api/images", form);
}

/* ---------- «Знижки й акції» ---------- */

/** GET /api/sales/summary: Published cards on sale now (public). */
export function getSalesSummary(): Promise<SalesSummary> {
  return apiGet<SalesSummary>("/api/sales/summary");
}

/** POST /api/checkout/quote: the server's price of the cart with every discount. */
export function postCheckoutQuote(body: QuoteRequest): Promise<Quote> {
  return apiPost<Quote>("/api/checkout/quote", body);
}

/** POST /api/checkout/promo: checks a code and answers with the quote (404 / 409 PROMO_…). */
export function postCheckoutPromo(body: PromoRequest): Promise<Quote> {
  return apiPost<Quote>("/api/checkout/promo", body);
}

/** GET /api/buyer/favorites/price-drops: a buyer's favourites that got cheaper (401 for guests). */
export function getPriceDrops(): Promise<PriceDropsResponse> {
  return apiGet<PriceDropsResponse>("/api/buyer/favorites/price-drops");
}

/**
 * POST /api/feed/lucky after a like / skip of a logged-in buyer, with the next card's id: the
 * server may give a «Щасливий свайп» offer. Never called for guests (401).
 */
export function postLuckySwipe(productId: string): Promise<LuckyOfferResponse> {
  return apiPost<LuckyOfferResponse>("/api/feed/lucky", { productId });
}

/** GET /api/feed/lucky: the buyer's active offer, or null. */
export function getLuckyOffer(): Promise<LuckyOfferResponse> {
  return apiGet<LuckyOfferResponse>("/api/feed/lucky");
}

/** GET /api/buyer/bonuses: the balance and the history, newest first (401 for guests). */
export function getBonuses(): Promise<BonusAccount> {
  return apiGet<BonusAccount>("/api/buyer/bonuses");
}
