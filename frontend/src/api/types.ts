import type { ColorKey } from "../shared/colors";
// Written by hand from the API contract (docs/architecture/api.md, ADR-0003).

/** Same list as the Java enum ua.fulla.common.ErrorCode (api.md §3.2). */
export type ErrorCode =
  | "VALIDATION_FAILED"
  | "EMAIL_TAKEN_OR_INVALID"
  | "LOGIN_INVALID"
  | "PASSWORD_TOO_SHORT"
  | "INVALID_CREDENTIALS"
  | "EMAIL_NOT_FOUND"
  | "WRONG_PASSWORD"
  | "BRAND_NAME_MISMATCH"
  | "NAME_MISMATCH"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "PROFILE_INVALID"
  | "CONSENT_LOCKED"
  | "PROFILE_INCOMPLETE"
  | "IMAGE_INVALID"
  | "CARD_INVALID_NAME"
  | "CARD_INVALID_PRICE_OR_PHOTO"
  | "CARD_INVALID_URL"
  | "CARD_NOT_EDITABLE"
  | "CONSENT_REQUIRED"
  | "PUBLISH_FIELDS_MISSING"
  | "INVALID_STATE"
  | "FAVORITES_LIMIT_REACHED"
  // Brand site import (ADR-0017)
  | "SITE_NOT_SET"
  | "SITE_VERIFICATION_FAILED"
  | "SITE_NOT_VERIFIED"
  | "SITE_UNREACHABLE"
  | "SITE_ROBOTS_DISALLOWED"
  | "NO_PRODUCTS_FOUND"
  | "FEED_FORMAT_UNSUPPORTED"
  | "IMPORT_TOO_FREQUENT"
  | "IMPORT_FAILED"
  | "PRODUCT_NOT_ON_SITE"
  // Brand CSV import (ADR-0017, addendum (3))
  | "CSV_INVALID"
  // Buyer password reset (ADR-0026)
  | "RESET_CODE_INVALID"
  // Checkout on the platform (ADR-0029)
  | "VARIANTS_INVALID"
  | "SIZE_REQUIRED"
  | "QUANTITY_INVALID"
  | "OUT_OF_STOCK"
  | "PRODUCT_UNAVAILABLE"
  | "CART_EMPTY"
  | "PRICE_CHANGED"
  | "CHECKOUT_NAME_INVALID"
  | "CHECKOUT_PHONE_INVALID"
  | "CHECKOUT_EMAIL_INVALID"
  | "DELIVERY_INVALID"
  | "TERMS_NOT_ACCEPTED"
  | "RESERVATION_EXPIRED"
  | "PAYMENT_SIGNATURE_INVALID"
  | "PAYMENT_NOT_CONFIGURED"
  | "PAYMENT_METHOD_UNAVAILABLE"
  | "PAYMENT_SETTINGS_INVALID"
  | "PAYMENT_KEYS_INVALID"
  | "TTN_INVALID"
  | "CANCEL_REASON_REQUIRED"
  | "SUBSCRIPTION_REQUIRED"
  | "TRY_ON_CONSENT_REQUIRED"
  | "TRY_ON_PHOTO_REQUIRED"
  | "TRY_ON_FAILED"
  | "TRY_ON_GARMENT_UNSUPPORTED"
  // «Знижки й акції»: the brand's sale price and promo codes at checkout
  | "CARD_INVALID_OLD_PRICE"
  | "PROMO_NOT_FOUND"
  | "PROMO_EXPIRED"
  | "PROMO_MIN_ORDER"
  | "PROMO_ALREADY_USED"
  | "REVIEW_TEXT_REJECTED"
  | "REVIEW_NOT_PURCHASED"
  // Returns and exchanges (ADR-0034)
  | "RETURN_INVALID"
  | "RETURN_PHOTO_REQUIRED"
  | "RETURN_WINDOW_CLOSED"
  | "RETURN_QUANTITY_EXCEEDED"
  | "EXCHANGE_VARIANT_UNAVAILABLE"
  // «Пошиття під мірки» (api.md §2.8)
  | "MEASUREMENTS_INVALID"
  | "TAILORING_INVALID"
  | "TOO_MANY_REQUESTS"
  | "SERVICE_UNAVAILABLE";

/** The single error envelope (api.md §3.1). */
export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    fields?: Record<string, ErrorCode>;
  };
}

/** Derived on the server from the brand name and the consent (api.md §2.1). */
export type ProfileState = "INCOMPLETE" | "ACTIVE" | "CONSENTED";

/** GET /api/session (api.md §2.2); both fields are null when nobody is logged in. */
export interface SessionResponse {
  accountType: "BRAND" | "BUYER" | "ADMIN" | null;
  email: string | null;
}

/** POST /api/brand/login. */
export interface BrandCredentialsRequest {
  /**
   * «Назва бренду» (2026-12-02): must match the profile's name (trim, NFKC, any case, runs of
   * spaces = one); a mismatch is the same 401 INVALID_CREDENTIALS as a wrong password.
   */
  brandName: string;
  email: string;
  password: string;
}

/**
 * POST /api/brand/register (US-21): fields in form order; the contact person, name and website
 * go to the profile. `contactName` («Ваше імʼя»): required, 1–50 characters after trimming.
 */
export interface BrandRegisterRequest {
  contactName: string;
  name: string;
  websiteUrl: string;
  email: string;
  password: string;
}

/** Answer of brand register (201) and login (200). */
export interface BrandSessionResponse {
  brandId: string;
  email: string;
  profileState: ProfileState;
}

/** POST /api/buyer/login (api.md §2.3, US-03). */
export interface BuyerCredentialsRequest {
  /** «Ваше імʼя» (2026-12-02): compared with the account's name like the brand name. */
  name: string;
  /** «Email або номер телефону», as typed: the server parses it like at registration. */
  login: string;
  password: string;
}

/** GET /api/buyer/me (api.md §2.3): the buyer of the session; one of email / phone is set. */
export interface BuyerMe {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  /** Optional (ADR-0027): the date of birth "YYYY-MM-DD"; null = not given. Shown on /account as an age. */
  birthDate: string | null;
  createdAt: string;
  /**
   * How many products «Вподобане» may hold now (ADR-0012): 120, 220 with an active FULLA+.
   * Always sent; optional only for data cached before 2026-12-10.
   */
  favoritesLimit?: number;
}

/** POST /api/me/favorites (api.md §2.3): the only write of a registered buyer's favourites. */
export interface FavoritesRequest {
  productIds: string[];
}

/** Answer of GET /api/me/favorites: the buyer's saved product IDs, oldest like first. */
export interface FavoritesResponse {
  productIds: string[];
}

/**
 * Answer of POST /api/me/favorites: the full list (oldest like first) and the new IDs that did
 * not fit under the account limit of 100 (ADR-0012).
 */
export interface FavoritesMergeResponse {
  productIds: string[];
  skippedIds: string[];
}

/**
 * GET and PUT /api/me/avatar (api.md §2.3, ADR-0023): the IDs of the items the registered
 * buyer's hedgehog wears and its name. PUT replaces the whole set and answers with it;
 * PUT /api/me/avatar/name { hedgehogName } names the hedgehog (null or blank removes the name).
 */
export interface AvatarItems {
  itemIds: string[];
  /** null = no name. Missing in answers of an older backend. */
  hedgehogName?: string | null;
}

/** Answer of buyer register (201) and login (200). */
export interface BuyerSessionResponse {
  /** One of email / phone is set (the login), the other is null (ADR-0016). */
  email: string | null;
  phone: string | null;
  name: string | null;
}

/**
 * POST /api/buyer/register (US-02, ADR-0016): fields in form order. `login` is «Email або номер
 * телефону» as typed; the server decides which it is and normalizes it. `name` is required
 * (1–50 characters after trimming).
 */
export interface BuyerRegisterRequest {
  name: string;
  login: string;
  password: string;
}

/**
 * PATCH /api/me/profile (api.md §2.3): name, email and phone are sent every time; null (or
 * blank) email / phone removes it, but one must stay. `currentPassword` only when the email or
 * the phone changes. Answer: BuyerMe.
 */
export interface BuyerProfileRequest {
  name: string;
  email: string | null;
  phone: string | null;
  /** "YYYY-MM-DD", from 1900-01-01 to today; null clears it (ADR-0027). No password needed. */
  birthDate: string | null;
  currentPassword: string | null;
}

/**
 * POST /api/buyer/password-reset/request (api.md §2.3): always 200. A 6-digit code is created if
 * the email has an account (15 min, one use, 5 wrong tries).
 */
export interface BuyerPasswordResetRequest {
  email: string;
}

/** The answer: DEMO (no email is sent) — the code for an existing account, otherwise null. */
export interface BuyerPasswordResetRequested {
  demoCode: string | null;
}

/**
 * POST /api/buyer/password-reset/confirm: 204; the password is changed and every session of the
 * buyer ends. Wrong, expired, used or replaced code, or an unknown email → 400 RESET_CODE_INVALID.
 */
export interface BuyerPasswordResetConfirmRequest {
  email: string;
  code: string;
  newPassword: string;
}

/** POST /api/me/password (api.md §2.3): 204; the buyer's other sessions end. */
export interface BuyerPasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/**
 * PUT /api/brand/profile. No `contactName` since 2026-12-02 (the profile page no longer edits it):
 * the server keeps the stored value when the field is left out.
 */
export interface BrandProfileRequest {
  name: string;
  /** Optional in the profile; null clears it. https:// with a domain, ≤ 2048. */
  websiteUrl: string | null;
  /** The brand's product feed (ADR-0017): https://, on the website's domain; null clears it. */
  feedUrl: string | null;
  logoImageId: string | null;
  logoUrl: string | null;
  consentGiven: boolean;
  /**
   * Store cities (data-model.md §2.7): city-directory keys, ≤ 30; [] = online only. Left out,
   * the server keeps the stored ones (the consent and feed saves don't send them).
   */
  storeCities?: string[];
  /**
   * The (first) photo of the brand's slide in the home page's hero carousel: https:// or
   * /api/images/{id} of the brand's own upload, ≤ 2048. Left out or null, the server keeps the
   * stored one; "" clears it.
   */
  heroPhotoUrl?: string | null;
  /** ADR-0032: how the slide looks; left out or null keeps the stored mode. */
  heroMode?: HeroMode | null;
  /** ADR-0032: the second photo of PAIR, like heroPhotoUrl. */
  heroPhotoUrl2?: string | null;
}

/**
 * ADR-0032 «Банер бренду: три режими»: AUTO «FULLA обере сама» (two photos of its cards), WIDE
 * «Одне горизонтальне» (heroPhotoUrl), PAIR «Два вертикальні» (heroPhotoUrl + heroPhotoUrl2).
 */
export type HeroMode = "AUTO" | "WIDE" | "PAIR";

/** GET and PUT /api/brand/profile; `name` is null while the state is INCOMPLETE. */
export interface BrandProfileResponse {
  /** The contact person; null for brands registered before it was asked (2026-11-30). */
  contactName: string | null;
  name: string | null;
  websiteUrl: string | null;
  logoImageId: string | null;
  logoUrl: string | null;
  consentGiven: boolean;
  logoDisplayUrl: string | null;
  consentGivenAt: string | null;
  consentText: string | null;
  state: ProfileState;
  /** ADR-0017: the product feed, or null. */
  feedUrl: string | null;
  /** The verified domain of `websiteUrl` (e.g. «goldi.ua»); null while it is not verified. */
  siteDomain: string | null;
  siteVerifiedAt: string | null;
  /** For the meta tag or the fulla-verification.txt file; null from an older backend. */
  verificationToken: string | null;
  /** Store cities in directory order; [] = online only (missing from an older backend). */
  storeCities?: string[];
  /** The (first) photo of the brand's hero slide, or null (missing from an older backend). */
  heroPhotoUrl?: string | null;
  /** ADR-0032: the hero mode (missing from an older backend = AUTO). */
  heroMode?: HeroMode;
  /** ADR-0032: the second photo of PAIR, or null. */
  heroPhotoUrl2?: string | null;
}

/**
 * Clothing category key (ADR-0019, api.md §2.2), the fixed list in its display order
 * (shared/categories.ts holds the same list; the Ukrainian names are in messages.uk.ts).
 */
export type ProductCategory =
  | "tops"
  | "shirts"
  | "knitwear"
  | "dresses"
  | "skirts"
  | "trousers"
  | "shorts"
  | "jackets"
  | "outerwear"
  | "suits"
  | "jumpsuits"
  | "home"
  | "other";

/** Card as buyers see it (api.md §2.2). */
export interface PublicCard {
  id: string;
  name: string;
  brandName: string;
  priceUah: number;
  /** `/api/images/{id}` or the brand's `https://` URL. */
  photoUrl: string;
  productUrl: string;
  /**
   * ADR-0019: the server always sends it. Optional here only because cards saved in
   * localStorage before 2026-11-29 (and the demo data) have none: read it with
   * `categoryOf()` (shared/categories.ts), which treats a missing key as "other".
   */
  category?: ProductCategory;
  /**
   * Who the card is for; a UNISEX card is in neither section («Жіноче» / «Чоловіче»), only where no gender is chosen. The server
   * always sends it; optional for cards saved in localStorage before it existed (= UNISEX).
   */
  gender?: ProductGender;
}

/** Who a card is for (products.gender); in the URL lowercase: ?gender=women|men. */
export type ProductGender = "WOMEN" | "MEN" | "UNISEX";

/** GET /api/feed/categories: the categories with Published cards in each section. */
export interface SectionCategories {
  women: ProductCategory[];
  men: ProductCategory[];
}

/**
 * GET /api/catalog/counts: the Published cards per category in each section (only that gender,
 * no unisex); a category without cards is left out. The server keeps it 5 minutes.
 */
export interface CatalogCounts {
  women: Partial<Record<ProductCategory, number>>;
  men: Partial<Record<ProductCategory, number>>;
}

/** One size of a product and whether it is in stock (api.md §2.2, imported cards only). */
export interface ProductSize {
  label: string;
  available: boolean;
  /**
   * The exact number of items left in this size, only when the source states it (api.md §2.2).
   * Absent = unknown: never treat it as 0, never derive it from anything else.
   */
  quantity?: number;
}

/**
 * One colour of a product: a name for the tooltip and a `#rrggbb` swatch (api.md §2.2,
 * imported cards only). `hex` is null when the importer doesn't know the colour name.
 */
export interface ProductColor {
  name: string;
  hex: string | null;
}

/**
 * Card of the swipe feed (api.md §2.2): `PublicCard` plus optional details. Only cards from
 * the dev-only demo import (ADR-0014) have them; brand-made cards never do. The UI shows each
 * block only when it is present. The demo data (`features/feed/demoFeed.ts`) fills them too.
 */
export type FeedCard = PublicCard & {
  /**
   * Store cities of the card's brand (api.md §2.2, data-model.md §2.7): city-directory keys.
   * The server always sends it ([] = online only); optional for cards saved before 2026-11-30.
   */
  brandStoreCities?: string[];
  /**
   * ADR-0020: the collection of a marketplace brand («Всі. Свої» → «SIL'», «Tim Faden», …).
   * Only on such cards; left out for every other card (and in data saved before 2026-12-05).
   */
  collectionName?: string;
  sizes?: ProductSize[];
  colors?: ProductColor[];
  material?: string;
  description?: string;
  /**
   * When the card was (last) published, ISO-8601 UTC (api.md §2.2, 2026-12-01): «Спочатку
   * нові» in the catalogue. Left out for a card that isn't published.
   */
  publishedAt?: string;
  /**
   * ADR-0036 «Новинки»: when the card was published for the FIRST time, ISO-8601 UTC. Never
   * reset (a republish or a re-import moves `publishedAt` only). Left out for a card never published.
   */
  firstPublishedAt?: string;
  /**
   * ADR-0036: the server's ONE rule — first published within the last 14 days
   * (`AppConfig.newArrivalDays`). Optional for data saved before it.
   */
  isNew?: boolean;
  /** Until when the card is new (firstPublishedAt + 14 days); left out without firstPublishedAt. */
  newUntil?: string;
  /**
   * Colour switching (api.md §2.2, 2026-12-10): the model this card is one colour of, the same
   * opaque text on each of its colours. Left out for a card that is no colour of a model. The
   * catalogue and the swipe feed show one card per model.
   */
  modelKey?: string;
  /** The model's colours, this card's included (only with `modelKey`). */
  modelColors?: ModelColor[];
  /** Product reviews: how many are published; left out without reviews. */
  reviewsCount?: number;
  /** Their average rating, one decimal (4.6); only with `reviewsCount`. */
  ratingAverage?: number;
} & CardSale;

/**
 * «Знижки й акції»: a brand's sale on a public card. The three fields are present only while a
 * sale is on; `priceUah` is always the price to pay now. After `saleEndsAt` the server sends the
 * old price as `priceUah` and leaves them out.
 */
export interface CardSale {
  /** > priceUah: the price before the sale. */
  oldPriceUah?: number;
  /** Math.round((old − price) × 100 / old), e.g. 25. */
  discountPercent?: number;
  /** ISO-8601 instant; left out when the sale has no end date. */
  saleEndsAt?: string;
}

/** GET /api/sales/summary: Published cards on sale now (the menus show «Акції» when > 0). */
export interface SalesSummary {
  count: number;
}

/** POST /api/feed/lucky and GET /api/feed/lucky: «Щасливий свайп» (buyers only). */
export interface LuckyOffer {
  productId: string;
  percent: number;
  /** ISO-8601 instant. */
  expiresAt: string;
}

export interface LuckyOfferResponse {
  offer: LuckyOffer | null;
}

/** GET /api/buyer/favorites/price-drops: favourites cheaper now than at the like. */
export interface PriceDrop {
  productId: string;
  priceAtLikeUah: number;
  priceUah: number;
  dropUah: number;
}

export interface PriceDropsResponse {
  items: PriceDrop[];
}

export type BonusReason = "CASHBACK" | "SPENT" | "REFUND";

export interface BonusEntry {
  /**
   * The contract does not say whether SPENT comes negative: the UI shows Math.abs() with the sign
   * of `reason` (SPENT −, CASHBACK and REFUND +), so either works.
   */
  amountUah: number;
  reason: BonusReason;
  orderNumber?: string;
  createdAt: string;
}

/** GET /api/buyer/bonuses: the balance and the history, newest first. */
export interface BonusAccount {
  balanceUah: number;
  history: BonusEntry[];
}

/** One product of GET /api/feed/signals: its likes in the last 24 hours (ADR-0031 п. 6). */
export interface PopularProduct {
  productId: string;
  likes: number;
}

/**
 * GET /api/feed/signals?place= (ADR-0031): the «сезонний профіль» of the buyer's place — the
 * season, the weather class of today's forecast (null when there is none) and rain — and the
 * products liked in the last 24 hours. Never coordinates or temperatures.
 */
export interface FeedSignals {
  season: "WINTER" | "SPRING" | "SUMMER" | "AUTUMN";
  weather: "COLD" | "HOT" | "MILD" | null;
  rain: boolean;
  popular: PopularProduct[];
}

/** POST /api/feed/likes: one anonymous like (a favourite added or a swipe right). */
export interface ProductLikeRequest {
  productId: string;
}

/** One swiped product of a buyer (ADR-0031 п. 3): when it was liked or skipped, ISO-8601 UTC. */
export interface SwipeItem {
  productId: string;
  swipedAt: string;
}

/** GET / POST /api/me/swipes: the buyer's swipes of the last 14 days (POST: after the merge). */
export interface SwipesResponse {
  items: SwipeItem[];
}

/**
 * GET /api/products/{id}/complete-the-look («Доповни образ» in the try-on window, api.md §2.2):
 * up to six Published, in-stock cards that go with the product, best first; [] when none do.
 */
export interface CompleteTheLookResponse {
  items: FeedCard[];
}

/* ---------- «Для тебе» (GET / POST /api/recommendations) ---------- */

/** Why a row is there: a liked category, the last purchase, a brand liked often. */
export type RecommendationKind = "LIKED" | "BOUGHT" | "BRAND";

/** The filters of «Усі →»: catalogue keys; a missing one is no filter. */
export interface RecommendationFilters {
  category?: ProductCategory;
  /** A brand key (as in GET /api/brands). */
  brand?: string;
  /** A colour family key (as the catalogue's ?color=). */
  color?: string;
}

export interface RecommendationRow {
  kind: RecommendationKind;
  title: string;
  subtitle: string;
  /** LIKED: the last liked thing of the group; BOUGHT: the thing bought. */
  sourceProduct?: FeedCard;
  brandName?: string;
  /** BRAND: the brand's logo, when it has one. */
  brandLogoUrl?: string;
  filters: RecommendationFilters;
  /** 5–10 Published, in-stock cards. */
  items: FeedCard[];
}

export interface RecommendationsResponse {
  /** At most 4; [] when there is nothing to go on yet. */
  rows: RecommendationRow[];
}

/** A guest's POST /api/recommendations: the browser's likes (oldest first, ≤ 50) and skips (≤ 500). */
export interface RecommendationsGuestRequest {
  likedIds: string[];
  skippedIds?: string[];
}

/**
 * One colour of a model (FeedCard.modelColors). `productId` and `photoUrl` are null for a colour
 * without a card of its own (shown, not clickable). A colour that can't be ordered now has
 * `available: false`; when its card is not in the feed, it comes with its own `name`,
 * `priceUah`, `productUrl` and `sizes`.
 */
export interface ModelColor {
  /** The colour name in lower case: unique within the model. */
  colorKey: string;
  label: string;
  hex: string | null;
  productId: string | null;
  photoUrl: string | null;
  available: boolean;
  name?: string;
  priceUah?: number;
  productUrl?: string;
  sizes?: ProductSize[];
}

/**
 * GET /api/feed?limit=&cursor=&brand= (api.md §2.2 «Feed pages»): one page of the feed. With
 * `brand` (a `BrandSummary.key`), only that brand's cards, and `total` counts only them.
 */
export interface FeedPageResponse {
  items: FeedCard[];
  /** The `cursor` of the next page; null on the last one. */
  nextCursor: string | null;
  /** All Published cards (of the brand, with `brand`) when the page was read. */
  total: number;
}

/** `sort` of GET /api/search (api.md §2.2 «Search», ADR-0025). */
/** `random` needs `seed` (an unsigned 32-bit integer): one order per seed (ADR-0025). */
export type SearchSort =
  | "relevance"
  | "price_asc"
  | "price_desc"
  | "newest"
  | "random"
  /** «Найбільша знижка»: the biggest `discountPercent` first (ties: newest). */
  | "discount";

/** What the filter panel offers for a search: over every match, before the filters. */
export interface SearchFacets {
  /** `key` = brandKey (the ?brand= value), `label` = the most frequent spelling. */
  brands: { key: string; label: string; count: number }[];
  categories: { key: ProductCategory; count: number }[];
  /** `key` = sizeKey of a size in stock. */
  sizes: { key: string; count: number }[];
  /**
   * Colours of FULLA's fixed list (shared/colors.ts), counted over the matches that pass the
   * OTHER filters; a base colour counts its shades too. In the list's order.
   */
  colors: { key: ColorKey; count: number }[];
  /**
   * The four seasons in the year's order, each counted over the matches that pass the OTHER
   * filters; an all-season card (one that fits no season) counts in every season. Optional:
   * an older server has none.
   */
  seasons?: {
    key: "WINTER" | "SPRING" | "SUMMER" | "AUTUMN";
    count: number;
  }[];
  price: { min: number; max: number } | null;
}

/**
 * GET /api/search?page=&pageSize=: one numbered page of matching Published cards, in the feed's
 * card format (`pageSize` 1…60, default 36).
 */
export interface SearchPageResponse {
  items: FeedCard[];
  /** From 1. */
  page: number;
  pageSize: number;
  /** Cards that match the query and the filters. */
  totalItems: number;
  /** ⌈totalItems / pageSize⌉; 0 when nothing matches. */
  totalPages: number;
  facets: SearchFacets;
  /**
   * With `new=true` only (ADR-0036): the days the results cover — 14, or 30 while fewer than 12
   * cards are new («за останній місяць»).
   */
  newWindowDays?: number;
}

/** GET /api/search/suggest: what the search box offers while the buyer types. */
export interface SearchSuggestions {
  /** ≤ 5 completions of the typed text, lower case («бежевий тренч»), best first. */
  queries: string[];
  /** ≤ 3; `collection` is set for a collection of a marketplace brand (ADR-0020). */
  brands: {
    key: string;
    name: string;
    collection: string | null;
    productCount: number;
  }[];
  /** ≤ 3, most matches first. */
  categories: { key: ProductCategory; count: number }[];
  /** ≤ 3, best first. */
  products: FeedCard[];
  /** All the matches: «Усі N результатів». */
  total: number;
}

/**
 * The whole feed as the client keeps it (the ["feed"] query): every card read so far. While the
 * pages are still coming, `complete` is false and `total` says how many there will be. Data
 * without these fields (tests, saved data) counts as complete.
 */
export interface FeedResponse {
  items: FeedCard[];
  total?: number;
  complete?: boolean;
}

/**
 * GET /api/brands (api.md §2.2, ADR-0015): brands that have Published cards. `key` is the
 * catalogue's brand key; `logoUrl` is `/api/images/{id}`, an `https://` URL or null (no consent,
 * no logo, or an imported brand outside the dev demo).
 */
export interface BrandSummary {
  key: string;
  name: string;
  logoUrl: string | null;
  productCount: number;
  /** Store cities of the brand (data-model.md §2.7); [] = online only. */
  storeCities?: string[];
  /**
   * The background of the tile's logo area: `"dark"` for a white logo, or the logo's own colour
   * `"#rrggbb"`, of a demo-import source (`logo-background` of its config, ADR-0015 + addendum
   * 2026-11-30); else `"light"` (white). Missing = `"light"`.
   */
  logoBackground?: LogoBackground;
  /**
   * Clicks of the last 30 days: taps on the brand's tile and «Перейти на сайт бренду»
   * (POST /api/brands/clicks). Missing (an older server) = 0.
   */
  clicks30d?: number;
  /** When the brand appeared in FULLA (registration / first import), ISO-8601 UTC. */
  firstSeenAt?: string;
  /**
   * Optional, for the brand's slide of the «Бренди» carousel on the home page: the campaign
   * photo (a model on a transparent PNG; `https://` or `/api/images/…`). Missing or null → the
   * slide shows the brand's logo. Not sent by the server yet (no data source).
   */
  campaignPhotoUrl?: string | null;
  /** Optional: the collection line under the name on that slide; missing → no line. */
  campaignCollection?: string | null;
  /** Kept for older clients: the first of `heroPhotoUrls`, or null. */
  heroPhotoUrl?: string | null;
  /**
   * ADR-0032: how the brand's hero slide looks. WIDE / PAIR only for a consented registered
   * brand with the photos its mode needs; else AUTO (missing from an older backend = AUTO).
   */
  heroMode?: HeroMode;
  /** ADR-0032: the brand's own photos in its order: 1 for WIDE, 2 for PAIR, [] for AUTO. */
  heroPhotoUrls?: string[];
}

/** POST /api/brands/clicks: one click on a brand (its key or name; the server normalises it). */
export interface BrandClickRequest {
  key: string;
}

/** Background of a brand logo on its tile (GET /api/brands): white, dark or `#rrggbb`. */
export type LogoBackground = "light" | "dark" | `#${string}`;

/** Card as its brand sees it in the cabinet (api.md §2.1, §4.1). */
export type BrandCard = PublicCard & {
  photoImageId: string | null;
  status: "DRAFT" | "PUBLISHED";
  publishedAt: string | null;
  /** ADR-0036: the first publication (never reset); left out for a card never published. */
  firstPublishedAt?: string;
  /** ADR-0036: «Новинка до ДД.ММ» in the cabinet while true (see FeedCard); always sent. */
  isNew?: boolean;
  /** Until when it is new; left out for a card never published. */
  newUntil?: string;
  createdAt: string;
  /** Only on a card imported from the brand's site (ADR-0017): where it was read. */
  sourceUrl?: string;
  /** Only on an imported card: the fields the brand changed by hand (imports keep them). */
  editedFields?: EditedField[];
  /**
   * «Немає на сайті» (ADR-0017): since when a complete sync no longer finds the card on the
   * brand's site. Left out while the site lists it. Such a card is a DRAFT that can't be published.
   */
  notOnSiteSince?: string;
  /**
   * Where an imported card comes from: the brand's site (ADR-0017) or its CSV file (addendum
   * (3)); left out for a hand-made card. On a CSV card `notOnSiteSince` means «Немає у файлі».
   */
  importSource?: "SITE" | "CSV";
  /** «Знижки й акції»: the price before the sale (> priceUah), or null. */
  oldPriceUah?: number | null;
  /** "YYYY-MM-DD": the sale lasts to the end of that day (Kyiv); null = no end date. */
  saleEndsOn?: string | null;
};

/** Why a row of the brand's CSV file was not imported (api.md §2.1, POST /api/brand/import/csv). */
export type CsvRowCode =
  | "MISSING_COLUMN"
  | "NO_SKU"
  | "SKU_TOO_LONG"
  | "DUPLICATE_SKU"
  | "NO_NAME"
  | "NAME_TOO_LONG"
  | "NO_CATEGORY"
  | "UNKNOWN_CATEGORY"
  | "NO_PRICE"
  | "BAD_PRICE"
  | "BAD_OLD_PRICE"
  | "OLD_PRICE_NOT_HIGHER"
  /** «Акція до»: not YYYY-MM-DD / DD.MM.YYYY, or without «Стара ціна». */
  | "BAD_SALE_END"
  | "NO_LINK"
  | "BAD_LINK"
  | "NO_PHOTO"
  | "PHOTO_NOT_HTTPS"
  | "PHOTO_NOT_IMAGE"
  | "DESCRIPTION_TOO_LONG"
  | "NOT_SAVED";

/** One problem of the file: the spreadsheet row (1 = the header) and the column's title. */
export interface CsvRowError {
  row: number;
  column: string | null;
  code: CsvRowCode;
}

/** 200 of POST /api/brand/import/csv: what the upload did. */
export interface CsvImportReport {
  /** Product rows in the file (blank rows not counted). */
  rows: number;
  created: number;
  updated: number;
  unchanged: number;
  /** Rows with problems: not imported. */
  skipped: number;
  /** The brand's CSV cards the file left out: now «Немає у файлі». */
  notInFile: number;
  /** Of them, how many were published (out of the feed now). */
  unpublished: number;
  /** Photos accepted without the check (the time ran out). */
  photosUnchecked: number;
  errors: CsvRowError[];
}

/** A field of an imported card that the brand edited by hand (api.md §2.1). */
export type EditedField = "name" | "priceUah" | "photo" | "productUrl";

/** PUT /api/brand/products/{id}: the same body as create (only a Draft can be edited). */
export type UpdateProductRequest = CreateProductRequest;

/** POST /api/brand/products/publish (ADR-0017). */
/** POST /api/brand/products/unpublish (US-31 CL): the IDs back to Draft and the rest. */
export interface BulkUnpublishResponse {
  unpublishedIds: string[];
  skippedIds: string[];
}

export interface BulkPublishResponse {
  publishedIds: string[];
  skippedIds: string[];
}

/** POST /api/brand/site/verify (ADR-0017). */
export interface SiteVerifyResponse {
  siteDomain: string;
  siteVerifiedAt: string;
  method: "META_TAG" | "FILE" | "EMAIL_DOMAIN";
}

/** GET /api/brand/import/status and POST /api/brand/import (ADR-0017, api.md §2.1). */
/** The reasons of `total − imported` of an import (api.md ImportStatus, ADR-0017). */
export interface ImportSkippedBy {
  notClothing: number;
  soldOut: number;
  notUah: number;
  noPhoto: number;
  other: number;
}

export interface ImportStatus {
  status: "IDLE" | "RUNNING" | "DONE" | "FAILED";
  /** YML (2026-12-02): a Rozetka / Prom YML feed (ADR-0017, addendum (2)). */
  method: "FEED" | "YML" | "SHOPIFY" | "SITEMAP" | null;
  startedAt: string | null;
  finishedAt: string | null;
  lastSuccessAt: string | null;
  /** When the last successful sync finished («Оновлено: …»); the same moment as lastSuccessAt. */
  lastSyncedAt: string | null;
  /** When the next import may start (10 min after the last start). */
  nextAllowedAt: string | null;
  found: number;
  created: number;
  updated: number;
  skipped: number;
  hidden: number;
  /** Products the listing (the brand's feed) names in all (2026-12-02). */
  total: number;
  /** Of them, in FULLA now: new, changed or unchanged cards. */
  imported: number;
  /** Why the rest were not imported. */
  skippedBy: ImportSkippedBy;
  errorCode: ErrorCode | null;
  /** False only in demo mode (profile dev): no ownership check, no verification step. */
  verificationRequired: boolean;
  /** `!verificationRequired`. */
  demoMode: boolean;
  /**
   * The last run asked the feed with If-None-Match / If-Modified-Since and got 304: nothing was
   * read or re-imported (ADR-0017, addendum 2026-12-02 (4)).
   */
  feedNotModified: boolean;
  /** With `feedNotModified`: when the feed was last downloaded and imported; else null. */
  feedUnchangedSince: string | null;
}

/** POST /api/brand/products — exactly one of photoImageId / photoUrl is set (api.md §4.1). */
export interface CreateProductRequest {
  name: string;
  /** ADR-0019: optional in the contract; the cabinet form always sends it. */
  category?: ProductCategory;
  /** «Для кого»; optional in the contract (create: guessed from the name, edit: kept). */
  gender?: ProductGender;
  priceUah: number;
  photoImageId: string | null;
  photoUrl: string | null;
  productUrl: string;
  /** «Знижки й акції»: optional; must be > priceUah (400 CARD_INVALID_OLD_PRICE). */
  oldPriceUah?: number | null;
  /** Optional "YYYY-MM-DD"; only with `oldPriceUah`. */
  saleEndsOn?: string | null;
}

/** POST /api/images (api.md §2.1). */
export interface ImageUploadResponse {
  id: string;
  url: string;
}

/* ---------- Checkout on the platform (ADR-0029), only while checkoutEnabled ---------- */

/** GET /api/config: the backend flags. */
export interface AppConfig {
  checkoutEnabled: boolean;
  /**
   * ADR-0033: promo codes, bonuses, «Щасливий свайп», FULLA+ −5 % (FULLA's money). Off while the
   * money goes to each brand's LiqPay; optional for an older backend (then off).
   */
  platformFundedDiscounts?: boolean;
  /** Until when FULLA is free for brands (/terms), "YYYY-MM-DD"; null = not announced. */
  freeUntil?: string | null;
  /** ADR-0036: a card is new this many days after its first publication (14). */
  newArrivalDays?: number;
  /**
   * FULLA_PUBLIC_BASE_URL, without a trailing «/»: the QR code of a payment points there, so a
   * phone can open it; optional for an older backend (then the page's own origin).
   */
  publicBaseUrl?: string;
}

/** One size of a card; `stock` left out = «під замовлення / уточнюється». */
export interface ProductVariant {
  id: string;
  size: string;
  color: string;
  sku?: string;
  stock?: number;
  available: boolean;
}

/**
 * GET /api/products/{id}/variants. `purchasable: false` = buy on the brand's site only.
 * `paymentReady: false` (ADR-0033) = the brand takes neither cards nor COD yet: «В кошик» is
 * shown disabled with «Бренд ще не налаштував оплату».
 */
export interface PublicVariants {
  productId: string;
  purchasable: boolean;
  variants: ProductVariant[];
  paymentReady?: boolean;
  /** «Під мої мірки» (api.md §2.8): present only while the brand sews this card. */
  tailoring?: PublicTailoring;
}

/** A measurement key (shared/tailoring/measurements.ts: the one list, cm, with ranges). */
export type MeasurementKey =
  "height" | "chest" | "waist" | "hips" | "sleeve" | "inseam" | "shoulders";

/** Centimetres by key (whole or half). */
export type MeasurementValues = Partial<Record<MeasurementKey, number>>;

/** The card's «Під мірки» line: what to add, the surcharge, the sewing days, what to ask. */
export interface PublicTailoring {
  variantId: string;
  surchargeUah: number;
  leadTimeMinDays: number;
  leadTimeMaxDays: number;
  requiredMeasurements: MeasurementKey[];
}

/** GET/PUT /api/brand/products/{id}/tailoring («Пошиття під мірки» in the cabinet). */
export interface TailoringSettings {
  enabled: boolean;
  surchargeUah: number;
  leadTimeMinDays: number | null;
  leadTimeMaxDays: number | null;
  requiredMeasurements: MeasurementKey[];
}

/** GET/PUT /api/me/measurements («Мої мірки»); `{}` while none are saved. */
export interface SavedMeasurements {
  measurements: MeasurementValues;
  updatedAt?: string;
}

/** GET/PUT /api/brand/products/{id}/variants. */
export interface BrandVariants {
  variants: ProductVariant[];
}

/** One line of the brand's «Залишки» form; `stock: null` = під замовлення. */
export interface VariantInput {
  size: string;
  color?: string;
  sku?: string | null;
  stock: number | null;
}

/** Why a cart line can't be ordered now (api.md «Unavailable cart lines»); not an ErrorCode. */
export type CartUnavailableReason =
  | "WITHDRAWN"
  | "BRAND_UNAVAILABLE"
  | "OUT_OF_STOCK"
  | "COLOR_OUT_OF_STOCK"
  | "SIZE_OUT_OF_STOCK"
  | "NOT_ENOUGH_QUANTITY"
  /** «Під мірки»: the brand no longer sews this card. */
  | "TAILORING_OFF"
  /** «Під мірки»: the brand now asks a measurement the line lacks («Змінити»). */
  | "MEASUREMENTS_REQUIRED";

export interface CartLine {
  variantId: string;
  productId: string;
  name: string;
  brandName: string;
  photoUrl: string | null;
  /** The brand's product page, exactly as stored: links go through withUtm(). */
  productUrl: string;
  size: string;
  color: string;
  priceUah: number;
  /** «Знижки й акції»: present only while the brand's sale is on. */
  oldPriceUah?: number;
  discountPercent?: number;
  quantity: number;
  lineTotalUah: number;
  /** How many are left, when known (with NOT_ENOUGH_QUANTITY: how many it can be reduced to). */
  stock?: number;
  /** It goes into the order; false = it stays in the cart, `unavailableReason` says why. */
  available: boolean;
  unavailableReason?: CartUnavailableReason;
  /** «Під мірки» (api.md §2.8): sewn to `measurements`; `priceUah` includes the surcharge. */
  tailored?: boolean;
  measurements?: MeasurementValues;
  measurementComment?: string;
  leadTimeMinDays?: number;
  leadTimeMaxDays?: number;
  requiredMeasurements?: MeasurementKey[];
}

export interface CartBrandGroup {
  brandName: string;
  items: CartLine[];
  subtotalUah: number;
}

/**
 * GET /api/cart and the answer of every cart change. The sums count the available lines only;
 * `readyForCheckout` = at least one available line (the order is made of them).
 */
export interface Cart {
  groups: CartBrandGroup[];
  totalUah: number;
  itemCount: number;
  readyForCheckout: boolean;
}

export type DeliveryMethod = "NP_WAREHOUSE" | "NP_POSTOMAT" | "NP_COURIER";
export type PaymentMethod = "CARD" | "COD";
export type PaymentStatus = "PENDING" | "PAID" | "FAILED" | "REFUNDED" | "COD";
export type BrandOrderStatus =
  "NEW" | "CONFIRMED" | "SHIPPED" | "DELIVERED" | "CANCELLED";

export interface NpCity {
  ref: string;
  name: string;
  area: string;
}

export interface NpWarehouse {
  ref: string;
  name: string;
  number: string;
  type: "WAREHOUSE" | "POSTOMAT";
}

/** GET /api/delivery/cities, /warehouses; `mock: true` = the built-in development list. */
export interface Found<T> {
  items: T[];
  mock: boolean;
}

/** POST /api/checkout/orders. */
export interface PlaceOrderRequest {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  deliveryMethod: DeliveryMethod;
  cityRef: string;
  cityName: string;
  warehouseRef: string | null;
  warehouseName: string | null;
  address: string | null;
  paymentMethod: PaymentMethod;
  /** Must equal the quote's `totalUah` (otherwise 409 PRICE_CHANGED). */
  expectedTotalUah: number;
  acceptTerms: boolean;
  /** The applied promo code, or null. */
  promoCode?: string | null;
  /** «Списати бонуси». */
  useBonuses?: boolean;
}

/* ---------- «Знижки й акції»: the checkout quote ---------- */

/** In this order: «Щасливий свайп», the promo code, FULLA+, bonuses. */
export type DiscountKind = "LUCKY" | "PROMO" | "PLUS" | "BONUS";

export interface Discount {
  kind: DiscountKind;
  amountUah: number;
  percent?: number;
  /** PROMO: the code, UPPER case. */
  code?: string;
}

/** POST /api/checkout/quote body. */
export interface QuoteRequest {
  promoCode: string | null;
  useBonuses: boolean;
}

/** POST /api/checkout/promo body: checks the code (404 / 409 PROMO_…). */
export interface PromoRequest {
  code: string;
  useBonuses: boolean;
}

/** The server's price of the cart: every discount is computed there. */
export interface Quote {
  /** The cart lines at their current (sale) prices. */
  itemsUah: number;
  /** What brand sales save against the old prices (info only, 0 if none). */
  saleSavingsUah: number;
  /** In order. */
  discounts: Discount[];
  /** What will be charged: sent as `expectedTotalUah`. */
  totalUah: number;
  /** The applied code, UPPER case. */
  promoCode?: string;
  /** Buyers only; `maxUah` = what can be spent now. */
  bonuses?: { balanceUah: number; maxUah: number };
  /** ADR-0033: the methods every brand of the cart accepts (card first); optional for older servers. */
  paymentMethods?: PaymentMethod[];
}

/**
 * PUT /api/me/delivery-profile: «Дані для доставки» of a logged-in buyer, the recipient and
 * delivery fields of PlaceOrderRequest (the same rules). No email: it is the account's.
 */
export interface DeliveryProfileRequest {
  firstName: string;
  lastName: string;
  phone: string;
  deliveryMethod: DeliveryMethod;
  cityRef: string;
  cityName: string;
  warehouseRef: string | null;
  warehouseName: string | null;
  address: string | null;
}

/** GET (200; 204 = none yet) and PUT /api/me/delivery-profile: the saved, normalized profile. */
export interface DeliveryProfile extends DeliveryProfileRequest {
  /** "+380XXXXXXXXX". */
  phone: string;
  updatedAt: string;
}

/** Where to pay: a GET of `url`, or a form POST of `fields` to `url`. */
export interface PaymentRedirect {
  url: string;
  method: "GET" | "POST";
  fields: Record<string, string>;
}

/** One brand's payment of a card order («Оплата 1 з 2: <бренд>», ADR-0033). */
export interface BrandPayment {
  brandOrderId: string;
  brandName: string;
  amountUah: number;
  paymentStatus: PaymentStatus;
}

export interface PlacedOrder {
  orderNumber: string;
  paymentStatus: PaymentStatus;
  totalUah: number;
  /** A card order: the first brand's payment. */
  payment?: PaymentRedirect;
  /** Every brand's part, in the order they are paid. */
  brandPayments?: BrandPayment[];
}

/** POST /api/checkout/orders/{number}/pay body: which part; none = the next unpaid one. */
export interface PayRequest {
  brandOrderId?: string;
}

export interface OrderContact {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
}

export interface OrderDelivery {
  method: DeliveryMethod;
  cityName: string;
  warehouseName?: string;
  address?: string;
}

export interface OrderItem {
  productId: string;
  name: string;
  size: string;
  color?: string;
  sku?: string;
  photoUrl?: string;
  priceUah: number;
  quantity: number;
  /** «Під мірки» (api.md §2.8): the buyer's measurements, comment and the sewing days. */
  tailored?: boolean;
  measurements?: MeasurementValues;
  measurementComment?: string;
  leadTimeMinDays?: number;
  leadTimeMaxDays?: number;
}

export interface BrandOrderView {
  id: string;
  brandName: string;
  status: BrandOrderStatus;
  subtotalUah: number;
  /** ADR-0033: each brand's part is paid separately (optional for older servers). */
  paymentStatus?: PaymentStatus;
  /** What is paid for this part. */
  amountUah?: number;
  /** While its payment is PENDING: until when its stock waits. */
  reservedUntil?: string;
  ttn?: string;
  trackingUrl?: string;
  cancelReason?: string;
  items: OrderItem[];
}

/** GET /api/checkout/orders/{number}, GET /api/me/orders/{number}. */
export interface OrderDetails {
  number: string;
  createdAt: string;
  contact: OrderContact;
  delivery: OrderDelivery;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  totalUah: number;
  /** «Знижки й акції»: the lines' sum and the discounts (optional for older orders/servers). */
  itemsUah?: number;
  discounts?: Discount[];
  reservedUntil?: string;
  brandOrders: BrandOrderView[];
}

/** GET /api/me/orders: newest first. */
export interface OrderSummary {
  number: string;
  createdAt: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  totalUah: number;
  itemCount: number;
  brands: {
    brandName: string;
    status: BrandOrderStatus;
    ttn?: string;
    paymentStatus?: PaymentStatus;
  }[];
}

export interface BrandOrderSummary {
  id: string;
  orderNumber: string;
  createdAt: string;
  status: BrandOrderStatus;
  subtotalUah: number;
  itemCount: number;
  buyerName: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
}

/** GET /api/brand/orders: NEW first, then newest. */
export interface BrandOrderList {
  newCount: number;
  orders: BrandOrderSummary[];
}

export interface BrandOrderDetails {
  id: string;
  orderNumber: string;
  createdAt: string;
  status: BrandOrderStatus;
  subtotalUah: number;
  contact: OrderContact;
  delivery: OrderDelivery;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  ttn?: string;
  trackingUrl?: string;
  cancelReason?: string;
  items: OrderItem[];
}

/* ---------- Payments to each brand's own LiqPay (ADR-0033) ---------- */

export type PaymentSettingsStatus =
  "NOT_CONFIGURED" | "NOT_VERIFIED" | "VERIFIED" | "ERROR";

/** GET / PUT /api/brand/payment-settings, POST …/verify. The private key only as a mask. */
export interface PaymentSettings {
  provider: "LIQPAY";
  publicKey?: string | null;
  /** «••••v9fw». */
  privateKeyMask?: string | null;
  sandbox: boolean;
  codEnabled: boolean;
  status: PaymentSettingsStatus;
  verifiedAt?: string | null;
  updatedAt?: string | null;
  /** Can the brand take cards now (verified keys, or the dev / test fake payment). */
  cardPayments: boolean;
}

/** PUT /api/brand/payment-settings. `privateKey` "" = keep the stored one; both keys "" = remove. */
export interface PaymentSettingsRequest {
  publicKey: string;
  privateKey: string;
  sandbox: boolean;
  codEnabled: boolean;
}

/** One month of «Статистика»: `month` = "YYYY-MM". */
export interface MonthStats {
  month: string;
  orders: number;
  paid: number;
  delivered: number;
  paidUah: number;
  clicks: number;
  likes: number;
}

/** GET /api/brand/stats: the last 12 months, newest first; the commission is a placeholder. */
export interface BrandStats {
  months: MonthStats[];
  commission: {
    enabled: boolean;
    ratePercent: number;
    freeUntil?: string;
    chargedUah: number;
  };
}

/** GET /api/brand/orders/report?from=&to= (Kyiv dates, inclusive). */
export interface SalesReport {
  from: string;
  to: string;
  ordersCount: number;
  itemsCount: number;
  salesUah: number;
  deliveredUah: number;
}

/**
 * FULLA+ of the logged-in buyer (ADR-0030): GET / POST / DELETE /api/me/subscription. No
 * payment yet: `demo` is always true.
 */
export interface SubscriptionStatus {
  active: boolean;
  demo: boolean;
  /** ISO-8601 UTC; null when not active. */
  startedAt: string | null;
  /** When the private try-on photo was uploaded (ISO-8601 UTC); null = no photo. */
  tryOnPhotoUploadedAt: string | null;
}

/** POST /api/me/try-on-photo (multipart: file, consent=true) → 201. */
export interface TryOnPhotoResponse {
  uploadedAt: string;
}

/**
 * How POST /api/try-on made the picture (header X-Try-On-Mode): the demo, a real model, or the
 * demo because the real service failed or is busy (fallback).
 */
export type TryOnMode = "demo" | "external" | "fallback";

/** POST /api/try-on body; the answer is the picture itself (X-Try-On-Mode: TryOnMode). */
export interface TryOnRequest {
  productId: string;
  /**
   * «Доповни образ»: the thing already tried on; the picture shows both, `productId` put on
   * top of it. Left out for one thing.
   */
  baseProductId?: string;
  /**
   * «Приміряти образ»: the things worn before `productId`, in order (2 or more; the first one
   * on the photo). Instead of `baseProductId`.
   */
  baseProductIds?: string[];
}

/* ---------- «Твій стиль» (GET / PUT /api/me/style-preferences) ---------- */

/** The style cards of /account/style. */
export type StyleKey =
  | "basic"
  | "classic"
  | "casual"
  | "sport"
  | "street"
  | "romantic"
  | "minimal"
  | "ethno"
  | "evening";

export type FitKey = "fitted" | "straight" | "oversized";

export type OccasionKey = "everyday" | "office" | "date" | "party" | "travel";

/**
 * A buyer's style preferences: what the swipe feed and «Усі товари» put first for them (a soft
 * boost, never a filter). Every list may be empty. The same shape is kept for a guest in
 * localStorage. `updatedAt` is null until saved on the server.
 */
export interface StylePreferences {
  /** Brand keys of GET /api/brands. */
  brands: string[];
  /** Colour keys of the «Колір» filter. */
  colors: string[];
  /** «Не люблю»: shown less often; never also in `colors`. */
  dislikedColors: string[];
  styles: StyleKey[];
  /** XS…XL */
  topSizes: string[];
  /** XS…XL and 24…34 */
  bottomSizes: string[];
  /** Category keys except «other». */
  categories: ProductCategory[];
  fits: FitKey[];
  occasions: OccasionKey[];
  /** Whole UAH; null = no limit. */
  budgetMinUah: number | null;
  budgetMaxUah: number | null;
  /** «Персональна стрічка» on /feed. */
  personalFeed: boolean;
  updatedAt: string | null;
}

/** PUT /api/me/style-preferences body: everything but `updatedAt`. */
export type StylePreferencesRequest = Omit<StylePreferences, "updatedAt">;

/* ---------- Product reviews (GET /api/products/{id}/reviews, /api/brand/reviews) ---------- */

/** «Як сів розмір». */
export type ReviewFit = "TRUE_TO_SIZE" | "RUNS_SMALL" | "RUNS_LARGE";
export const REVIEW_FITS: readonly ReviewFit[] = [
  "TRUE_TO_SIZE",
  "RUNS_SMALL",
  "RUNS_LARGE",
];

/** The order of «Усі відгуки». */
export type ReviewSort = "new" | "best" | "worst";

export interface ReviewSummary {
  /** Published reviews. */
  count: number;
  /** One decimal; null without reviews. */
  average: number | null;
  /** How many said each fit. */
  fit: Record<ReviewFit, number>;
}

export interface Review {
  id: string;
  /** The buyer's first name; null = «Покупець». */
  author: string | null;
  rating: number;
  text: string;
  sizeLabel: string | null;
  fit: ReviewFit | null;
  /** «Купила на FULLA»: an order with this product that is not cancelled. */
  verifiedPurchase: boolean;
  createdAt: string;
  updatedAt: string;
  brandReply: string | null;
  brandRepliedAt: string | null;
  /** Written by the buyer of this session. */
  mine: boolean;
}

export interface ReviewPage {
  summary: ReviewSummary;
  items: Review[];
  /** null on the last page. */
  nextCursor: string | null;
}

/** PUT /api/products/{id}/reviews/mine. */
/** PUT /api/products/{id}/reviews/mine: the size is the purchased one (never sent). */
export interface ReviewRequest {
  rating: number;
  text: string;
  fit: ReviewFit | null;
}

/**
 * A received order line of the buyer (only the buyer sees it): `rating` of the buyer's review of
 * the product, null while there is none (api.md §2.9).
 */
export interface PurchasedItem {
  orderItemId: string;
  orderNumber: string;
  productId: string;
  productName: string;
  photoUrl: string | null;
  sizeLabel: string;
  deliveredAt: string | null;
  rating: number | null;
}

/**
 * GET /api/me/reviewable: `toReview` — received lines without a review (one per product, latest
 * delivery first), «що я можу оцінити»; `reviewed` — lines whose product the buyer reviewed.
 */
export interface Reviewable {
  toReview: PurchasedItem[];
  reviewed: PurchasedItem[];
}

/** The cabinet's chips: «Усі», «Нові», «Без відповіді», «1–3 ★». */
export type BrandReviewFilter = "all" | "new" | "unanswered" | "low";

export interface BrandReview {
  id: string;
  productId: string;
  productName: string;
  productPhotoUrl: string | null;
  author: string | null;
  rating: number;
  text: string;
  sizeLabel: string | null;
  fit: ReviewFit | null;
  verifiedPurchase: boolean;
  createdAt: string;
  updatedAt: string;
  /** Not seen in the cabinet yet («нове»). */
  isNew: boolean;
  brandReply: string | null;
  brandRepliedAt: string | null;
}

/** The tiles of /brand/reviews (of one product with `productId`). */
export interface BrandReviewStats {
  average: number | null;
  count: number;
  new: number;
  unanswered: number;
}

export interface BrandReviewPage {
  items: BrandReview[];
  stats: BrandReviewStats;
  nextCursor: string | null;
}

/** «Підказки»: `share` (0…1) of the product's reviews say `fit`. */
export interface ReviewInsight {
  productId: string;
  name: string;
  fit: ReviewFit;
  share: number;
}

// ---------- Returns and exchanges (ADR-0034, docs/architecture/api.md §2.6) ----------

export type ReturnType = "RETURN" | "EXCHANGE";
export type ReturnReason =
  "WRONG_SIZE" | "DISLIKED" | "DEFECT" | "WRONG_ITEM" | "OTHER";
export type ReturnStatus =
  | "REQUESTED"
  | "APPROVED"
  | "REJECTED"
  | "DISPUTE"
  | "CANCELLED"
  | "SHIPPED_BACK"
  | "RECEIVED"
  | "REFUND_FAILED"
  | "REFUNDED"
  | "EXCHANGE_SHIPPED"
  | "CLOSED";
export type ReturnShippingPayer = "BUYER" | "BRAND";
export type ReturnShippingPayerSetting = "BUYER" | "BRAND" | "BRAND_IF_DEFECT";
export type ReturnActor = "BUYER" | "BRAND" | "ADMIN" | "SYSTEM";

/** GET /api/returns/eligible: a brand order a request can still be made for. */
export interface EligibleReturnOrder {
  brandOrderId: string;
  orderNumber: string;
  brandName: string;
  deliveredAt: string;
  deadline: string;
  returnableQuantity: number;
}

export interface ReturnExchangeOption {
  variantId: string;
  size: string;
  color?: string | null;
  stock?: number | null;
}

export interface ReturnOptionLine {
  orderItemId: string;
  productName: string;
  size: string;
  color?: string | null;
  photoUrl?: string | null;
  unitPriceUah: number;
  quantity: number;
  returnableQuantity: number;
  exchangeOptions: ReturnExchangeOption[];
}

/** GET /api/returns/options?brandOrderId=: what can be returned, and who pays the shipping. */
export interface ReturnOptions {
  brandOrderId: string;
  orderNumber: string;
  brandName: string;
  deliveredAt?: string | null;
  deadline?: string | null;
  open: boolean;
  paymentMethod: "CARD" | "COD";
  returnShippingPayer: ReturnShippingPayerSetting;
  shippingPayerByReason: Record<ReturnReason, ReturnShippingPayer>;
  photoRequiredFor: ReturnReason[];
  items: ReturnOptionLine[];
}

/** POST /api/returns: the part `request` (JSON) of the multipart body. */
export interface CreateReturnRequest {
  brandOrderId: string;
  type: ReturnType;
  reason: ReturnReason;
  comment?: string;
  items: {
    orderItemId: string;
    quantity: number;
    exchangeVariantId?: string;
  }[];
}

export interface ReturnSummary {
  id: string;
  status: ReturnStatus;
  type: ReturnType;
  reason: ReturnReason;
  orderNumber: string;
  brandName: string;
  itemsCount: number;
  refundAmountUah: number;
  paymentMethod: "CARD" | "COD";
  /** «Сукня · S → M × 1» of the list cards. */
  items: ReturnSummaryLine[];
  createdAt: string;
  updatedAt: string;
}

export interface ReturnSummaryLine {
  productName: string;
  size: string;
  color?: string | null;
  quantity: number;
  exchangeSize?: string | null;
  exchangeColor?: string | null;
}

/** Where the buyer sends the item back (from APPROVED on). */
export interface ReturnAddress {
  recipient: string;
  phone: string;
  city: string;
  warehouse: string;
}

export interface ReturnLine {
  orderItemId: string;
  productName: string;
  size: string;
  color?: string | null;
  photoUrl?: string | null;
  unitPriceUah: number;
  quantity: number;
  exchangeVariantId?: string | null;
  exchangeSize?: string | null;
  exchangeColor?: string | null;
}

export interface ReturnHistoryEntry {
  from?: ReturnStatus | null;
  to: ReturnStatus;
  actor: ReturnActor;
  note?: string | null;
  at: string;
}

export interface ReturnDetails {
  id: string;
  status: ReturnStatus;
  type: ReturnType;
  reason: ReturnReason;
  comment?: string | null;
  shippingPayer: ReturnShippingPayer;
  paymentMethod: "CARD" | "COD";
  refundAmountUah: number;
  orderNumber: string;
  brandOrderId: string;
  brandName: string;
  deliveredAt?: string | null;
  rejectReason?: string | null;
  disputeComment?: string | null;
  adminComment?: string | null;
  backTtn?: string | null;
  exchangeTtn?: string | null;
  returnAddress?: ReturnAddress | null;
  items: ReturnLine[];
  photos: string[];
  history: ReturnHistoryEntry[];
  refunds: {
    amountUah: number;
    result: "SUCCESS" | "FAILED" | "UNKNOWN";
    /** LiqPay's answer: the brand and the administrator only. */
    response?: string | null;
    at: string;
  }[];
  createdAt: string;
  updatedAt: string;
}

/** GET/PUT /api/cabinet/returns/settings. */
export interface ReturnSettings {
  returnShippingPayer: ReturnShippingPayerSetting;
  shippingPayerByReason: Record<ReturnReason, ReturnShippingPayer>;
  returnAddress?: ReturnAddress | null;
}

export interface ReturnSettingsRequest {
  returnShippingPayer: ReturnShippingPayerSetting;
  returnAddress: ReturnAddress | null;
}

/** POST /api/admin/returns/{id}/resolve: «На користь покупця» = APPROVE. */
export interface ResolveReturnRequest {
  decision: "APPROVE" | "REJECT";
  comment?: string;
}

export interface AdminLoginRequest {
  email: string;
  password: string;
}

// ---------- «Запитати бренд» (ADR-0035, docs/architecture/api.md §2.7) ----------

export const QUESTION_TOPICS = [
  "SIZE",
  "MATERIAL",
  "STOCK",
  "DELIVERY",
  "OTHER",
] as const;
export type QuestionTopic = (typeof QUESTION_TOPICS)[number];
export type QuestionStatus = "OPEN" | "ANSWERED" | "CLOSED";
export type QuestionAuthor = "BUYER" | "BRAND";
/** The cabinet's tabs: «Нові» (OPEN), «Відповіли», «Закриті». */
export type BrandQuestionFilter = "NEW" | "ANSWERED" | "CLOSED";

/** The product a thread is about (the mini card). */
export interface QuestionProductRef {
  id: string;
  name: string;
  photoUrl?: string | null;
  priceUah: number;
  brandName: string;
}

export interface QuestionMessage {
  id: string;
  author: QuestionAuthor;
  /** null when the administrator hid it. */
  text?: string | null;
  hidden: boolean;
  /** Written by the side that reads it. */
  mine: boolean;
  reportedByMe: boolean;
  createdAt: string;
}

export interface QuestionThread {
  id: string;
  product: QuestionProductRef;
  topic: QuestionTopic;
  status: QuestionStatus;
  /** «Олена К.», «Олена» or null («Покупець»). */
  askedBy?: string | null;
  /** OPEN and waiting for the brand for more than 24 hours. */
  overdue: boolean;
  canReply: boolean;
  messages: QuestionMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface QuestionSummary {
  id: string;
  product: QuestionProductRef;
  topic: QuestionTopic;
  status: QuestionStatus;
  askedBy?: string | null;
  /** ≤ 140 characters; null when hidden. */
  lastMessage?: string | null;
  lastAuthor: QuestionAuthor;
  /** Buyer: a brand answer not opened yet. Brand: waits for an answer. */
  unread: boolean;
  overdue: boolean;
  messagesCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AskQuestionRequest {
  productId: string;
  /** Optional: «Запитати бренд про цю річ» sends only the text (the server takes OTHER). */
  topic?: QuestionTopic;
  text: string;
}

export interface QuestionMessageRequest {
  text: string;
}

export interface BrandQuestionCounts {
  open: number;
  answered: number;
  closed: number;
  overdue: number;
}

export type QuestionReportStatus = "OPEN" | "RESOLVED";
export type QuestionReportAction = "DISMISS" | "HIDE";

export interface QuestionReport {
  id: string;
  status: QuestionReportStatus;
  resolution?: "DISMISSED" | "HIDDEN" | null;
  reporterType: QuestionAuthor;
  reason?: string | null;
  createdAt: string;
  resolvedAt?: string | null;
  message: {
    id: string;
    author: QuestionAuthor;
    text: string;
    hiddenAt?: string | null;
    createdAt: string;
  };
  questionId: string;
  topic: QuestionTopic;
  productId: string;
  productName: string;
  brandName: string;
  /** Every report of the same message. */
  reportsCount: number;
}

// ---- Brand rewards (ADR-0037) ---------------------------------------------------------------

export type RewardTier = "NEW" | "SILVER" | "GOLD";
export type RewardBadge =
  "BUYERS_FAVORITE" | "FAST_SHIPPING" | "FAST_REPLIES" | "FEW_RETURNS";

/** GET /api/rewards: «Бренд тижня» now and the brands with a level, a badge or the new-brand boost. */
export interface PublicRewards {
  brandOfWeek: { brandName: string; startsAt: string; endsAt: string } | null;
  brands: PublicBrandRewards[];
}

export interface PublicBrandRewards {
  brandName: string;
  tier: RewardTier;
  badges: RewardBadge[];
  /** The swipe feed's soft multiplier of the brand's cards (1.0–1.56). */
  feedBoost: number;
  newBrand: boolean;
}

/** GET /api/cabinet/rewards: the brand's level, badges and what is missing. */
export interface CabinetRewards {
  tier: RewardTier;
  feedBoost: number;
  newBrandUntil?: string;
  nextTier?: {
    tier: RewardTier;
    orders: number;
    ordersNeeded: number;
    ordersMissing: number;
    ratingNeeded?: number;
    rating?: number;
  };
  badges: {
    badge: RewardBadge;
    earned: boolean;
    revoked: boolean;
    revokedUntil?: string;
    value?: number | null;
    target: number;
    sample: number;
    minSample: number;
    missing: number;
  }[];
  brandOfWeek: {
    current: boolean;
    eligible: boolean;
    orders: number;
    items: number;
    leaderOrders: number;
    ordersMissing: number;
    itemsMissing: number;
    minItems: number;
    weekEndsAt: string;
  };
  /** The brand's weeks as «Бренд тижня», newest first (at most 20). */
  history: { startsAt: string; endsAt: string; revoked: boolean }[];
  period?: string;
}

/** What the administrator can remove: a badge, the level (back to NEW) or «Бренд тижня». */
export type RewardKind = RewardBadge | "TIER" | "BRAND_OF_WEEK";

/** GET /api/admin/rewards (and the answer of POST /api/admin/rewards/{brandId}/revoke). */
export interface AdminRewards {
  brandOfWeek?: {
    brandId: string;
    brandName: string;
    startsAt: string;
    endsAt: string;
    completedOrders: number;
    items: number;
    amountUah: number;
    reviews: number;
  };
  brands: AdminBrandRewards[];
}

export interface AdminBrandRewards {
  brandId: string;
  brandName: string;
  period?: string;
  tier: RewardTier;
  badges: RewardBadge[];
  feedBoost: number;
  numbers: {
    completedOrders90d: number;
    verifiedReviews: number;
    ratingAverage: number | null;
    shippedFast: number;
    shippingSample: number;
    replyMedianHours: number | null;
    replySample: number;
    returnedItems90d: number;
    soldItems90d: number;
  };
  revocations: {
    reward: RewardKind;
    reason: string;
    createdAt: string;
    until: string;
  }[];
}

/** POST /api/admin/rewards/{brandId}/revoke: `reason` 1–500 characters. */
export interface RevokeRewardRequest {
  reward: RewardKind;
  reason: string;
}

/** The advertising formats of /advertise (api.md §2.10), in the page's order. */
export const AD_FORMATS = [
  "HOME_BANNER",
  "FEED_BOOST",
  "WEEKLY_LOOK",
  "MENU_SELECTION",
  "INSTAGRAM",
] as const;
export type AdFormat = (typeof AD_FORMATS)[number];

/** POST /api/advertise-requests. */
export interface AdvertiseRequest {
  brandName: string;
  contactName: string;
  email: string;
  phone?: string;
  formats: AdFormat[];
  message: string;
  privacyAccepted: boolean;
}

/** GET /api/admin/advertise-requests: one request, the newest first. */
export interface AdminAdvertiseRequest {
  id: string;
  brandName: string;
  contactName: string;
  email: string;
  phone?: string | null;
  formats: AdFormat[];
  message: string;
  createdAt: string;
}
