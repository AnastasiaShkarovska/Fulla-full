/**
 * The English texts of FULLA (UA / EN, shared/language.ts). The same exports as messages.uk.ts,
 * each declared with the type of its Ukrainian twin (textTypes.ts Widen: the same keys and
 * function parameters), so a missing key or a function with other arguments fails `tsc`.
 * Pages import neither file directly: shared/messages.ts picks one when the app loads.
 * FULLA, brand names and product data (names, descriptions from the brands) stay as they are.
 */
import type * as uk from "./messages.uk";
import type { ErrorCode, ProductCategory } from "../api/types";
import type { ColorGroupKey, ColorKey } from "./colors";
import type { InfoSlug } from "./messages.uk";
import type { Widen } from "./textTypes";

// ---------- labels, errors, plurals, catalogue and feed ----------

export const categoryLabels: Record<ProductCategory, string> = {
  tops: "Tops & T-shirts",
  shirts: "Shirts & blouses",
  knitwear: "Knitwear & hoodies",
  dresses: "Dresses",
  skirts: "Skirts",
  trousers: "Trousers & jeans",
  shorts: "Shorts",
  jackets: "Jackets & blazers",
  outerwear: "Outerwear",
  suits: "Suits & sets",
  jumpsuits: "Jumpsuits",
  home: "Underwear & loungewear",
  other: "Other",
};

export const colorLabels: Record<ColorKey, string> = {
  white: "White",
  black: "Black",
  gray: "Grey",
  beige: "Beige",
  brown: "Brown",
  blue: "Blue",
  green: "Green",
  red: "Red",
  pink: "Pink",
  milky: "Milk white",
  cream: "Cream",
  sand: "Sand",
  "light-blue": "Light blue",
  navy: "Navy",
  olive: "Olive",
  khaki: "Khaki",
  mint: "Mint",
  burgundy: "Burgundy",
  powder: "Powder pink",
  yellow: "Yellow",
  mustard: "Mustard",
  orange: "Orange",
  terracotta: "Terracotta",
  purple: "Purple",
  lavender: "Lavender",
  multicolor: "Multicolour / print",
  metallic: "Metallic (silver, gold)",
};

export const colorGroupLabels: Record<ColorGroupKey, string> = {
  light: "Light",
  blues: "Blues",
  greens: "Greens",
  reds: "Reds & pinks",
  warm: "Yellows & oranges",
  purples: "Purples",
  other: "Other",
};

export const brandNameInvalidMessage: string =
  "Enter the brand name (2–50 characters)";

export const websiteUrlInvalidMessage: string =
  "Enter the brand's website address starting with https://, e.g. https://brand.com.ua";

export const messages: Record<ErrorCode, string> = {
  EMAIL_TAKEN_OR_INVALID:
    "This email is already in use or has an invalid format",
  LOGIN_INVALID: "Enter an email or a phone number in the format +380…",
  INVALID_CREDENTIALS: "Incorrect email or password",
  EMAIL_NOT_FOUND: "No account with this email was found",
  WRONG_PASSWORD: "Incorrect password",
  BRAND_NAME_MISMATCH:
    "The brand name doesn't match the one given at registration",
  NAME_MISMATCH: "The name doesn't match the one given at registration",
  PROFILE_INVALID:
    "Enter the brand name and upload an image in JPG, PNG or WEBP format",
  CARD_INVALID_PRICE_OR_PHOTO:
    "Enter a valid price above zero and add a product photo",
  CARD_INVALID_URL:
    "Enter the full link to the product page, starting with https:// or http://",
  CONSENT_REQUIRED:
    "To show products on the platform, please confirm your consent to display the brand's materials",
  PUBLISH_FIELDS_MISSING:
    "Fill in all required card fields (name, photo, price, link) before publishing",
  IMAGE_INVALID:
    "Enter the brand name and upload an image in JPG, PNG or WEBP format",
  PASSWORD_TOO_SHORT: "The password must be 8 to 72 characters long",
  RETURN_INVALID:
    "Check the request: type, reason, items and a comment of up to 500 characters",
  RETURN_PHOTO_REQUIRED:
    "Add at least one photo: it is required for a defect or a wrong item",
  RETURN_WINDOW_CLOSED:
    "Items can be returned or exchanged within 14 days after delivery",
  RETURN_QUANTITY_EXCEEDED: "This item is already in another return request",
  EXCHANGE_VARIANT_UNAVAILABLE:
    "This size or colour of the product is not in stock right now",
  MEASUREMENTS_INVALID:
    "Check your measurements: fill in every field within the range shown next to it",
  TAILORING_INVALID:
    "Check the tailoring settings: the surcharge, the time and the measurements",
  TOO_MANY_REQUESTS: "Too many attempts. Please try again in a minute",
  REVIEW_TEXT_REJECTED:
    "The text contains words that aren't allowed. Please rewrite it without them",
  REVIEW_NOT_PURCHASED:
    "Reviews can be left by those who bought and received this item",
  VALIDATION_FAILED: "Please check the details and try again",
  UNAUTHENTICATED: "Log in to continue",
  FORBIDDEN: "Access denied. Refresh the page and try again",
  NOT_FOUND: "Not found",
  SERVICE_UNAVAILABLE:
    "The service is temporarily unavailable. Please try later",
  CONSENT_LOCKED: "Consent once given can't be withdrawn in the dashboard",
  PROFILE_INCOMPLETE: "First save the brand name in your profile",
  CARD_INVALID_NAME: "Enter the product name (up to 100 characters)",
  CARD_NOT_EDITABLE: "A published card can't be edited. Unpublish it first",
  INVALID_STATE: "The card's status has already changed. Refresh the page",
  SITE_NOT_SET: "First add the brand's website in your profile",
  SITE_VERIFICATION_FAILED:
    "Couldn't verify the site: the meta tag or the code file wasn't found on the home page. Make sure the changes are published and try again",
  SITE_NOT_VERIFIED: "First confirm that the site belongs to your brand",
  SITE_UNREACHABLE:
    "Couldn't open your site. Check that it's working and try again later",
  SITE_ROBOTS_DISALLOWED:
    "Your site's robots.txt doesn't allow FULLA-bot to read product pages",
  NO_PRODUCTS_FOUND:
    "No clothing found on the site: no product feed, Shopify catalogue or product markup. Add a link to your product feed",
  FEED_FORMAT_UNSUPPORTED:
    "Your feed format isn't supported. We need an XML feed for Google Merchant / Facebook (with g:id, g:title, g:price fields) or for Rozetka / Prom (YML). CSV isn't supported yet",
  IMPORT_TOO_FREQUENT: "Import can be run at most once every 10 minutes",
  IMPORT_FAILED: "The import was interrupted. Try running it again",
  PRODUCT_NOT_ON_SITE: "This product is no longer on the brand's site",
  CSV_INVALID:
    "Couldn't read the file. Save the spreadsheet as CSV (up to 1 MB, up to 1,000 products) using the template and try again",
  RESET_CODE_INVALID:
    "The code is wrong or has expired. Check it or request a new one",
  FAVORITES_LIMIT_REACHED:
    "Favourites is full. Remove a few items to add new ones.",
  VARIANTS_INVALID:
    "Check the sizes: each size once, stock a whole number from 0, SKU in Latin letters and digits",
  SIZE_REQUIRED: "Choose a size",
  QUANTITY_INVALID: "Quantity must be from 1 to 99",
  OUT_OF_STOCK: "Not enough in stock. Reduce the quantity",
  PRODUCT_UNAVAILABLE:
    "This item can't be bought on FULLA right now. You can find it on the brand's site",
  CART_EMPTY: "Your cart is empty",
  PRICE_CHANGED:
    "The price changed while you were checking out. Check the new total and confirm again",
  CHECKOUT_NAME_INVALID: "Enter your first and last name in letters",
  CHECKOUT_PHONE_INVALID: "Enter a number in the format +380 XX XXX XX XX",
  CHECKOUT_EMAIL_INVALID: "Enter an email in the format name@example.com",
  DELIVERY_INVALID:
    "Choose a city and a branch (or enter an address for the courier)",
  TERMS_NOT_ACCEPTED: "To place an order, please accept the terms",
  RESERVATION_EXPIRED: "Time to pay has run out. Please place the order again",
  PAYMENT_SIGNATURE_INVALID: "Couldn't confirm the payment",
  PAYMENT_NOT_CONFIGURED: "The brand hasn't set up payments yet",
  PAYMENT_METHOD_UNAVAILABLE:
    "One of the brands in the cart doesn't accept this payment method",
  PAYMENT_SETTINGS_INVALID:
    "Check the key: Latin letters, digits and “_” only, no spaces",
  PAYMENT_KEYS_INVALID:
    "LiqPay did not accept the keys. Check they are copied in full and match the mode (test or live)",
  TTN_INVALID: "A Nova Poshta tracking number has 14 digits",
  CANCEL_REASON_REQUIRED: "Enter a reason for cancellation",
  SUBSCRIPTION_REQUIRED: "This feature is available with a FULLA+ subscription",
  TRY_ON_CONSENT_REQUIRED:
    "To upload a photo, please accept the terms of its use",
  TRY_ON_PHOTO_REQUIRED: "First upload your photo in your profile",
  TRY_ON_FAILED: "Couldn't try it on. Please try again",
  TRY_ON_GARMENT_UNSUPPORTED:
    "Try-on isn't available for this type of clothing yet",
  CARD_INVALID_OLD_PRICE: "The old price must be higher than the new one",
  PROMO_NOT_FOUND: "This promo code doesn't exist",
  PROMO_EXPIRED: "This promo code has expired",
  PROMO_MIN_ORDER: "The order total is too low for this promo code",
  PROMO_ALREADY_USED: "This promo code is valid on your first order only",
};

/** English plural: forms[0] for exactly 1, forms[2] otherwise (forms[1] is unused). */
export function pluralUk(
  count: number,
  forms: readonly [one: string, few: string, many: string],
): string {
  return count === 1 ? forms[0] : forms[2];
}

export function productsCount(count: number): string {
  return `${count} ${pluralUk(count, ["item", "items", "items"])}`;
}

export function newProductsCount(count: number): string {
  return `${count} ${pluralUk(count, ["new item", "new items", "new items"])}`;
}

export function brandsCount(count: number): string {
  return `${count} ${pluralUk(count, ["brand", "brands", "brands"])}`;
}

export const savedProductsTexts: Widen<typeof uk.savedProductsTexts> = {
  count: (count: number) => productsCount(count),
  goToBrandSite: "Go to brand site",
  goToBrandSiteLabel: (name: string) =>
    `Go to brand site: ${name} (opens in a new tab)`,
  openCardLabel: (name: string) => `Open card: ${name}`,
  closeCard: "Close card",
  removeItemLabel: (removeLabel: string, name: string) =>
    `${removeLabel} “${name}”`,
};

export const sortTexts: Widen<typeof uk.sortTexts> = {
  label: "Sort by",
  options: {
    price_asc: "Price: low to high",
    price_desc: "Price: high to low",
    newest: "Newest first",
  },
  none: "No sorting",
};

export const favoritesTexts: Widen<typeof uk.favoritesTexts> = {
  title: "Favourites",
  empty: "Items you like will appear here",
  toFeed: "Start swiping",
  toCatalog: "To catalogue",
  listLabel: "Favourite items",
  removeLabel: "Remove from favourites",
  clearAll: "Clear all",
  clearAllConfirm: "Clear for sure?",
};

export const forYouTexts: Widen<typeof uk.forYouTexts> = {
  tabsLabel: "Favourites and recommendations",
  favoritesTab: (count: number) => `Favourites · ${count}`,
  forYouTab: "For you",
  loading: "Picking items for you…",
  empty: "Like a few items in the feed and picks for you will appear here",
  toFeed: "To the feed",
  all: "All →",
  allLabel: (title: string) => `All items: ${title}`,
  rowLabel: (title: string) => `Selection: ${title}`,
  like: (name: string) => `Liked: “${name}”`,
};

export const favoritesLimitTexts: Widen<typeof uk.favoritesLimitTexts> = {
  title: (limit: number) => `Favourites is full (${limit} of ${limit})`,
  guestText:
    "To save more items, create an account. Or free up some space in your favourites.",
  accountText: "Remove a few items to add new ones.",
  register: "Sign up",
  toFavorites: "Go to favourites",
  close: "Close",
  counter: (count: number, limit: number) => `${count} of ${limit}`,
  counterLabel: (count: number, limit: number) => `${count} of ${limit} saved`,
  guestUpsell: (limit: number) => `Log in and save up to ${limit} items`,
  plusUpsell: (limit: number) => `With FULLA+: up to ${limit} items`,
};

export const searchTexts: Widen<typeof uk.searchTexts> = {
  open: "Search",
  fieldLabel: "Search",
  fieldPlaceholder: "Search clothes or brands",
  find: "Search",
  back: "Back",
  queries: "Suggestions",
  chips: "Categories and brands",
  allResults: (count: number) =>
    `All ${count} ${count === 1 ? "result" : "results"} →`,
  nothingFound: "Nothing found, try another word",
  submit: "Search",
  close: "Close search",
  dialogLabel: "Product search",
  placeholder: "Search: brand, item, colour…",
  inputLabel: "What are you looking for?",
  clear: "Clear",
  suggestionsLabel: "Search suggestions",
  brands: "Brands",
  categories: "Categories",
  products: "Products",
  recent: "Recent searches",
  removeRecent: (query: string) => `Remove “${query}” from recent searches`,
  showAll: "Show all results",
  showAllFor: (query: string) => `Show all results for “${query}”`,
  tooShort: "Enter at least 2 characters",
  noSuggestions: "Nothing found — press Enter to search everywhere",
  loading: "Searching…",
  brandCount: (count: number) => productsCount(count),
  pageTitle: (query: string) => `“${query}” — FULLA search`,
  heading: "Search",
  resultsFor: (query: string) => `Results for “${query}”`,
  found: (count: number) => `Found ${productsCount(count)}`,
  sortLabel: sortTexts.label,
  sorts: sortTexts.options,
  emptyTitle: (query: string) => `Nothing found for “${query}”`,
  emptyCardTitle: "The hedgehog found nothing",
  emptyCardText: (query: string) => `Nothing found for “${query}”`,
  /** 0 results because of the filters (the query itself finds cards). */
  emptyFilteredText: (query: string) =>
    `Nothing found for “${query}” with these filters`,
  resetFilters: "Reset filters",
  /** The cherry button of the hedgehog's card: the whole catalogue. */
  allItems: "See all items",
  youMayLike: "You may also like",
  allProducts: "All products →",
  allProductsLabel: "All products of the catalogue",
  popularBrands: "Popular brands",
  allBrands: "All brands →",
  allBrandsLabel: "All brands on the home page",
  popularCategories: "Popular categories",
  noQuery: "Type a query in the search box above",
  error: "Search failed. Please try again.",
  retry: "Try again",
};

export const headerTexts: Widen<typeof uk.headerTexts> = {
  logoLabel: "FULLA — home",
  navLabel: "Buyer navigation",
  swipe: "Swipe",
  favorites: "Favourites",
  withCount: (label: string, count: number) =>
    count === 0 ? label : `${label}: ${newProductsCount(count)}`,
  profile: "Profile",
  city: "City",
  cityAll: "All of Ukraine",
  cityWholeRegion: (region: string) => `All of ${region}`,
  citySearch: "Find a city",
  cityPopular: "Popular",
  cityRegions: "Regions",
  cityEmpty: "Nothing found",
  cityListLabel: "Cities and regions",
  language: "Language",
  menuOpen: "Open menu",
  menuClose: "Close menu",
  menuLabel: "City and language",
  compactExpand: "Expand menu",
  compactCollapse: "Collapse menu",
  scrollTop: "Back to top",
};

export const genderTexts: Widen<typeof uk.genderTexts> = {
  women: "Women",
  men: "Men",
  all: "All",
  unisex: "Unisex",
  tabs: "Catalogue section",
  categories: "Section categories",
  formLabel: "Who it's for",
  formHint: "Unisex items show up in both “Women” and “Men”",
  option: { WOMEN: "Women", MEN: "Men", UNISEX: "Unisex" },
  stepTitle: "What should we show?",
  stepCategoriesTitle: "Which categories?",
  stepCategoriesHint: "Pick as many as you like. Pick none and we'll show all",
  stepStart: "Start swiping",
  stepBack: "Back",
  feedSection: (label: string) => `Section: ${label}`,
  feedSectionAll: "Section: All",
};

export const catalogMenuTexts: Widen<typeof uk.catalogMenuTexts> = {
  trigger: "Catalogue",
  open: "Open catalogue",
  close: "Close catalogue",
  title: "Catalogue",
  sectionsLabel: "Catalogue sections",
  back: "Back",
  backLabel: "Back to sections",
  loading: "Loading the catalogue…",
  error: "Couldn't load the catalogue",
  empty: "No products here yet",
  sections: {
    women: "Women",
    men: "Men",
    brands: "Brands",
    looks: "Looks",
    events: "Events",
    new: "New in",
    season: (season: string) => `Season: ${season}`,
  },
  seasons: {
    WINTER: "winter",
    SPRING: "spring",
    SUMMER: "summer",
    AUTUMN: "autumn",
  },
  seasonTitle: "Season",
  seasonNames: {
    WINTER: "Winter",
    SPRING: "Spring",
    SUMMER: "Summer",
    AUTUMN: "Autumn",
  },
  seasonNow: (season: string) => `now ${season}`,
  seasonLinkLabel: (season: string) => `Swipe: ${season}`,
  popular: "Popular",
  categories: "Categories",
  groupCount: (count: number) => `· ${count}`,
  groupCountLabel: (group: string, count: number) =>
    `${group}, ${count} ${pluralUk(count, ["item", "items", "items"])}`,
  /** The gold link at the bottom of a group's card: the whole group. */
  groupAll: "View all →",
  groupAllLabel: (group: string) => `View all: ${group}`,
  groups: {
    outer: "Outerwear",
    top: "Tops",
    bottom: "Bottoms",
    dresses: "Dresses & jumpsuits",
    suits: "Suits",
    home: "Home",
  },
  items: {
    coats: "Coats",
    puffers: "Puffer jackets",
    trenches: "Trench coats",
    blazers: "Blazers",
    tees: "T-shirts",
    shirts: "Shirts & blouses",
    knitwear: "Jumpers & cardigans",
    jeans: "Jeans",
    trousers: "Trousers",
    skirts: "Skirts",
    shorts: "Shorts",
    dresses: "Dresses",
    jumpsuits: "Jumpsuits",
    suits: "Suits & sets",
    home: "Underwear & loungewear",
    sweaters: "Jumpers",
    hoodies: "Hoodies",
    cardigans: "Cardigans",
    shirtsWord: "Shirts",
    tShirts: "T-shirts",
    midiDresses: "Midi dresses",
  },
  color: "Colour",
  colorLabel: (color: string) => `Colour: ${color}`,
  swipe: {
    women: "Swipe women's",
    men: "Swipe men's",
    new: "Swipe new in",
    season: "Swipe the season",
  },
  swipeCount: (count: number) =>
    `${count} ${pluralUk(count, ["item", "items", "items"])}`,
  allBrands: "All brands →",
  allBrandsLabel: "All brands on the home page",
  lookLabel: (title: string) => `${title}: swipe the look`,
  genderSwitch: "Women or men",
  columns: {
    outer: "Outerwear",
    top: "Tops",
    bottom: "Bottoms",
    dresses: "Dresses",
  },
  columnAllLabel: (column: string) => `Everything in “${column}”`,
  accordion: {
    outer: "Outerwear",
    top: "Tops",
    bottom: "Bottoms",
    dresses: "Dresses and suits",
  },
  accordionAll: (column: string, count: number | null) =>
    count === null
      ? `Everything in “${column}”`
      : `Everything in “${column}” · ${count}`,
  weekly: "Look of the week",
  weeklyMeta: (items: number, brands: number) =>
    `${items} ${items === 1 ? "item" : "items"} from ${brands} ${brands === 1 ? "brand" : "brands"}`,
  weeklyLabel: (title: string) => `Look of the week: ${title}`,
};

export const productCardTexts: Widen<typeof uk.productCardTexts> = {
  flipCardLabel: "Flip card",
  brandSiteLabel: (brand: string) => `Open ${brand}'s website in a new tab`,
  photoPlaceholder: "Photo unavailable",
  sizes: "Sizes",
  moreSizes: (count: number) => `+${count}`,
  moreSizesLabel: (count: number) =>
    `Show ${count} more ${pluralUk(count, ["size", "sizes", "sizes"])}`,
  lessSizes: "−",
  lessSizesLabel: "Collapse sizes",
  outOfStock: "Out of stock",
  soldOutSizeLabel: (label: string) => `${label} — out of stock`,
  lowStockSizeLabel: (label: string, count: number) =>
    `${label}, ${count} left`,
  lowStockNote: (count: number) => `Only ${count} left`,
  lowStockSummary: (
    groups: readonly { count: number; labels: readonly string[] }[],
  ) =>
    `Low stock: ${groups
      .map(
        ({ count, labels }) =>
          `${labels.join(", ")} — ${count} left${labels.length > 1 ? " each" : ""}`,
      )
      .join("; ")}`,
  colors: "Colour",
  colorSoldOut: (label: string) => `${label} — out of stock`,
  material: "Material",
  description: "Description",
  price: "Price",
  flip: "Flip",
  flipLabel: "Flip card",
  back: "Back",
  backLabel: "Flip card back to the photo",
  detailsTitle: "Product details",
  noDetails: "The brand hasn't added details for this item yet.",
  stockNone: "Out of stock",
  chooseSize: "Choose a size",
  onlySizeLeft: (label: string) => `Only size ${label} left`,
  fewSizesLeft: (count: number) =>
    `Only ${count} ${pluralUk(count, ["size", "sizes", "sizes"])} in stock`,
  sizesInStockLabel: (labels: readonly string[]) =>
    `Available sizes: ${labels.join(", ")}.`,
};

export const feedTexts: Widen<typeof uk.feedTexts> = {
  title: "Feed",
  loading: "Loading items…",
  retry: "Try again",
  like: "Like",
  likeLabel: "Like: save and show the next item",
  skip: "Not today",
  skipLabel: "Not today: skip and show the next item",
  stampLike: "Like",
  stampSkip: "Not today",
  allViewed: "You've seen all available items",
  brandOnly: (brand: string) => `Brand: ${brand}`,
  brandOnlyRemove: (brand: string) =>
    `Remove the “${brand}” filter and swipe everything`,
  brandViewed: (brand: string) => `You've seen all ${brand} items`,
  swipeAll: "Swipe everything",
  toHome: "To home page",
  filtersEmpty: "No new cards match these filters",
  resetFilters: "Reset filters",
  toCatalog: "Browse the catalogue",
  cardsLeft: (count: number) =>
    pluralUk(count, [
      `${count} card left`,
      `${count} cards left`,
      `${count} cards left`,
    ]),
  toFavorites: "View Favourites",
  hintOpen: "How swiping works",
  hintTitle: "How it works",
  hintClose: "Close hint",
  hintGotIt: "Got it",
  hintLines: [
    { action: "Right", text: "like" },
    { action: "Left", text: "not today" },
    { action: "Tap the card", text: "details" },
    { action: "Double-tap the card", text: "straight to cart" },
    { action: "Back arrow", text: "undo the last one" },
  ],
  hintKeyboardTitle: "Keyboard",
  hintKeys: [
    { keys: [{ shown: "←", spoken: "left arrow" }], text: "not today" },
    { keys: [{ shown: "→", spoken: "right arrow" }], text: "like" },
    { keys: [{ shown: "Space", spoken: "space" }], text: "details" },
    { keys: [{ shown: "O", spoken: "letter O" }], text: "brand site" },
    {
      keys: [
        { shown: "⌫", spoken: "Backspace" },
        { shown: "Ctrl/Cmd+Z", spoken: "Ctrl or Cmd plus Z" },
      ],
      text: "back",
    },
  ],
  hintKeysOr: "or",
  undo: "Undo last",
  undoShort: "Undo",
  undoTitle: "Undo last (⌫ or Ctrl/Cmd+Z)",
  undoNothing: "Nothing to undo yet",
  undone: "Card restored",
  cardRegion: "Product card",
  demoPicture: (n: number) => `Picture ${n}`,
};

export const paginationTexts: Widen<typeof uk.paginationTexts> = {
  label: "Pages",
  next: "Next page",
  previousLabel: "Previous page",
  nextLabel: "Next page",
  pageLabel: (page: number) => `Page ${page}`,
  compactLabel: (page: number, total: number) => `Page ${page} of ${total}`,
  shown: (from: number, to: number, total: number) =>
    `Showing ${from}–${to} of ${total} ${total === 1 ? "item" : "items"}`,
};

export const catalogTexts: Widen<typeof uk.catalogTexts> = {
  bannerTitleLines: ["Swipe and", "find your thing"],
  bannerCta: "Start swiping",
  heroCarouselLabel: "Featured",
  heroSlideLabel: (index: number, count: number) =>
    `Slide ${index} of ${count}`,
  heroPrevious: "Previous slide",
  heroNext: "Next slide",
  heroDot: (index: number) => `Show slide ${index}`,
  title: "All products",
  count: (count: number) => productsCount(count),
  loadingMore: (loaded: number, total: number) =>
    `Loading the catalogue: ${loaded} of ${total}…`,
  filters: "Filters",
  filtersClose: "Close filters",
  filterGroups: ["Size", "Price", "Brand", "Colour", "Season"],
  appliedFilters: "Applied filters",
  categoryReset: (label: string) => `Reset category: ${label}`,
  categoryGroup: "Clothing category",
  categoryLabel: (label: string, count: number) =>
    `${label}, ${productsCount(count)}`,
  categoryCount: (count: number) => `(${count})`,
  categoryListLabel: "Clothing categories",
  categoryEmpty: "No categories yet",
  categoryChipLabel: (label: string) => `Reset filter: ${label}`,
  storeIn: (place: string) => `Store in ${place}`,
  nearbyChipLabel: (label: string) => `Reset filter: ${label}`,
  nearbySwitch: "Only brands with a store in my city",
  nearbySwitchPlace: (place: string) => `Store in ${place}`,
  priceGroup: "Price",
  brandGroup: "Brand",
  sizeGroup: "Size",
  colorGroup: "Colour",
  colorLabel: (label: string, count: number) =>
    `${label}, ${productsCount(count)}`,
  colorCount: (count: number) => `(${count})`,
  colorChipLabel: (label: string) => `Reset filter: colour ${label}`,
  seasonGroup: "Season",
  seasonNowMark: "· now",
  seasonCount: (count: number) => `${count}`,
  seasonOptionLabel: (season: string, count: number) =>
    `${season}, ${count} ${count === 1 ? "item" : "items"}`,
  seasonChip: (label: string) => `Season: ${label}`,
  seasonChipLabel: (label: string) => `Reset filter: season ${label}`,
  colorListLabel: "Colours",
  colorEmpty: "No colours yet",
  colorShowMore: "More colours",
  colorCollapse: "Collapse",
  colorMoreListLabel: "More colours",
  sizeLabel: (size: string, count: number) =>
    `Size ${size}, ${productsCount(count)}`,
  sizeChip: (size: string) => `Size ${size}`,
  sizeChipLabel: (size: string) => `Reset filter: size ${size}`,
  sizeListLabel: "Sizes in stock",
  sizeEmpty: "No sizes in stock yet",
  sizeShowMore: (count: number) => `Other sizes (${count})`,
  sizeCollapse: "Collapse",
  sizeMoreListLabel: "Other sizes in stock",
  sizeGroups: {
    extended: "Extended",
    intermediate: "In-between",
    eu: "European (EU)",
    jeans: "Jeans (waist, W)",
    kids: "Kids (height, cm)",
    universal: "One size",
    other: "Other",
  },
  brandSelected: (count: number) => `· ${count}`,
  brandLoading: "Loading…",
  brandCount: (count: number) => `(${count})`,
  brandShowAll: (count: number) => `Show all (${count})`,
  brandCollapse: "Collapse",
  brandSearchLabel: "Find a brand",
  brandSearchEmpty: "Nothing found",
  brandsFound: (count: number) => `Brands found: ${count}`,
  brandChipLabel: (name: string) => `Reset filter: brand ${name}`,
  brandsTitle: "Brands",
  brandsCount: (count: number) => brandsCount(count),
  brandsAll: (count: number) => `All brands (${count})`,
  brandsCollapse: "Collapse",
  brandsLoading: "Loading brands…",
  brandTileCount: (count: number) => productsCount(count),
  brandLogoAlt: (name: string) => `${name} logo`,
  brandTileLabel: (name: string, count: number) =>
    `Brand ${name}, ${productsCount(count)}`,
  brandBannerSwipe: "Swipe",
  brandBannerSwipeLabel: (name: string) => `Swipe items of the brand ${name}`,
  brandBannerAll: "All items of the brand",
  brandBannerAllLabel: (name: string, count: number) =>
    `All items of the brand ${name}, ${productsCount(count)}`,
  brandBannerPhotoAlt: (name: string) => `${name} — collection photo`,
  brandOfWeek: "Brand of the week",
  backToAll: "Whole catalogue",
  brandPageEmpty: "No products from this brand yet",
  brandPageTitle: (name: string) => `${name} — FULLA`,
  collectionsLabel: "Collections",
  collectionAll: "All",
  collectionPill: (name: string, count: number) => `${name} · ${count}`,
  collectionsShow: (count: number) => `Collections (${count})`,
  collectionsHide: "Hide collections",
  collectionChip: (name: string) => `Collection: ${name}`,
  collectionChipLabel: (name: string) => `Reset filter: collection ${name}`,
  resetAll: "Reset all",
  showResults: (count: number) => `Show ${productsCount(count)}`,
  showResultsPending: "Show…",
  resetFilters: "Reset",
  summaryAnyMasculine: "Any",
  summaryAnyFeminine: "Any",
  summaryAll: "All",
  summaryMore: (count: number) => `+${count}`,
  priceSummaryBetween: (min: string, max: string) => `${min}–${max} UAH`,
  priceSummaryFrom: (min: string) => `from ${min} UAH`,
  priceSummaryTo: (max: string) => `up to ${max} UAH`,
  found: (count: number) => `Found ${productsCount(count)}`,
  soon: "Coming soon",
  activeFilters: (count: number) => `active filters: ${count}`,
  priceFromLabel: "From",
  priceToLabel: "To",
  currency: "UAH",
  priceShowBetween: (min: string, max: string) =>
    `Show from ${min} to ${max} UAH`,
  priceShowFrom: (min: string) => `Show from ${min} UAH`,
  priceShowTo: (max: string) => `Show up to ${max} UAH`,
  priceShowAll: "Show all prices",
  priceMinThumb: "Minimum price",
  priceMaxThumb: "Maximum price",
  priceOrMore: (amount: number) => `${amount.toLocaleString("en-GB")}+ UAH`,
  priceFrom: (price: string) => `from ${price}`,
  priceTo: (price: string) => `up to ${price}`,
  priceBetween: (min: string, max: string) => `${min} – ${max}`,
  priceReset: "Reset",
  priceResetLabel: "Reset price filter",
  priceChip: (range: string) => `Price: ${range}`,
  priceChipLabel: (range: string) => `Reset filter: price ${range}`,
  emptyFiltered: "No clothes match these filters",
  restoreFilters: (labels: string) => `Restore filters: ${labels}`,
  restoreFiltersAction: "Restore",
  restoreFiltersClose: "Close hint",
  loading: "Loading products…",
  empty: "No products yet",
  error: "Couldn't load products",
  retry: "Try again",
  listLabel: "All products",
  favoriteLabel: (name: string) => `Add to Favourites: ${name}`,
  photoPlaceholder: "Photo unavailable",
};

/** True for a code of the dictionary; the server or a library may send anything. */
export function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === "string" && Object.hasOwn(messages, code);
}

/** Text for a code that arrives as a plain string (form libraries, unknown codes). */
export function errorText(code: string): string {
  return messages[isErrorCode(code) ? code : "SERVICE_UNAVAILABLE"];
}

// ---------- accounts, brand cabinet, cart and checkout ----------

/** English plural: 1 → one, anything else → other. */
function plural(count: number, one: string, other: string): string {
  return count === 1 ? one : other;
}

export const loginTexts: Widen<typeof uk.loginTexts> = {
  title: "Sign in to FULLA",
  forgotPassword: "Forgot your password?",
  buyerName: "Your name",
  brandName: "Brand name",
  brandNameRequired: "Enter the brand name",
  brandNameTooLong: "Brand name: up to 50 characters",
  emailRequired: "Enter your email",
  emailFormat: "Check the email format",
  passwordRequired: "Enter your password",
  tooManyAttempts: "Too many attempts. Try again in a few minutes",
  registerLink: "Sign up",
  tabsLabel: "Sign-in type",
  buyerTab: "Sign in",
  brandTab: "Brand sign-in",
  noAccount: "No account?",
  registerBuyer: "Sign up",
  registerBrand: "Register a brand",
  passwordChanged: "Password changed. Sign in with your new password",
};

export const brandRegisterTexts: Widen<typeof uk.brandRegisterTexts> = {
  title: "Brand registration",
  contactName: "Your name",
  name: "Brand name",
  website: "Brand website",
  websitePlaceholder: "https://brand.com.ua",
  email: "Email",
  password: "Password",
  submit: "Register brand",
  submitting: "Registering…",
  haveCabinet: "Already have a dashboard?",
  login: "Sign in",
};

export const heroBannerTexts: Widen<typeof uk.heroBannerTexts> = {
  title: "Home page banner",
  subtitle:
    "How your brand will look in the big carousel on the FULLA home page",
  modesLabel: "Slide layout",
  modes: {
    AUTO: {
      name: "Let FULLA choose",
      caption: "Two photos of your products in calm colours",
    },
    WIDE: {
      name: "One landscape",
      caption: "Your shot over the whole right part, from 1800×1200 px",
    },
    PAIR: {
      name: "Two portraits",
      caption:
        "Upload 2 photos or pick them from your products, from 900×1200 px",
    },
  },
  autoHint:
    "FULLA will pick two photos of your published products in colours that suit the banner. Your own photos are kept, so you can go back to them any time.",
  slotWide: "Landscape photo",
  slotPair: (n: number) => `Photo ${n}`,
  slotEmpty: "No photo chosen yet",
  upload: "Upload photo",
  uploadShort: "Upload",
  pickFromProducts: "Pick from my products",
  replace: "Replace",
  remove: "Remove",
  removeLabel: (slot: string) => `Remove: ${slot}`,
  photoAlt: (slot: string) => `Preview: ${slot}`,
  pickerTitle: "Pick a photo of your products",
  pickerEmpty: "No published products with a photo yet",
  pickerClose: "Close",
  pickerPhotoLabel: (name: string) => `Pick the photo of “${name}”`,
  previewTitle: "Preview",
  previewHint: "This is how the slide will look on the home page",
  save: "Save",
  saving: "Saving…",
  saved: "Banner saved. The home page already shows it",
  needPhoto: "Add a photo for this layout",
  wideTooSmall: (width: number, height: number) =>
    `The photo is too small: ${width}×${height} px. It needs at least 1800×1200 px`,
  wideNotLandscape: "A landscape photo is needed: wider than it is tall",
  pairTooSmall: (width: number, height: number) =>
    `The photo is too small: ${width}×${height} px. It needs at least 900×1200 px`,
  pairNotPortrait: "A portrait photo is needed: taller than it is wide",
  loadFailed: "This photo could not be opened. Try another one",
  samePhoto: "Choose two different photos",
  invalid:
    "This photo can't be used. Upload another one or pick one of your products",
};

export const storeCitiesTexts: Widen<typeof uk.storeCitiesTexts> = {
  label: "Cities with your shops or showrooms",
  placeholder: "Start typing a city, e.g. “Lviv”",
  chosen: "Selected cities",
  remove: (city: string) => `Remove ${city}`,
  onlineOnly: "Online only",
  hint: "You can leave this empty if you sell online only",
  full: (max: number) => `Maximum selected: ${max} cities`,
  invalid: "Check the cities: you can choose up to 30 from the list",
  stores: (names: string) => `Shops: ${names}`,
};

export const buyerProfileTexts: Widen<typeof uk.buyerProfileTexts> = {
  avatarAlt: "Avatar: hedgehog",
  myAccount: "My account",
  signIn: "Sign in",
  pageTitle: "My account — FULLA",
  hello: (name: string) => `Hi, ${name}!`,
  greeting: (name: string) => `Hi, ${name}`,
  statFavorites: (count: number) => plural(count, "favourite", "favourites"),
  statOrders: (count: number) => plural(count, "order", "orders"),
  statBonuses: "in bonuses",
  bonusesValue: (uah: number) => `${uah} ₴`,
  bonusesSoon: "soon",
  statsLabel: "Your account at a glance",
  tabsLabel: "Account sections",
  tabs: {
    overview: "Overview",
    orders: "Orders",
    returns: "Returns",
    questions: "Questions",
    details: "Details",
  },
  lastOrderTitle: "Latest order",
  orderNumber: (number: string) => `No. ${number}`,
  orderStepsLabel: "Order progress",
  orderSteps: ["Placed", "Shipped", "Received"],
  trackOrder: "Track",
  noOrders: "No orders yet",
  ordersFailed: "Couldn't load your orders. Refresh the page",
  toFeed: "To the feed",
  favoritesTitle: "Favourites",
  favoritesCount: (count: number, limit: number) =>
    `Favourites · ${count} of ${limit}`,
  favoritesEmpty: "The things you like will appear here",
  allFavorites: "All favourites",
  myDataTitle: "My details",
  deliveryLabel: "Delivery",
  add: "+ Add",
  addLabel: (field: string) => `Add: ${field}`,
  phoneBanner: "Add your phone number so the courier can reach you",
  phoneBannerAdd: "Add",
  plusBadge: "FULLA+",
  plusActiveTitle: "FULLA+ · active",
  plusText: "Try things on yourself before you buy",
  plusTryOn: "Try on now",
  plusTry: "Try FULLA+",
  logout: "Sign out",
  loggingOut: "Signing out…",
  logoutConfirmTitle: "Are you sure you want to sign out?",
  logoutConfirm: "Sign out",
  logoutCancel: "Stay",
  loading: "Loading…",
  personalTitle: "Personal details",
  nameLabel: "Name",
  emailLabel: "Email",
  phoneLabel: "Phone number",
  phoneShortLabel: "Phone",
  ageLabel: "Age",
  age: (years: number) => `${years} ${plural(years, "year", "years")}`,
  birthDateLabel: "Date of birth",
  birthDateHint: "Optional",
  birthDateInvalid: "Enter a date between 01.01.1900 and today",
  edit: "Edit",
  passwordTitle: "Change password",
  currentPassword: "Current password",
  forgotCurrentPassword: "Forgot your current password?",
  currentPasswordHint: "Required if you change your email or phone number",
  newPassword: "New password",
  confirmNewPassword: "Repeat new password",
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
  saved: "Saved",
  saveFailed: "Couldn't save. Please try again",
  contactRequired: "Enter an email or phone number",
  emailInvalid: "Enter an email like name@mail.com",
  phoneInvalid: "Enter a phone number like +380…",
  emailTaken: "This email is already used by another account",
  phoneTaken: "This phone number is already used by another account",
  currentPasswordRequired: "Enter your current password",
  wrongCurrentPassword: "Wrong current password",
  openWardrobe: "Open the hedgehog's wardrobe",
  wardrobePageTitle: "Hedgehog's wardrobe — FULLA",
  backToAccount: "Back to my account",
  favoritesSkipped: (count: number, limit: number) =>
    `${count} ${plural(count, "item didn't", "items didn't")} fit in Favourites: you can save up to ${limit}`,
};

export const wardrobeTexts: Widen<typeof uk.wardrobeTexts> = {
  avatarAlt: "Avatar: hedgehog",
  avatarAltWearing: (worn: readonly string[]) =>
    `Avatar: hedgehog wearing ${worn.length > 1 ? `${worn.slice(0, -1).join(", ")} and ${worn[worn.length - 1]}` : (worn[0] ?? "")}`,
  itemNames: {
    "beanie-hat": "Beanie",
    bow: "Bow",
    crown: "Crown",
    "mushroom-hat": "Mushroom hat",
    "wizard-hat": "Wizard hat",
    headphones: "Headphones",
    cap: "Cap",
    sunglasses: "Sunglasses",
    "fulla-hedgehog-hoodie": "FULLA hoodie",
    "heart-glasses": "Heart glasses",
    scarf: "Scarf",
    coffee: "Coffee",
    "magic-wand": "Magic wand",
    "fulla-hedgehog-dino": "Little dino",
    "fulla-hedgehog-bear-hoodie": "Teddy hoodie",
    "fulla-hedgehog-sneakers": "Little sneakers",
  },
  itemWornIn: {
    "beanie-hat": "a beanie",
    bow: "a bow",
    crown: "a crown",
    "mushroom-hat": "a mushroom hat",
    "wizard-hat": "a wizard hat",
    headphones: "headphones",
    cap: "a cap",
    sunglasses: "sunglasses",
    "fulla-hedgehog-hoodie": "a FULLA hoodie",
    "heart-glasses": "heart glasses",
    scarf: "a scarf",
    "fulla-hedgehog-dino": "a dino costume",
    "fulla-hedgehog-bear-hoodie": "a teddy hoodie",
    "fulla-hedgehog-sneakers": "little sneakers",
  },
  itemsTitle: "Items",
  worn: "Wearing",
  takeOffAll: "Take off all",
  namePlaceholder: "Name your hedgehog",
  nameLabel: "Hedgehog's name",
  nameSave: "Save",
  nameEditLabel: "Change the hedgehog's name",
  nameEditHint: "Change name",
  nameEditLink: "Change name",
  nameCancel: "Cancel",
  nameInvalid: "1 to 20 characters: letters, digits, space, hyphen",
  nameSaveFailed: "Couldn't save the name. Please try again.",
  titleWord: "Wardrobe",
  takeOffAllNothingWorn:
    "The hedgehog isn't wearing anything new yet, nothing to take off 🦔",
  allTakenOff: "Everything taken off",
  saveFailed: "Couldn't save the outfit. Please try again.",
};

export const buyerAuthTexts: Widen<typeof uk.buyerAuthTexts> = {
  email: "Email",
  password: "Password",
  confirmPassword: "Confirm password",
  nameLabel: "Name",
  loginLabel: "Email or phone number",
  showPassword: "Show password",
  login: "Sign in",
  loggingIn: "Signing in…",
  registerTitle: "Sign up",
  createAccount: "Create account",
  creatingAccount: "Creating account…",
  accountCreated: "Account created",
  passwordHint: (min: number) => `At least ${min} characters`,
  privacyNote: "We store your email and your favourite items",
  haveAccount: "Already have an account?",
  toLogin: "Sign in",
  emailRequired: "Enter your email",
  emailInvalid: "Enter an email like name@mail.com",
  passwordRequired: "Enter your password",
  confirmRequired: "Confirm your password",
  loginInvalid: "Enter an email or a phone number like +380…",
  loginTaken:
    "This email or phone number is already in use or has an invalid format",
  nameRequired: "Enter your name",
  nameInvalid: "Name: up to 50 characters",
  loginRequired: "Enter an email or phone number",
  loginNotFound: "No account found with this email or phone number",
  passwordsMismatch: "Passwords don't match",
  tooManyAttempts: "Too many attempts, please try again later",
  network: "Couldn't connect, please try again",
};

export const forgotPasswordTexts: Widen<typeof uk.forgotPasswordTexts> = {
  title: "Reset password",
  intro: "Enter the email you used to sign up",
  emailLabel: "Email",
  submit: "Send",
  submitting: "Sending…",
  sent: "Soon you'll be able to get a password reset email here. For now, please contact the FULLA team.",
  buyerSent:
    "If an account with this email exists, a confirmation code has been created",
  buyerEmailOnly:
    "The confirmation code is created for the account's email. If you sign in with a phone number only, please contact the FULLA team",
  backToLogin: "Back to sign in",
  demoCode: (code: string) =>
    `DEMO: your code is ${code}. Real emails aren't sent yet`,
  codeLabel: "Code",
  codeRequired: "Enter the code",
  codeInvalid: "The code is 6 digits",
  newPassword: "New password",
  confirmNewPassword: "Repeat password",
  confirmSubmit: "Change password",
  confirmSubmitting: "Changing…",
  requestAgain: "Get a new code",
};

export const cabinetHomeTexts: Widen<typeof uk.cabinetHomeTexts> = {
  title: "Brand dashboard",
  noName: "No name set",
  addName: "Add name",
  logoAlt: (name: string) => `${name} logo`,
  websiteLabel: (host: string) => `Brand website ${host} (opens in a new tab)`,
  consentGivenOn: (date: string) => `Consent given on ${date}`,
  consentMissing: "Consent not given",
  consentNoticeTitle: "Shoppers can't see your products yet",
  consentNoticeText:
    "As soon as you confirm consent to show your materials, you'll be able to publish products and they'll appear in the FULLA feed.",
  confirmConsent: "Confirm consent",
  nameNoticeTitle: "First save your brand name in the profile",
  nameNoticeText:
    "You can't create products without a name: shoppers see it on every card.",
  addProductNeedsName: "To add a product, first save your brand name",
  emptyProducts:
    "You don't have any products yet. Add your first one — it only takes a few minutes.",
  addProduct: "Add product",
  addManually: "Add manually",
  fillProfile: "Fill in brand profile",
  editProfile: "Edit profile",
  productsTitle: "Products",
  total: "Total",
  published: "Published",
  drafts: "Drafts",
  allProducts: "All products",
  loading: "Loading…",
  retry: "Try again",
};

export const publishTexts: Widen<typeof uk.publishTexts> = {
  publish: "Publish to feed",
  actions: "Actions",
};

export const hedgehogScreenTexts: Widen<typeof uk.hedgehogScreenTexts> = {
  phrases: [
    "The hedgehog is trying on a few more looks…",
    "Smoothing out the creases…",
    "Looking for your size among the quills…",
    "The hedgehog is running to the warehouse, hold on!",
    "Picking what will suit you best…",
  ],
  loadingText: "Just a second, everything's almost here",
  errorTitle: "Oops, the hedgehog got tangled in the threads",
  errorText:
    "Something went wrong, but he's already untangling. Try again in a moment.",
  offlineTitle: "The hedgehog can't see the internet",
  offlineText: "Check your connection — and we'll try again",
  retry: "Try again",
};

export const confirmTexts: Widen<typeof uk.confirmTexts> = {
  cancel: "Cancel",
  consentQuestion:
    "Once confirmed, you won't be able to withdraw consent yourself. Confirm?",
  consentConfirm: "Confirm",
  consentSaving: "Saving consent…",
  consentGivenOn: (date: string) => `Consent given on ${date}`,
  consentNeedsName: "First save your brand name, then give consent",
  logoutQuestion: "Are you sure you want to sign out?",
  logoutConfirm: "Sign out",
};

export const siteImportTexts: Widen<typeof uk.siteImportTexts> = {
  title: "Import from website",
  intro:
    "Products from your website appear as drafts — you decide what to publish.",
  addWebsite: "Add your brand website in the profile",
  loading: "Loading…",
  demoBadge: "Demo",
  demoHint:
    "Products are imported locally only and aren't published to shoppers",
  stepVerify: "Step 1. Confirm the website is yours",
  verifyIntro: (domain: string) =>
    `Choose one of the methods for ${domain}, then press “Verify”.`,
  methodMeta: "Meta tag on the home page",
  methodMetaHint:
    "Add this line to the <head> of your website's home page (in Shopify: Theme → Edit code → theme.liquid; in Horoshop and Prom: the code field in the site settings).",
  copy: "Copy meta tag",
  copied: "Copied",
  copyFailed: "Couldn't copy — select the line and copy it manually",
  methodFile: "fulla-verification.txt file",
  methodFileHint: (domain: string) =>
    `Download the file and place it so that it opens at https://${domain}/fulla-verification.txt.`,
  downloadFile: "Download fulla-verification.txt",
  methodEmail: "Automatically via email",
  methodEmailHint: (domain: string) =>
    `If you signed in with an address on the ${domain} domain (e.g. info@${domain}), you don't need to add anything — just press “Verify”. Gmail, ukr.net, i.ua and other public email services don't count.`,
  verify: "Verify",
  verifying: "Verifying website…",
  verifiedOn: (domain: string, date: string) =>
    `Website ${domain} verified on ${date}`,
  importFrom: (domain: string) => `Import products from ${domain}`,
  importStarting: "Starting import…",
  running:
    "Import in progress: reading products from your website. You can keep using the page.",
  hidden: (count: number) =>
    `Unpublished: ${count} (sold out or removed from the website)`,
  format: {
    FEED: "Format: Google Merchant / Facebook (XML)",
    YML: "Format: YML (Rozetka/Prom)",
    SHOPIFY: "Format: Shopify catalogue",
    SITEMAP: "Format: website pages",
  },
  statFound: "Found",
  statImported: "Imported",
  statSkipped: "Skipped",
  changes: (created: number, updated: number) =>
    [
      created > 0
        ? `+${created} new ${plural(created, "draft", "drafts")}`
        : null,
      updated > 0 ? `${updated} updated` : null,
    ]
      .filter((part) => part !== null)
      .join(", "),
  skippedTitle: (count: number) =>
    `Why ${count === 1 ? "wasn't" : "weren't"} ${productsCount(count)} imported?`,
  skippedReasons: {
    notClothing: (n: number) => `not clothing (bags, shoes, jewellery…) — ${n}`,
    soldOut: (n: number) => `new products that are out of stock — ${n}`,
    notUah: (n: number) => `price not in UAH — ${n}`,
    noPhoto: (n: number) => `no photo with an https:// link — ${n}`,
    other: (n: number) => `other (no name, price or link) — ${n}`,
  },
  failed: "Import failed",
  viewDrafts: "View drafts",
  autoRefreshLabel: "How products are updated",
  autoRefresh:
    "Prices, sizes and stock update automatically. New products appear as drafts, and products no longer on the website are unpublished.",
  syncNow: "Update from website",
  syncing: "Updating…",
  verifyFirst: "Confirm the website is yours on the dashboard home page",
  syncedAt: (when: string) => `Updated: ${when}`,
  updatedAt: (when: string) => `Updated ${when}`,
  neverSynced: "Not updated from the website yet",
  syncFailed: "The last update failed",
  today: (time: string) => `today at ${time}`,
  yesterday: (time: string) => `yesterday at ${time}`,
  onDate: (date: string, time: string) => `${date} at ${time}`,
  syncAgainAt: (time: string) => `You can update again at ${time}`,
  feedLabel: "Product feed link (optional)",
  feedSettings: "Feed settings",
  feedHint: "The link must be on your website's domain",
  feedHintVerified:
    "A link on your website's domain or a platform export, e.g. Prom",
  feedForeignLocked:
    "A link from another domain (e.g. a Prom export) can be added once you confirm the website is yours",
  feedInvalidHttps: "Enter a link starting with https://",
  feedUnchanged: (when: string) => `The feed hasn't changed since ${when}`,
  feedWhere: "Where do I get the feed link?",
  feedSources: [
    "Horoshop — Marketing → Export",
    "Prom — Settings → Product export",
    "KeyCRM and other CRMs — export for Rozetka/Prom (YML)",
    "Shopify — nothing needed, we'll find the catalogue ourselves",
  ],
  feedFormats:
    "Supported formats: Google Merchant / Facebook (XML), YML (Rozetka/Prom), Shopify catalogue.",
  feedInvalid: (domain: string) => `Enter an https:// link on ${domain}`,
  saveFeed: "Save",
  savingFeed: "Saving…",
  feedSaved: "Feed link saved",
};

export const cabinetHeaderTexts: Widen<typeof uk.cabinetHeaderTexts> = {
  logoLabel: "FULLA — brand dashboard",
  nav: "Brand dashboard",
  home: "Home",
  profile: "Profile",
  products: "Products",
  logout: "Sign out",
};

export const brandProductsTexts: Widen<typeof uk.brandProductsTexts> = {
  title: "Brand products",
  documentTitle: "Brand products — FULLA",
  documentTitleOf: (brand: string) => `${brand} products — FULLA`,
  count: (count: number) => `${count} ${plural(count, "product", "products")}`,
  empty: "You don't have any products yet",
  statusDraft: "Draft",
  statusPublished: "Published",
  statusNotOnSite: "Not on website",
  statusNotInFile: "Not in file",
  notOnSiteHint: "This product is no longer on the brand's website",
  notInFileHint:
    "This product isn't in the last uploaded file. Add it to the file to publish it again",
  removeFromList: "Remove from list",
  removeFromListOf: (name: string) => `Remove “${name}” from the list`,
  removing: "Removing…",
  skippedNotOnSite: (count: number) =>
    `${count} ${plural(count, "product", "products")} skipped: ${plural(count, "it's", "they're")} not on the website`,
  selectAll: "Select all products on the page",
  select: (name: string) => `Select “${name}”`,
  publishSelected: (count: number) => `Publish selected (${count})`,
  publishAll: (count: number) => `Publish all drafts (${count})`,
  publishAllQuestion: (count: number) =>
    `Publish all drafts (${count})? Shoppers will see them in the feed and catalogue right away.`,
  publishAllConfirm: "Publish",
  unpublish: "Unpublish",
  unpublishSelected: (count: number) => `Unpublish selected (${count})`,
  unpublishing: "Unpublishing…",
  unpublishQuestion:
    "Unpublish this product? Shoppers will no longer see it in the feed and catalogue.",
  unpublishConfirm: "Unpublish",
  unpublished: (count: number) => `Products unpublished: ${count}`,
  publishing: "Publishing…",
  published: (count: number) => `Products published: ${count}`,
  skipped: (count: number) =>
    `Not published: ${count} (already published or changed — refresh the list)`,
  consentLink: "Confirm consent",
  edit: (name: string) => `Edit “${name}”`,
  editShort: "Edit",
};

export const editProductTexts: Widen<typeof uk.editProductTexts> = {
  title: "Edit product",
  notFound: "Product not found. It may no longer be in your list.",
  publishedReadOnly: "A published card can't be edited. Unpublish it first.",
  editedField: "edited manually, not updated from the website",
  importedNote:
    "This product was imported from your website. Fields you change here will no longer update from the website; sizes and stock still update as before.",
  keepPhoto: "The current photo stays unless you choose a new one",
  category: "Category",
  categoryHintNew:
    "Detected from the name; choose another one if it doesn't fit",
  categoryHint:
    "The category you chose won't change when updating from the website",
  save: "Save changes",
  saving: "Saving…",
};

export const csvImportTexts: Widen<typeof uk.csvImportTexts> = {
  title: "Import from spreadsheet (CSV)",
  intro:
    "No online shop? Fill in the spreadsheet: one row — one product. New products appear as drafts, and uploading again updates them by SKU.",
  downloadTemplate: "Download template",
  downloadInstruction: "Instructions",
  uploadFile: "Upload file",
  uploading: "Uploading and checking…",
  templateFileName: "fulla-product-template.csv",
  instructionFileName: "fulla-import-instructions.txt",
  howTo: "How to fill it in",
  reportTitle: "Import result",
  created: (count: number) => `New drafts: ${count}`,
  updated: (count: number) => `Updated: ${count}`,
  unchanged: (count: number) => `Unchanged: ${count}`,
  skipped: (count: number) => `Rows with errors skipped: ${count}`,
  notInFile: (count: number, unpublished: number) =>
    `Not in file: ${count}` +
    (unpublished > 0 ? ` (unpublished: ${unpublished})` : "") +
    " — nothing deleted",
  photosUnchecked: (count: number) =>
    `Photos not checked (ran out of time): ${count}. If a photo doesn't show on the card, replace the link`,
  errorsTitle: "What to fix in the file",
  rowError: (row: number, text: string) => `row ${row}: ${text}`,
  nextStep:
    "Review the drafts below and publish them with “Publish all drafts”.",
  goToProducts: "Go to products",
  rowCodes: {
    MISSING_COLUMN: (column: string) => `no “${column}” column`,
    NO_SKU: () => "no SKU",
    SKU_TOO_LONG: () => "SKU is longer than 100 characters",
    DUPLICATE_SKU: () => "this SKU already appears above in the file",
    NO_NAME: () => "no name",
    NAME_TOO_LONG: () => "name is longer than 100 characters",
    NO_CATEGORY: () => "no category",
    UNKNOWN_CATEGORY: () => "unknown category",
    NO_PRICE: () => "no price",
    BAD_PRICE: () => "price must be a whole amount in UAH from 1 to 1,000,000",
    BAD_OLD_PRICE: () => "old price must be a whole amount in UAH",
    OLD_PRICE_NOT_HIGHER: () => "old price must be higher than the price",
    BAD_SALE_END: () =>
      "sale end date must be in YYYY-MM-DD format, and an old price is required",
    NO_LINK: () => "no product link",
    BAD_LINK: () => "product link must start with https://",
    NO_PHOTO: () => "no “Photo 1”",
    PHOTO_NOT_HTTPS: (column: string) =>
      `“${column}” must be a direct https:// link`,
    PHOTO_NOT_IMAGE: (column: string) =>
      `“${column}”: the photo doesn't open as an image`,
    DESCRIPTION_TOO_LONG: () => "description is longer than 5000 characters",
    NOT_SAVED: () => "row not saved, upload the file again",
  },
};

export const csvInstructionTexts: Widen<typeof uk.csvInstructionTexts> = {
  title: "How to fill in the FULLA template",
  rules: [
    "One row — one product. The first row holds the column names, don't change them.",
    "Columns marked * are required: SKU, Name, Category, Price (UAH), Link, Photo 1.",
    "SKU is your product code. Uploading again updates the product by it; products missing from the new file are unpublished (not deleted).",
    "Price and Old price are whole UAH: “1200”, “1 200” or “1200,00”. Old price is optional and must be higher than the price.",
    "Sale until is optional: the last day of the sale, “2026-12-31” or “31.12.2026”. Requires an old price.",
    "Sizes in stock — comma-separated: “S, M, L”. All sizes is optional, also comma-separated.",
    "Colour — one or several, comma-separated.",
    "Link — the product page, Instagram or Telegram.",
    "Photo 1…Photo 5 — direct image links (https://…, JPG, PNG or WEBP). Photo 1 is shown on the card.",
    "Save as CSV (UTF-8 or Windows-1251, separator “,” or “;”), up to 1 MB and up to 1000 products.",
    "Rows with errors are skipped — the report shows the row number and what to fix. New products appear as drafts.",
  ],
  categoriesTitle: "Category — one of these (exactly as written):",
};

export const cartTexts: Widen<typeof uk.cartTexts> = {
  addToCart: "Add to cart",
  addToCartLong: "Add to cart",
  paymentNotReady: "The brand hasn't set up payments yet",
  adding: "Adding…",
  added: "Added to cart",
  goToCart: "Go to cart",
  quickAdded: "Added to cart ·",
  quickBrandOnly: "This item can only be bought on the brand's website",
  quickSoldOut: "This item is out of stock right now",
  size: "Size",
  chooseSize: "Choose size",
  closeSizePicker: "Close size picker",
  leftCount: (count: number) => `${count} left`,
  oneSize: "One size",
  onOrder: "made to order",
  onOrderHint: "Made to order: the brand will confirm availability",
  soldOut: "sold out",
  left: (count: number) => `${count} left`,
  sizeLabel: (size: string) => `Size ${size}`,
  headerLink: "Cart",
  title: "Cart",
  emptyTitle: "Your cart is empty",
  emptyText: "Swipe, like and add the things you want to buy.",
  startSwiping: "Start swiping",
  continueShopping: "Continue shopping",
  total: "Total",
  delivery: "Delivery — at carrier rates, paid by the recipient",
  itemsLabel: "Items",
  deliveryLabel: "Delivery",
  deliveryValue: "at carrier rates",
  deliveryPayer: "Delivery is paid by the recipient",
  checkout: "Checkout",
  quantity: "Quantity",
  decrease: "Decrease",
  increase: "Increase",
  removeLabel: (name: string) => `Remove from cart: ${name}`,
  openCard: (name: string) => `Open card: ${name}`,
  removeFromCart: "Remove from cart",
  removeConfirm: "Remove?",
  noMoreInStock: "No more in stock",
  leftPieces: (count: number) => `${count} left`,
  unavailable: {
    WITHDRAWN: () => "No longer on sale",
    BRAND_UNAVAILABLE: () => "The brand isn't taking orders right now",
    OUT_OF_STOCK: () => "Out of stock",
    COLOR_OUT_OF_STOCK: (line: { color: string }) =>
      line.color ? `Colour «${line.color}» is out of stock` : "Out of stock",
    SIZE_OUT_OF_STOCK: (line: { size: string }) =>
      `Size ${line.size} is out of stock`,
    NOT_ENOUGH_QUANTITY: (line: { stock?: number }) =>
      `Only ${line.stock ?? 0} left — reduce the quantity`,
    TAILORING_OFF: () => "The brand no longer makes this item to measure",
    MEASUREMENTS_REQUIRED: () =>
      "The brand needs more measurements — press «Change»",
  },
  unavailableDescription: (reason: string) => `Unavailable: ${reason}`,
  chooseOtherSize: "Choose another size",
  reduceTo: (count: number) => `Reduce to ${count}`,
  moveToFavorites: "To Favourites",
  moveToFavoritesLabel: (name: string) => `Move to Favourites: ${name}`,
  brandUnavailable: "These items are unavailable right now",
  someUnavailable: (count: number) =>
    `${count} ${plural(count, "item is", "items are")} unavailable right now and won't be in the order`,
  showUnavailable: "Show",
  allUnavailable: "All items are unavailable right now",
  itemsCount: (count: number) => `${count} ${plural(count, "item", "items")}`,
  parcelsNote: (count: number) =>
    count > 1
      ? `Each brand sends its own parcel: ${count} ${plural(count, "parcel", "parcels")}`
      : "",
  loading: "Loading…",
};

export const checkoutTexts: Widen<typeof uk.checkoutTexts> = {
  title: "Checkout",
  stepContacts: "Contacts",
  stepDelivery: "Delivery",
  stepPayment: "Payment",
  stepConfirm: "Confirmation",
  firstName: "First name",
  lastName: "Last name",
  phone: "Phone",
  email: "Email",
  next: "Next",
  edit: "Change",
  npWarehouse: "To a Nova Poshta branch",
  npPostomat: "To a Nova Poshta parcel locker",
  npCourier: "By Nova Poshta courier",
  city: "City",
  cityPlaceholder: "Start typing the city name",
  warehouse: "Branch",
  postomat: "Parcel locker",
  warehousePlaceholder: "Number or address",
  address: "Address (street, building, flat)",
  deliveryCost:
    "Delivery cost is at carrier rates, paid by the recipient on collection.",
  mockData: "Nova Poshta test data (no API key)",
  nothingFound: "Nothing found",
  popularCities: "Popular cities",
  searching: "Searching…",
  listFailed: "Couldn't load the list",
  retry: "Try again",
  cityNotChosen: "Choose a city from the list",
  warehouseNotChosen: "Choose a branch from the list",
  postomatNotChosen: "Choose a parcel locker from the list",
  payCard: "Card online",
  payCardHint:
    "Payment on the payment service's secure page. FULLA doesn't see your card details.",
  payQr: "QR code in your banking app",
  payQrHint:
    "Scan the QR code with your phone's camera or in your banking app and pay there — this window will see the payment.",
  payCod: "Cash on delivery",
  payCodHint:
    "Pay on collection at Nova Poshta (the carrier charges a transfer fee).",
  reservationNote: "Items are reserved for 15 minutes while you pay.",
  summary: "Your order",
  summaryShow: "Show order items",
  summaryHide: "Hide order items",
  terms: "I agree to the",
  termsLink: "terms of purchase",
  submitCard: "Go to payment",
  submitQr: "Pay",
  submitCod: "Confirm order",
  submitting: "Placing order…",
  emptyCart: "There are no items in your cart to check out.",
  backToCart: "Back to cart",
  priceChanged: "Prices have been updated — check the total and confirm again.",
  payCardSummary: "Card payment online",
  payQrSummary: "QR code in your banking app",
  qrTitle: "Scan with your phone's camera or your banking app",
  qrLabel: (amount: string) => `QR code to pay ${amount}`,
  qrOrder: (number: string) => `Order ${number}`,
  qrWaiting: "Waiting for the payment…",
  qrTimeLeft: "The code is valid for",
  qrExpired: "Time is up",
  qrNew: "Show a new QR code",
  qrOpenHere: "Open on this device",
  qrOtherMethod: "Another payment method",
  qrLocalHint:
    "To open it from a phone, set a public address (FULLA_PUBLIC_BASE_URL).",
  qrPreparing: "Preparing the QR code…",
  payCodSummary: "Cash on delivery",
  stepDone: "completed",
  saveDeliveryProfile: "Save these details for future orders",
  payUnavailable: "Not available for one of the brands in the cart",
  noPaymentMethod:
    "The brands in the cart accept different payment methods. Place separate orders for them.",
  splitPayments: (count: number) =>
    `${count} separate payments — each brand gets its money directly.`,
};

export const deliveryProfileTexts: Widen<typeof uk.deliveryProfileTexts> = {
  title: "Delivery details",
  empty: "Fill them in once, and they'll be filled in for you at checkout",
  fill: "Fill in",
  edit: "Edit",
  recipientLabel: "Recipient",
  phoneLabel: "Phone",
  deliveryLabel: "Delivery",
  carrier: "Nova Poshta",
  courier: (address: string) => `by courier: ${address}`,
  save: "Save",
  saving: "Saving…",
  cancel: "Cancel",
  saveFailed: "Couldn't save. Please try again",
  loadFailed: "Couldn't load delivery details",
  retry: "Try again",
  retrying: "Loading…",
};

// ---------- FULLA+, orders, style, side menu, info pages, discounts, themes ----------

/** «3 items»: the count and the English plural. */
const countOf = (count: number, one: string, other: string) =>
  `${count} ${count === 1 ? one : other}`;

export const plusTexts: Widen<typeof uk.plusTexts> = {
  name: "FULLA+",
  subscribeCta: "Subscribe to FULLA+",
  headerLink: "FULLA+",
  pageTitle: "FULLA+",
  heading: "FULLA+",
  lead: "More than a catalogue: try clothes on before you buy",
  benefitsLabel: "FULLA+ benefits",
  benefits: [
    {
      title: "Try clothes on yourself",
      text: "Upload a full-length photo of yourself and see how an item will look on you",
    },
    {
      title: "Your photo is for you only",
      text: "Only you can see it, and you can delete it at any time",
    },
    {
      title: "Up to 220 items in Favourites",
      text: "Save more favourite items than with a regular account",
    },
    {
      title: "Everything FULLA already has",
      text: "Swipe, Favourites and the catalogue of Ukrainian brands, just as before",
    },
  ],
  demoNote: "Demo: payment will come later",
  subtitle: "Try clothes on before you buy",
  planLabel: "FULLA+ plan",
  price: (uah: number) => `${uah} ₴`,
  perMonth: "per month",
  planFeatures: (plusLimit: number, accountLimit: number) => [
    "Try clothes on yourself",
    "Only you see your photo, delete it any time",
    `Up to ${plusLimit} items in Favourites (without a subscription — ${accountLimit})`,
    "Cancel any time",
  ],
  loginAndSubscribe: "Log in and subscribe",
  subscribeNow: "Subscribe",
  activeBadge: "Subscription active",
  manage: "Manage",
  demoSmall: "Demo mode: payment will come later",
  manageTitle: "Manage your subscription",
  exampleLabel: "Try-on example",
  exampleCaption: "This is how your try-on will look",
  exampleAlt: (name: string) => `Product photo from the catalogue: ${name}`,
  faqTitle: "Questions and answers",
  faq: (accountLimit: number) => [
    {
      question: "How does the try-on work?",
      answer:
        "Upload one full-length photo of yourself (JPG, PNG or WEBP), open a product card and press «Try on». The try-on service combines your photo with the photo of the item and shows how it will look on you. The try-on works only with an active subscription. While FULLA runs in demo mode, the result may be simplified — for example, your photo and the item's photo side by side.",
    },
    {
      question: "Who sees my photos?",
      answer:
        "Only you see your photo. To make a try-on, we pass it to the try-on service while the picture is being made: the try-on service processes the photo, and it is not shown to other users. Finished try-ons are kept for a short while in the server's memory, so they are not made twice, and they are gone when you delete or replace your photo. You can delete the photo at any time — after cancelling the subscription too.",
    },
    {
      question: "What happens to my Favourites if I cancel?",
      answer: `Nothing disappears: every saved item stays in Favourites. But you can add new ones only when there are fewer than ${accountLimit} items — the limit without a subscription.`,
    },
    {
      question: "How do I cancel the subscription?",
      answer:
        "On this page, in «Manage your subscription», press «Cancel subscription» and confirm. The subscription is switched off at once. This is a demo, so there was no payment and nothing needs to be refunded.",
    },
  ],
  subscribe: "Subscribe",
  subscribing: "Subscribing…",
  active: "FULLA+ subscription is active",
  activeSince: (date: string) => `Active since ${date}`,
  toPhoto: "Upload a try-on photo",
  cancel: "Cancel subscription",
  canceling: "Cancelling…",
  cancelConfirmTitle: "Cancel your FULLA+ subscription?",
  cancelConfirm: "Cancel subscription",
  cancelKeep: "Keep it",
  loginFirst: "Sign in to your account to subscribe",
  login: "Sign in",
  loading: "Loading…",
  failed: "Something went wrong. Please try again",
  accountTitle: "FULLA+",
  accountInactive: "Try clothes on yourself with a FULLA+ subscription",
  accountActive: "Subscription active (demo)",
  accountManage: "Manage subscription",
  photoTitle: "Try-on photo",
  photoHint:
    "One full-length photo: JPG, PNG or WEBP. We'll shrink a large photo automatically",
  photoConsent:
    "Your photo is used only for try-ons: we pass it to the try-on service while the image is being created and never show it to anyone else. You can delete it at any time",
  photoConsentLabel: "I agree",
  photoChoose: "Choose photo",
  photoUpload: "Upload",
  photoReplace: "Replace photo",
  photoUploading: "Uploading…",
  photoDiscard: "Cancel",
  photoDelete: "Delete photo",
  photoDeleting: "Deleting…",
  photoDeleteConfirmTitle: "Delete your try-on photo?",
  photoDeleteConfirm: "Delete",
  photoDeleteKeep: "Keep it",
  photoAlt: "Your try-on photo",
  photoEmpty: "No photo uploaded yet",
  photoTooBig: "The file is larger than 5 MB",
  photoWrongType: "Choose a JPG, PNG or WEBP photo",
  photoNeedsPlus: "Uploading a photo requires a FULLA+ subscription",
  photoLoadFailed: "Couldn't show the photo",
  tryOn: "Try on",
  tryOnLabel: (name: string) => `Try on: ${name}`,
  tryOnOutfit: "Try on the look",
  tryOnOutfitLabel: (names: readonly string[]) =>
    `Try on the look: ${names.join(", ")}`,
  tryOnTitle: "Try the item on yourself",
  tryOnYou: "You",
  tryOnStart: "Try on",
  tryOnLoading: "Trying on… this can take up to a minute",
  tipsSummary: "✨ 3 secrets of a perfect try-on",
  tips: [
    "A full-length photo, so the item fits your whole figure",
    "Stand straight, facing the camera, arms slightly away from your body",
    "A plain background and close-fitting clothes make the new item look most natural",
  ],
  tryOnTip:
    "Works best with a full-length photo, standing straight, on a plain background, in close-fitting clothes",
  tryOnAgain: "Try again",
  tryOnResultAlt: (name: string) => `Try-on: ${name}`,
  tryOnDemo: "Demo try-on",
  tryOnBusy:
    "The try-on service is busy right now, so we're showing a demo try-on. Please try again in a minute",
  close: "Close",
  completeLookTitle: "Complete the look",
  completeLookListLabel: (name: string) => `What goes with “${name}”`,
  completeLookTryOn: "Try on",
  completeLookTryOnLabel: (name: string) => `Try “${name}” on your photo`,
  completeLookOpenLabel: (name: string, price: string) =>
    `Open the card “${name}”, ${price}`,
  completeLookLike: (name: string) => `Liked: “${name}”`,
  completeLookPicked: "Trying on",
  lookMainBadge: "1 · main",
  lookAddOnBadge: "2 · add-on",
  lookExtraBadge: "3 · add-on",
  lookRemoveExtra: "Remove the third item",
  lookRemoveAddOn: "Remove the add-on",
  openCard: "Open card",
  openCardLabel: (name: string) => `Open the card “${name}”`,
  resultLike: "Like",
};

export const paymentTexts: Widen<typeof uk.paymentTexts> = {
  fakeTitle: "Test payment",
  handoffTitle: "Opening the payment page…",
  handoffButton: "Go to payment",
  handoffInvalid: "This payment link is not valid. Scan a new QR code.",
  fakeNote:
    "This is a test page for development (FakeProvider). No real money is charged.",
  fakeAmount: (amount: string, order: string) =>
    `Order ${order}, amount due ${amount}`,
  fakeSuccess: "Payment successful",
  fakeFail: "Payment failed",
  redirecting: "Going to payment…",
  checking: "Checking your payment…",
  successTitle: "Thank you! Your order has been placed",
  successNumber: (number: string) => `Order number: ${number}`,
  successPaid:
    "Payment received. The brands will confirm your order and send the tracking numbers.",
  successCod:
    "The brands will confirm availability and send the parcels. You pay on delivery.",
  emailSent: (email: string) => `A confirmation has been sent to ${email}.`,
  failedTitle: "Payment failed",
  failedText:
    "No money was charged. You can try again while the items are reserved.",
  retry: "Try again",
  myOrders: "My orders",
  continueShopping: "Continue shopping",
  notFound: "Order not found in this browser.",
  stepTitle: (index: number, count: number, brand: string) =>
    `Payment ${index} of ${count}: ${brand}`,
  stepsLead:
    "Each brand is paid for its items directly, so there are several payments — one per brand.",
  stepPaid: (brand: string) => `${brand}: paid`,
  stepFailed: (brand: string) => `${brand}: payment failed`,
  payNow: (amount: string) => `Pay ${amount}`,
  payLater: "Pay later",
  payLaterNote:
    "Unpaid parts can be paid later in “My orders” (in this browser, from the order link). Items are reserved for 15 minutes from the start of each payment.",
  partsTitle: "Payment by brand",
  partStatus: (brand: string, amount: string, status: string) =>
    `${brand} · ${amount} · ${status}`,
  payPart: "Pay",
  successPartlyPaid:
    "Part of the order is not paid yet: a brand gets its order once its part is paid.",
};

export const orderStatusTexts: Widen<typeof uk.orderStatusTexts> = {
  payment: {
    PENDING: "Awaiting payment",
    PAID: "Paid",
    FAILED: "Not paid",
    REFUNDED: "Refunded",
    COD: "Cash on delivery",
  },
  brand: {
    NEW: "Awaiting brand confirmation",
    CONFIRMED: "Confirmed",
    SHIPPED: "Shipped",
    DELIVERED: "Delivered",
    CANCELLED: "Cancelled",
  },
  delivery: {
    NP_WAREHOUSE: "Nova Poshta, branch",
    NP_POSTOMAT: "Nova Poshta, parcel locker",
    NP_COURIER: "Nova Poshta, courier",
  },
};

export const myOrdersTexts: Widen<typeof uk.myOrdersTexts> = {
  empty: "No orders yet",
  toFeed: "To the feed",
  order: (number: string) => `Order ${number}`,
  from: (date: string) => `on ${date}`,
  items: (count: number) => countOf(count, "item", "items"),
  total: "Total",
  payment: "Payment",
  delivery: "Delivery",
  recipient: "Recipient",
  ttn: "Tracking number",
  track: "Track parcel",
  cancelReason: (reason: string) => `Reason: ${reason}`,
  back: "All orders",
  loading: "Loading…",
};

export const returnsTexts: Widen<typeof uk.returnsTexts> = {
  title: "Returns and exchanges",
  loading: "Loading…",
  intro:
    "You can return or exchange an item within 14 days after you received the order.",
  rulesTitle: "Rules",
  rules: [
    "14 days from the day the order was picked up at the branch or delivered by courier.",
    "The item is unworn, with its tags and in its original packaging.",
    "An item can be exchanged for another size or colour of the same product if it is in stock. Same price, no extra payment.",
    "The brand decides who pays the return shipping. You see it in the request before you send it.",
    "For a defect or a wrong item, add at least one photo.",
    "The money is returned for the item; the order's delivery is not refunded.",
  ],
  guestLogin: "Log in to request",
  start: "Request a return or exchange",
  pickTitle: "Choose an order",
  pickEmpty:
    "No orders can be returned right now: a request can be made within 14 days after delivery.",
  pickOrder: (number: string) => `Order ${number}`,
  until: (date: string) => `Until ${date}`,
  returnable: (count: number) =>
    `${countOf(count, "item", "items")} can be returned`,
  cancelPick: "Not now",
  myRequests: "My requests",
  noRequests: "No requests yet.",
  request: (number: string) => `Request for order ${number}`,
  itemsCount: (count: number) => countOf(count, "item", "items"),
  from: (date: string) => `on ${date}`,
  formTitle: (number: string, brand: string) => `Order ${number} · ${brand}`,
  otherOrder: "Choose another order",
  closed: "The return period of this order is over.",
  nothingLeft: "Every item of this order is already in a request.",
  itemsLegend: "What are you returning",
  quantity: "Quantity",
  inOtherRequest: "Already in another request",
  typeLegend: "What to do",
  exchangeTo: "Exchange for",
  exchangeNone: "No other size or colour is in stock right now",
  exchangeLeft: (count: number) => `${count} left`,
  reasonLegend: "Reason",
  comment: "Comment",
  commentOptional: "optional",
  commentCount: (count: number, max: number) => `${count}/${max}`,
  photos: "Photos",
  photosHint: "Up to 3 photos: PNG, JPG or WEBP, up to 5 MB each.",
  photosRequired: "A photo is required for a defect or a wrong item.",
  addPhoto: "Add a photo",
  removePhoto: (name: string) => `Remove photo ${name}`,
  payerLine: (who: string) => `Return shipping is paid by: ${who}`,
  payer: { BUYER: "the buyer", BRAND: "the brand" },
  payerBySetting: {
    BUYER: "the buyer",
    BRAND: "the brand",
    BRAND_IF_DEFECT:
      "the brand for a defect or a wrong item; the buyer otherwise",
  },
  refundLine: (sum: string) => `Refund for the items: ${sum}`,
  refundNote:
    "The exact sum depends on the order's discounts; delivery is not refunded.",
  submit: "Send the request",
  sending: "Sending…",
  pickItem: "Choose at least one item",
  pickExchange: "Choose a size or colour to exchange for",
  pickReason: "Choose a reason",
  commentTooLong: "A comment of up to 500 characters",
  tooManyPhotos: "No more than 3 photos",
  types: { RETURN: "Return", EXCHANGE: "Exchange" },
  typeNames: { RETURN: "Return", EXCHANGE: "Exchange" },
  reasons: {
    WRONG_SIZE: "Wrong size",
    DISLIKED: "Didn't like it",
    DEFECT: "Defect",
    WRONG_ITEM: "Wrong item delivered",
    OTHER: "Other",
  },
  statuses: {
    REQUESTED: "Request sent",
    APPROVED: "Approved by the brand",
    REJECTED: "Rejected by the brand",
    DISPUTE: "FULLA is reviewing",
    CANCELLED: "Cancelled",
    SHIPPED_BACK: "On its way to the brand",
    RECEIVED: "Received by the brand",
    REFUND_FAILED: "The refund is delayed",
    REFUNDED: "Money returned",
    EXCHANGE_SHIPPED: "New size sent",
    CLOSED: "Closed",
  },
  backToList: "All requests",
  requestTitle: (type: string, number: string) => `${type} · order ${number}`,
  timeline: "Request steps",
  stepDone: "done",
  stepNext: "next",
  nextTitle: "What to do next",
  next: {
    REQUESTED:
      "The brand reviews the request within 3 days. If it doesn't answer, FULLA reviews it.",
    APPROVED:
      "Send the item by Nova Poshta to the brand's address below and enter the tracking number.",
    REJECTED: "Don't agree? Dispute it, and FULLA will decide.",
    DISPUTE: "FULLA is reviewing the request. The decision will appear here.",
    CANCELLED: "The request is cancelled. Nothing else to do.",
    SHIPPED_BACK:
      "The parcel is on its way. The brand confirms when it receives the item.",
    RECEIVED: "The brand received the item and is processing the refund.",
    REFUND_FAILED:
      "The payment system didn't process the refund the first time. The brand will try again.",
    REFUNDED:
      "The money for the items is returned. It usually reaches the card in a few days.",
    EXCHANGE_SHIPPED:
      "The brand sent the new size. Track the parcel by its number.",
    CLOSED: "The request is closed.",
  },
  addressTitle: "The brand's branch",
  addressMissing:
    "The brand hasn't added a return address yet. It will send it after approval.",
  recipient: "Recipient",
  phone: "Phone",
  city: "City",
  warehouse: "Branch",
  ttnLabel: "Nova Poshta tracking number",
  ttnHint: "14 digits, as on the receipt",
  ttnSubmit: "Send the number",
  backTtn: (ttn: string) => `Return tracking number: ${ttn}`,
  exchangeTtn: (ttn: string) => `New parcel tracking number: ${ttn}`,
  refundAmount: (sum: string) => `Refund: ${sum}`,
  rejectReason: (reason: string) => `Reason: ${reason}`,
  adminComment: (comment: string) => `FULLA's decision: ${comment}`,
  disputeLabel: "Why you disagree (optional)",
  dispute: "Dispute",
  cancel: "Cancel the request",
  cancelQuestion: "Cancel the return request?",
  cancelConfirm: "Cancel the request",
  cancelKeep: "Keep it",
  details: "Request details",
  reason: "Reason",
  yourComment: "Your comment",
  yourPhotos: "Your photos",
  photoAlt: (n: number) => `Photo ${n}`,
  exchangeFor: (size: string) => `for ${size}`,
  orderAction: "Return or exchange",
  orderActionOf: (brand: string) => `Return or exchange: ${brand}`,
  menu: "Returns and exchanges",
  infoLink: "Request a return or exchange",
};

export const brandReturnsTexts: Widen<typeof uk.brandReturnsTexts> = {
  title: "Returns",
  navLabel: (count: number) =>
    count > 0 ? `Returns (${count} new)` : "Returns",
  newCount: (count: number) => `${count} new`,
  loading: "Loading…",
  emptyTitle: "No return requests yet",
  emptyText:
    "They appear here as soon as a buyer requests a return or an exchange.",
  filterLabel: "Show",
  filterAll: "All",
  card: (number: string) => `Order ${number}`,
  line: (name: string, size: string, qty: number) =>
    `${name} · ${size} × ${qty}`,
  arrow: (size: string) => `→ ${size}`,
  reason: (reason: string) => `Reason: ${reason}`,
  approve: "Approve",
  reject: "Reject",
  rejectReason: "Reason for rejecting",
  rejectConfirm: "Reject the request",
  rejectCancel: "Don't reject",
  receiveRefund: (sum: string) => `Item received → refund ${sum}`,
  receive: "Item received",
  markRefunded: (sum: string) => `Money returned (${sum})`,
  shipExchange: "Send the exchange",
  exchangeTtn: "Tracking number of the new parcel",
  retry: "Try again",
  refundFailed:
    "LiqPay didn't process the refund. Check your LiqPay account: if the money is already returned, don't repeat it.",
  more: "Details",
  less: "Hide",
  comment: (text: string) => `Buyer's comment: ${text}`,
  photos: "Buyer's photos",
  photoAlt: (n: number) => `Photo ${n}`,
  backTtn: (ttn: string) => `Return tracking number: ${ttn}`,
  history: "History",
  actors: {
    BUYER: "buyer",
    BRAND: "brand",
    ADMIN: "FULLA",
    SYSTEM: "automatically",
  },
  liqpay: (result: string) => `LiqPay's answer: ${result}`,
  payer: (who: string) => `Return shipping is paid by ${who}`,
  settingsTitle: "Returns",
  settingsIntro:
    "Buyers see these terms before they send a request. A changed rule applies to new requests.",
  payerLegend: "Who pays the return shipping",
  payerOptions: {
    BUYER: "Always the buyer",
    BRAND: "Always the brand",
    BRAND_IF_DEFECT: "The brand for a defect or a wrong item",
  },
  addressLegend: "Return address (a Nova Poshta branch)",
  addressHint:
    "The buyer sees it once you approve the request. Fill in every field or leave them all empty.",
  recipient: "Recipient",
  phone: "Phone",
  city: "City",
  warehouse: "Branch or parcel locker",
  warehousePlaceholder: "Branch No. 12, 1 Khreshchatyk St.",
  save: "Save",
  saving: "Saving…",
  saved: "Saved",
  addressIncomplete: "Fill in every field of the address or clear them",
};

export const adminTexts: Widen<typeof uk.adminTexts> = {
  loginTitle: "Administrator login",
  email: "Email",
  password: "Password",
  login: "Log in",
  loggingIn: "Logging in…",
  logout: "Log out",
  nav: "FULLA admin",
  returnsTitle: "Returns",
  tabs: {
    ALL: "All",
    DISPUTE: "Disputes",
    REFUND_FAILED: "Refund failed",
  },
  empty: "No requests.",
  card: (number: string, brand: string) => `Order ${number} · ${brand}`,
  open: "Open",
  back: "All requests",
  decisionTitle: "Decision on the dispute",
  decisionComment: "Comment (the buyer and the brand will see it)",
  forBuyer: "In the buyer's favour",
  forBrand: "In the brand's favour",
  forBuyerHint:
    "The request is approved: the buyer sends the item to the brand.",
  forBrandHint: "The request is closed without a return.",
  disputeComment: (text: string) => `Buyer: ${text}`,
  loading: "Loading…",
};

export const brandOrdersTexts: Widen<typeof uk.brandOrdersTexts> = {
  title: "Orders",
  navLabel: (count: number) => (count > 0 ? `Orders (${count} new)` : "Orders"),
  empty: "No orders yet. They will appear here as soon as a buyer places one.",
  emptyTitle: "No orders yet",
  emptyText: "They will appear here as soon as a buyer places one.",
  newCount: (count: number) => `${count} new`,
  order: (number: string) => `Order ${number}`,
  buyer: "Buyer",
  contacts: "Contacts",
  delivery: "Delivery",
  items: "Items",
  sku: (sku: string) => `SKU ${sku}`,
  confirm: "Confirm",
  cancel: "Cancel",
  cancelReason: "Cancellation reason",
  cancelConfirm: "Cancel order",
  ttn: "Nova Poshta tracking number",
  ship: "Shipped",
  deliver: "Mark as delivered",
  close: "Close",
  reportTitle: "Sales report",
  reportNote:
    "Settlements with FULLA (commission, payouts) happen outside the platform for now; this shows only the sales total.",
  from: "From",
  to: "To",
  showReport: "Show",
  reportLine: (
    orders: number,
    items: number,
    sales: string,
    delivered: string,
  ) =>
    `Orders: ${orders}, items: ${items}. Sales: ${sales}, of which delivered: ${delivered}.`,
  statOrders: "Orders",
  statItems: "Items",
  statSales: "Sales",
  statDelivered: "Delivered",
  loading: "Loading…",
};

export const stockTexts: Widen<typeof uk.stockTexts> = {
  title: "Stock by size",
  note: "For selling on FULLA. An empty stock means “made to order”: the buyer can purchase, and you confirm availability manually.",
  size: "Size",
  sku: "SKU",
  stock: "Stock",
  addSize: "Add size",
  removeSize: "Remove",
  save: "Save stock",
  saved: "Stock saved",
  loading: "Loading…",
};

export const termsTexts: Widen<typeof uk.termsTexts> = {
  title: "Terms of purchase",
  draft: "Draft. Needs a legal review before sales launch.",
};

export const styleTexts: Widen<typeof uk.styleTexts> = {
  pageTitle: "Dress up your feed",
  pageIntroShort:
    "Pick the cloth that feels like you, and the hedgehog will try the style on. The more you tell us below, the better your feed will fit.",
  summaryTitle: "Your feed",
  liftedNumber: (count: number) => `≈ ${count}`,
  liftedLabel: (count: number) =>
    count === 1 ? "item will rise in the feed" : "items will rise in the feed",
  liftedBar: (count: number) => `≈ ${count} ${count === 1 ? "item" : "items"}`,
  counting: "Counting…",
  nothingChosen: "Pick anything, and the feed will adjust",
  unsaved: "Unsaved changes",
  savedMark: "Saved ✓",
  chosenLabel: "Chosen",
  showChosen: "Show chosen",
  hideChosen: "Hide chosen",
  removeChip: (label: string) => `Remove: ${label}`,
  likedChip: (label: string) => `love ${label}`,
  dislikedChip: (label: string) => `don't love ${label}`,
  chipTopSize: (size: string) => `top ${size}`,
  chipBottomSize: (size: string) => `bottom ${size}`,
  chipBudget: (min: number | null, max: number | null) =>
    min !== null && max !== null
      ? `${min} – ${max} UAH`
      : min !== null
        ? `from ${min} UAH`
        : `up to ${max ?? 0} UAH`,
  colorsHint: "One tap: love. Two: don't love. Three: reset.",
  colorAria: (name: string, state: "neutral" | "liked" | "disliked") =>
    `${name}: ${state === "liked" ? "love" : state === "disliked" ? "don't love" : "no choice"}`,
  pageIntro:
    "Pick what you like, and such items will show up earlier in the feed and in “All products”. Everything is optional and you can change it at any time. Other brands will still be shown too.",
  accountTitle: "Your style",
  accountHintEmpty:
    "Pick your favourite brands, colours and sizes, and the feed will show what suits you first.",
  configure: "Set up",
  configureStyle: "Set up your style",
  accountBrands: "Brands",
  accountColors: "Colours",
  accountSizes: "Sizes",
  accountNotChosen: "Not chosen",
  offerTitle: "Tailor the feed to you in 30 seconds",
  offerText:
    "Favourite brands, colours, sizes and budget, and the feed will show your things first.",
  offerSkip: "Skip",
  brandsTitle: "Favourite brands",
  brandsLoading: "Loading brands…",
  colorsTitle: "Your colours",
  colorsLike: "Love",
  colorsDislike: "Don't love",
  colorsDislikeHint: "We'll show these colours less often.",
  stylesTitle: "Clothing style",
  sizesTitle: "Your size",
  topSizes: "Tops",
  bottomSizes: "Bottoms",
  budgetTitle: "Budget per item",
  budgetFrom: "from",
  budgetTo: "to",
  budgetAny: "Any",
  budgetRange: (min: number, max: number) =>
    `${min.toLocaleString("en-GB")} – ${max.toLocaleString("en-GB")} UAH`,
  categoriesTitle: "What do you look for most?",
  fitsTitle: "How should it fit?",
  occasionsTitle: "Where are you dressing up for?",
  save: "Save",
  saving: "Saving…",
  saved: "Saved. The feed has already adapted.",
  savedGuest:
    "Saved on this device. Sign in and your preferences will move to your account.",
  saveFailed: "Couldn't save. Please try again.",
  reset: "Reset all",
  back: "Back to account",
  toFeed: "To the feed",
  forYou: "For you",
  personalFeed: "Personal feed",
  personalFeedSetup: "Set up",
  personalButtonLabel: (on: boolean) =>
    on ? "Personal feed: on" : "Personal feed",
  personalOn: "On",
  personalOff: "Off",
  personalPanelEmpty:
    "Tell us about your style and the feed will show more of what suits you.",
  personalPanelSetup: "Set up the feed →",
  personalTooltip: "Set up your personal feed",
  styles: {
    basic: "Basics",
    classic: "Classic",
    casual: "Casual",
    sport: "Sport",
    street: "Streetwear",
    romantic: "Romantic",
    minimal: "Minimalism",
    ethno: "Ethnic / vyshyvanka",
    evening: "Evening",
  },
  fits: {
    fitted: "Fitted",
    straight: "Straight",
    oversized: "Oversized",
  },
  occasions: {
    everyday: "Everyday",
    office: "Office",
    date: "Date",
    party: "Celebration",
    travel: "Travel",
  },
};

export const feedRankingTexts: Widen<typeof uk.feedRankingTexts> = {
  reasons: {
    forYou: "For you",
    new: "New",
    popular: "Popular",
    cold: "For cold weather",
    newBrand: "A new brand for you",
  },
  reasonLabel: (reason: string) => `Why this item is here: ${reason}`,
  collections: {
    date: "Date night look",
    beige: "All in beige",
    office: "Office without the boredom",
    allBlack: "Total black",
    minimal: "Quiet minimalism",
    cityWeekend: "Weekend in the city",
    denim: "Denim on denim",
    monochrome: "One colour head to toe",
    everyday: "Every day",
    evening: "Evening out",
    smartCasual: "Smart casual",
    study: "Off to class",
    warm: "Warm and stylish",
    winterWalk: "Winter walk",
    cozy: "Cosy jumpers",
    trench: "Trench season",
    pastel: "Pastels",
    firstWarm: "First warm days",
    linen: "Linen and lightness",
    vacation: "Holiday",
    summerNight: "Summer evening",
    layers: "Layers and textures",
    autumnTones: "Autumn tones",
    rainy: "Rainy day",
    newYear: "New Year's party",
    valentine: "Valentine's Day",
  },
  collectionKicker: "Collection",
  collectionCount: (n: number) =>
    `${countOf(n, "item", "items")} that go together`,
  collectionOpen: "View collection",
  collectionOpenItem: (name: string, brand: string) =>
    `Open card: ${name}, ${brand}`,
  collectionPrice: (priceUah: number) =>
    `${priceUah.toLocaleString("en-GB")} UAH`,
  collectionRegion: "Collection in the feed",
  collectionLikeLabel: "Like: add every item of the collection to Favourites",
  collectionSkipLabel: "Not today: skip the collection",
  collectionClose: "Close collection",
  collectionAdded: (n: number) =>
    `Added to Favourites: ${countOf(n, "item", "items")}`,
};

export const sideMenuTexts: Widen<typeof uk.sideMenuTexts> = {
  open: "Menu",
  close: "Close menu",
  label: "FULLA menu",
  navLabel: "Main menu",
  logo: "FULLA: to the home page",
  catalog: "Catalogue",
  plusTitle: "FULLA+",
  plusBadge: "try-on",
  plusText: "Try items on yourself and save up to 220 favourites",
  plusActive: "FULLA+ · Active",
  plusManage: "Manage",
  guestText: "Sign in to see “For you” picks, orders and bonuses",
  signIn: "Sign in",
  favorites: "Favourites",
  cart: "Cart",
  orders: "My orders",
  tracking: "Track parcel",
  bonuses: "Bonus balance",
  bonusAmount: "0 ₴",
  forYou: "For you",
  withCount: (label: string, count: number) => `${label}: ${count}`,
  city: "City",
  changeCity: "Change city",
  sell: "Sell on FULLA",
  advertise: "Advertise on FULLA",
  infoTitle: "Information",
  appTitle: "Download our app",
  appStore: "App Store",
  googlePlay: "Google Play",
  appSoon: "Soon",
  appSoonLabel: (store: string) => `${store}: coming soon`,
};

export { INFO_SLUGS } from "./messages.uk";
export type { InfoSlug } from "./messages.uk";

export const infoTexts: Widen<typeof uk.infoTexts> = {
  inProgress: "Page under construction",
  contactsEmailLabel: "Email",
  contactsEmail: "hello@fulla.example",
  contactsPlace: "Kyiv, Ukraine",
  trackingLabel: "Tracking number",
  trackingSubmit: "Track",
  trackingSoon: "Your parcel status will appear here soon",
  bonusBalanceLabel: "Your bonus balance",
  bonusBalance: "0 ₴",
  pages: {
    contacts: {
      title: "Contacts",
      body: [
        "FULLA is a catalogue of Ukrainian clothing brands where you pick items with a swipe. Write to us if you have a question or an idea, or want to tell us about your brand.",
      ],
    },
    guarantees: {
      title: "Guarantees",
      body: [
        "On FULLA we only show items that are in stock in the brands' shops right now. When an item or a size sells out, it disappears from the catalogue and the feed, so you won't fall for something you can no longer buy.",
        "We show items from Ukrainian brands just as the brands themselves describe them. Orders and payment happen on FULLA, and the money goes straight to the brand.",
        "Soon you'll find details here on how we work with brands and what to do if something goes wrong.",
      ],
    },
    returns: {
      title: "Exchanges and returns",
      body: [
        "An item bought on FULLA can be returned or exchanged within 14 days after you received the order. It must be unworn, with its tags and in its original packaging.",
        "An item can be exchanged for another size or colour of the same product if it is in stock: same price, no extra payment.",
        "The brand decides who pays the return shipping, and you see it before you send the request. For a defect or a wrong item, add at least one photo.",
        "Once approved, send the item by Nova Poshta to the brand's address and enter the tracking number. When the brand receives it, the money for the items goes back to the card; the order's delivery is not refunded. If the brand rejects the request or doesn't answer for 3 days, FULLA reviews it.",
      ],
    },
    delivery: {
      title: "Delivery and payment",
      body: [
        "Items are shipped by the brands themselves. Delivery methods, times and payment options will appear here soon.",
      ],
    },
    bonuses: {
      title: "Bonuses",
      body: [
        "Soon you'll be able to earn bonuses for purchases and activity on FULLA and use them to pay for your next items.",
      ],
    },
    "gift-cards": {
      title: "Gift cards",
      body: [
        "Soon you'll be able to buy a FULLA gift card here: a present that lets someone choose an item from a Ukrainian brand themselves.",
      ],
    },
    terms: {
      title: "Terms of use",
      body: [
        "The FULLA terms of use will be here. While they're being prepared, feel free to contact us with any questions.",
      ],
    },
    privacy: {
      title: "Privacy policy",
      body: [
        "The FULLA privacy policy will be here: what data we store and why. While it's being prepared, feel free to contact us with any questions.",
      ],
    },
    tracking: {
      title: "Track parcel",
      body: [
        "Enter your tracking number, and soon you'll see here where your parcel is.",
      ],
    },
  } satisfies Record<InfoSlug, { title: string; body: readonly string[] }>,
};

export { INFO_MENU_SLUGS } from "./messages.uk";

export const discountTexts: Widen<typeof uk.discountTexts> = {
  badge: (percent: number) => `−${percent}%`,
  badgeLabel: (percent: number) => `${percent}% off`,
  oldPriceLabel: "Old price",
  newPriceLabel: "Sale price",
  endsOn: (date: string) => `Sale until ${date}`,
  monthsGenitive: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
  sortDiscount: "Biggest discount",
  saleFilter: "On sale",
  salesTitle: "Sale",
  salesPageTitle: "Sale | FULLA",
  salesEmpty: "No sales right now. Check back later",
  menuSales: "Sale",
  itemsSum: "Items",
  lucky: (percent: number) => `Lucky swipe −${percent}%`,
  promo: (code: string, percent?: number) =>
    percent === undefined
      ? `Promo code ${code}`
      : `Promo code ${code} −${percent}%`,
  plus: (percent: number) => `FULLA+ −${percent}%`,
  bonus: "Bonuses",
  minus: (amount: string) => `−${amount}`,
  promoLabel: "Promo code",
  promoApply: "Apply",
  promoApplying: "Checking…",
  promoRemove: (code: string) => `Remove promo code ${code}`,
  promoScanLabel: "Scan the QR code of a promo code or a certificate",
  scanTitle: "Point the camera at the QR code",
  scanHint: "A FULLA promo code or certificate",
  scanStarting: "Turning the camera on…",
  scanClose: "Close",
  scanInsecure: "The scanner works only over a secure connection (https).",
  scanNoCamera: "No camera found. Enter the code by hand.",
  scanDenied:
    "Camera access is blocked. Allow it in your browser's settings or enter the code by hand.",
  scanFailed: "The camera could not be turned on. Enter the code by hand.",
  scanNotCode: "This QR code doesn't look like a promo code. Try another one.",
  scanCertificate:
    "Certificates are a demo for now and can't be applied to an order.",
  useBonuses: (available: number) =>
    `Use bonuses (${available.toLocaleString("en-GB")} UAH available)`,
  droppedNewLabel: "New price",
  droppedWasLabel: ", was",
  favoritesDropped: "Favourites: some items got cheaper",
  luckyBanner: (percent: number) =>
    `🍀 Lucky swipe! An extra −${percent}% just for you`,
  luckyTimerLabel: "Offer valid for",
  plusDiscount: "−5% on all orders",
  bonusBalance: (amount: number) => `${amount} ₴`,
  bonusesBalance: "Balance",
  bonusesHistory: "History",
  bonusesHistoryEmpty:
    "No bonuses yet. They will appear after your first order is delivered",
  bonusReasons: {
    CASHBACK: "Cashback",
    SPENT: "Order payment",
    REFUND: "Refund",
  },
  bonusOrder: (orderNumber: string) => `Order No. ${orderNumber}`,
  bonusAmount: (amount: number, spent: boolean) =>
    `${spent ? "−" : "+"}${amount} ₴`,
  bonusesLoading: "Loading your bonus balance…",
  bonusesError: "Couldn't load your bonus balance. Please try later",
  bonusesRules: [
    "For every order on FULLA we return 3% of its total as bonuses, once the parcel is delivered.",
    "1 bonus = 1 hryvnia. Bonuses can pay for up to 30% of your next order.",
  ],
  formOldPrice: "Old price in UAH (optional)",
  formOldPriceHint:
    "For a sale: the price before the discount, higher than the price",
  formSaleEnds: "Sale until (optional)",
  bonusesSignIn: "Sign in",
  bonusesSignInText: "Sign in to see your bonus balance and history",
};

export const themeTexts: Widen<typeof uk.themeTexts> = {
  settingsTitle: "Settings",
  title: "Site theme",
  choices: {
    auto: "Light",
    dark: "Dark",
    eye: "Easy on the eyes",
  },
};

// ---------- texts moved out of the pages ----------

export const commonTexts: Widen<typeof uk.commonTexts> = {
  loading: "Loading…",
  notFoundTitle: "Page not found",
  toHome: "Go to the home page",
  startTitle: "Home",
  carousel: "carousel",
  slide: "slide",
  region: (area: string) => `${area} region`,
};

export const brandCabinetTexts: Widen<typeof uk.brandCabinetTexts> = {
  photoUnavailable: "Photo unavailable",
  photoColumn: "Photo",
  productColumn: "Product",
  profileTitle: "Brand profile",
  brandName: "Brand name",
  website: "Brand website",
  saving: "Saving…",
  saveProfile: "Save profile",
  profileSaved: "Profile saved",
  logo: "Logo",
  logoAlt: "Brand logo",
  logoNone: "None",
  logoUpload: "Upload",
  logoReplace: "Replace",
  removeLogo: "Remove logo",
  logoHint:
    "PNG, JPG or WEBP up to 5 MB. Shown on the brand's tile in the catalogue.",
  newProduct: "New product",
  saveDraft: "Save draft",
  backToList: "Back to products",
  productName: "Product name",
  price: "Price, UAH",
  photo: "Product photo",
  photoFileHint: "A PNG, JPG or WEBP file up to 5 MB",
  photoUrlHint: "or an image URL starting with https://",
  productUrl: "Link to the product on the brand's website (URL)",
  checkLink: "Check the link",
  fillProfile: "Complete the brand profile",
  password: "Password",
  login: "Log in",
  loggingIn: "Logging in…",
};

export const paymentSettingsTexts: Widen<typeof uk.paymentSettingsTexts> = {
  navLabel: "Payments",
  title: "Payments",
  lead: "The money for your orders on FULLA goes straight to your LiqPay account. FULLA never holds your money and takes no commission for now.",
  notReady:
    "Until payments are set up, your products can't be bought on FULLA: buyers see “The brand hasn't set up payments yet”.",
  publicKey: "Public key (public_key)",
  privateKey: "Private key (private_key)",
  privateKeyHint: "Stored only encrypted and never shown in full again.",
  privateKeySaved: (mask: string) =>
    `Saved: ${mask}. Leave the field empty to keep the key.`,
  showKey: "Show",
  hideKey: "Hide",
  sandbox: "Test mode (sandbox)",
  sandboxHint:
    "Payments with LiqPay test cards, no money is charged. Turn it off when you are ready to take real payments.",
  cod: "Accept cash on delivery",
  codHint:
    "The buyer pays on delivery at Nova Poshta; the carrier transfers the money to you.",
  save: "Save",
  saving: "Saving…",
  saved: "Settings saved",
  verify: "Check keys",
  verifying: "Checking…",
  verifyFirst: "Save the keys first",
  statusLabel: "Status",
  status: {
    NOT_CONFIGURED: "Not set up",
    NOT_VERIFIED: "Keys not checked",
    VERIFIED: "Checked",
    ERROR: "Error: LiqPay did not accept the keys",
  },
  verifiedAt: (date: string) => `Checked ${date}`,
  methodsTitle: "What buyers can choose now",
  methodCard: "Card payment",
  methodCod: "Cash on delivery",
  methodOn: "yes",
  methodOff: "no",
  devFake:
    "Local development: FULLA's test payment is on, so cards are accepted even without keys.",
  howTitle: "Where to find your LiqPay keys",
  howSteps: [
    "Sign in to your LiqPay account (liqpay.ua) and open your shop.",
    "Open the shop settings, section “API” (access keys).",
    "Copy the public and the private key. To test without real money, take the test keys (they start with “sandbox_”) and turn on “Test mode”.",
    "Paste the keys here, press “Save”, then “Check keys”.",
  ],
  howNote:
    "Never share the private key. FULLA uses it only to sign your payments and check LiqPay's answers.",
  refundsNote:
    "You refund a buyer in your own LiqPay account; FULLA sees it and puts the item back in stock.",
  loading: "Loading…",
};

export const brandStatsTexts: Widen<typeof uk.brandStatsTexts> = {
  navLabel: "Statistics",
  title: "Statistics",
  lead: "Orders, payments and buyers' interest in your brand on FULLA over the last 12 months.",
  month: "Month",
  orders: "Orders",
  paid: "Paid",
  delivered: "Delivered",
  paidSum: "Paid total",
  clicks: "Visits",
  likes: "Likes",
  total: "Total",
  empty: "No data yet. It appears after the first orders, visits and likes.",
  note: "Paid — a card payment, or cash on delivery once delivered. Visits — taps on your brand and “Go to the brand's site”. Likes — right swipes and “Like”.",
  commissionTitle: "FULLA commission",
  commissionFree:
    "Listing and selling on FULLA are free now: no commission is charged.",
  commissionFreeUntil: (date: string) => `Free until ${date}.`,
  commissionRate: (rate: string) =>
    `Planned rate after the free period: ${rate}%.`,
  commissionNotice: "We will announce any change at least 30 days ahead.",
  commissionCharged: "Commission charged",
  loading: "Loading…",
};

export const brandTermsTexts: Widen<typeof uk.brandTermsTexts> = {
  title: "Terms for brands",
  free: (date: string | null) =>
    date === null
      ? "Listing and selling on FULLA are free now."
      : `Listing and selling on FULLA are free until ${date}.`,
  notice: "We will announce any change at least 30 days ahead.",
  money:
    "The money for your orders goes straight to your LiqPay account; FULLA never holds it. You refund buyers in your own LiqPay account.",
  discounts:
    "Discounts paid by FULLA (promo codes, bonuses, Lucky swipe, the FULLA+ discount) are off for now. Your own product discounts work.",
};

export const termsPageTexts: Widen<typeof uk.termsPageTexts> = {
  sections: [
    {
      title: "1. Who sells",
      body: "Each product is sold by the brand named on its card. FULLA is a platform that takes orders and passes them on to the brands; card payments go straight to the selling brand. [Details of the platform operator (company / sole trader, code, address) — to be added after registration.]",
    },
    {
      title: "2. Orders",
      body: "An order can include products from several brands; each brand confirms and ships its part as a separate parcel. Made-to-order items are confirmed by the brand by hand; if an item isn't available, the brand cancels its part and any money paid is refunded.",
    },
    {
      title: "3. Payment",
      body: "By card online through the brand's LiqPay (FULLA never receives or stores card details) or cash on delivery if the brand accepts it. Items of several brands are paid separately — each brand is paid for its part. During online payment the items are reserved for 15 minutes. [Fiscal receipts — to be agreed with an accountant.]",
    },
    {
      title: "4. Delivery",
      body: "By Nova Poshta to a branch, a parcel locker or by courier. Delivery is charged at the carrier's rates and paid by the recipient.",
    },
    {
      title: "5. Returns and exchanges",
      body: "[Return terms under the Law of Ukraine «On Consumer Rights Protection» — 14 days; the procedure and who pays for delivery — to be agreed with the brands and a lawyer.]",
    },
    {
      title: "6. Personal data",
      body: "Your name, phone, email and delivery address are needed to fulfil the order and are shared only with the selling brand and the carrier. [Privacy policy — a separate document.]",
    },
  ],
};

export const reviewTexts: Widen<typeof uk.reviewTexts> = {
  sectionTitle: (count: number) => `Reviews · ${count}`,
  badgeLabel: (average: string, count: number) =>
    `Rated ${average} out of 5, ${count} ${count === 1 ? "review" : "reviews"}`,
  averageStarsLabel: (average: number) =>
    `Rating ${average.toFixed(1)} out of 5`,
  starsLabel: (rating: number) => `${rating} out of 5`,
  fits: {
    TRUE_TO_SIZE: "True to size",
    RUNS_SMALL: "Runs small",
    RUNS_LARGE: "Runs large",
  },
  fitChip: (label: string, count: number) => `${label} · ${count}`,
  fitSummaryLabel: "How the size fits",
  size: (label: string) => `Size: ${label}`,
  verified: "Verified purchase",
  anonymous: "Buyer",
  readMore: "Read more",
  readLess: "Show less",
  brandReply: (brand: string) => `${brand}:`,
  brandFallback: "Brand",
  all: "All reviews →",
  write: "Write a review",
  editMine: "Edit my review",
  empty: "No reviews yet. Reviews can be left by those who bought this item.",
  loading: "Loading reviews…",
  loadError: "Couldn't load the reviews",
  retry: "Try again",
  allTitle: "Reviews",
  sortLabel: "Sort",
  sorts: { new: "Newest", best: "Highest rated", worst: "Lowest rated" },
  more: "Show more",
  close: "Close",
  formTitle: "Your review",
  editTitle: "My review",
  ratingLabel: "Rating",
  ratingStar: (rating: number) => `${rating} out of 5`,
  sizeLabel: "Size",
  sizeNone: "Don't specify",
  fitLabel: "Did the size fit?",
  optional: "optional",
  fitAnswers: {
    RUNS_SMALL: "Runs small",
    TRUE_TO_SIZE: "True to size",
    RUNS_LARGE: "Runs large",
  },
  purchasedSize: (label: string) => `You bought size ${label}`,
  orderReviewsLabel: "Reviews of the received items",
  leave: "Leave a review",
  yours: "Your review",
  change: "Change",
  changeOf: (name: string) => `Change the review of “${name}”`,
  leaveFor: (name: string) => `Leave a review of “${name}”`,
  promptText: "Rate your recent purchases — it helps others with the size",
  promptCount: (count: number) =>
    `${count} ${count === 1 ? "item is" : "items are"} waiting for your rating`,
  promptLink: "Rate",
  textLabel: "Review",
  textPlaceholder: "What you liked, how it fits, the fabric…",
  counter: (length: number, max: number) => `${length}/${max}`,
  submit: "Send",
  sending: "Sending…",
  delete: "Delete",
  deleteConfirm: "Delete for sure?",
  deleting: "Deleting…",
  thanks: "Thank you for the review!",
  deleted: "Review deleted",
  ratingRequired: "Choose a rating from 1 to 5",
  textRequired: "Write a few words about the item",
  textTooLong: (max: number) => `At most ${max} characters`,
  tooMany: "Too many reviews in an hour. Please try a bit later",
};

export const cabinetReviewTexts: Widen<typeof uk.cabinetReviewTexts> = {
  nav: "Reviews",
  navNew: (count: number) => `${count} new`,
  title: "Reviews",
  tileAverage: "Average rating",
  tileNew: "New",
  tileUnanswered: "Unanswered",
  noAverage: "—",
  filtersLabel: "Review filter",
  filters: {
    all: "All",
    new: "New",
    unanswered: "Unanswered",
    low: "1–3 ★",
  },
  productLabel: "Product",
  allProducts: "All products",
  newBadge: "new",
  replyLabel: "Brand reply",
  replyPlaceholder: "Reply…",
  send: "Send",
  sending: "Sending…",
  yourReply: "Your reply",
  edit: "Edit",
  remove: "Remove",
  cancel: "Cancel",
  actions: "Review actions",
  report: "Report",
  reportTitle: "Report this review?",
  reportText: "The review will disappear from the product card for all buyers.",
  reportConfirm: "Report",
  reported: "Review hidden",
  empty: "Buyers' reviews of your products will appear here.",
  emptyFilter: "No reviews match this filter.",
  insightsTitle: "Hints",
  insight: (name: string, fit: "RUNS_SMALL" | "RUNS_LARGE", percent: number) =>
    fit === "RUNS_SMALL"
      ? `${name}: ${percent}% of buyers say it runs small — consider adding "size up" to the description`
      : `${name}: ${percent}% of buyers say it runs large — consider adding "size down" to the description`,
  more: "Show more",
  loading: "Loading reviews…",
  loadError: "Couldn't load the reviews",
  justNow: "just now",
  minutesAgo: (n: number) => `${n} min ago`,
  hoursAgo: (n: number) => `${n} h ago`,
  daysAgo: (n: number) => `${n} ${n === 1 ? "day" : "days"} ago`,
  productRating: (average: string, count: number) =>
    `★ ${average} · ${count} ${count === 1 ? "review" : "reviews"}`,
  productNoReviews: "No reviews yet",
};

export const voiceSearchTexts: Widen<typeof uk.voiceSearchTexts> = {
  start: "Voice search",
  stop: "Stop recording",
  listeningPlaceholder: "Speak now…",
  notAllowed: "Allow microphone access in your browser",
  noSpeech: "We didn't hear anything, please try again",
  failed: "Couldn't recognise your voice",
};

export const filtersBarTexts: Widen<typeof uk.filtersBarTexts> = {
  label: "Quick filters",
  filters: "Filters",
  filtersCount: (count: number) => `Filters · ${count}`,
  activeFilters: (count: number) => `active filters: ${count}`,
};

/* ---------- «Ask the brand» (ADR-0035) ---------- */

export const questionTexts: Widen<typeof uk.questionTexts> = {
  ask: "Ask the brand",
  loginTitle: "Log in to ask",
  loginText:
    "Only the brand sees your question, and the answer arrives in “My questions”. Browsing and buying need no account.",
  loginCta: "Log in",
  registerCta: "Sign up",
  cancel: "Cancel",
  close: "Close",
  chatTitle: "Chat with the brand",
  chatEmpty:
    "Write to the brand — the answer will appear here and in “My questions”",
  chatClosedNote:
    "The brand closed this question. To ask a new one, open the chat again.",
  topicLabel: "Topic",
  topics: {
    SIZE: "Size and measurements",
    MATERIAL: "Fabric and care",
    STOCK: "Availability",
    DELIVERY: "Delivery",
    OTHER: "Other",
  },
  textRequired: "Write your question — up to 1000 characters.",
  tooMany: "Too many questions this hour. Please try again a bit later.",
  buyer: "Buyer",
  brandAnswer: "The brand's answer",
  myTitle: "My questions",
  menu: "My questions",
  newAnswers: (count: number) =>
    `${count} new ${count === 1 ? "answer" : "answers"}`,
  empty:
    "No questions yet. Ask a brand on a product card — the answer will appear here.",
  toCatalog: "To the catalogue",
  statuses: {
    OPEN: "Waiting for the brand's answer",
    ANSWERED: "Answered",
    CLOSED: "Closed",
  },
  newAnswer: "New answer",
  back: "All questions",
  threadLabel: "Conversation with the brand",
  write: "Write…",
  writeLabel: "Message",
  sendMessage: "Send",
  closedNote:
    "The brand closed this question. You can ask a new one on the product card.",
  hiddenMessage: "Message hidden by a moderator",
  report: "Report",
  reportConfirm: "Send the report?",
  reported: "Report sent",
  you: "You",
  notFound: "Question not found.",
  loading: "Loading…",
};

export const brandQuestionTexts: Widen<typeof uk.brandQuestionTexts> = {
  nav: "Buyers' questions",
  navNew: (count: number) =>
    `${count} ${count === 1 ? "question" : "questions"} without an answer`,
  title: "Buyers' questions",
  tabsLabel: "Questions by state",
  tabs: { NEW: "Unanswered", ANSWERED: "Answered", CLOSED: "Closed" },
  tabCount: (label: string, count: number) => `${label} · ${count}`,
  empty: {
    NEW: "No unanswered questions.",
    ANSWERED: "Questions you have answered will be here.",
    CLOSED: "No closed questions.",
  },
  overdue: "Over 24 h without an answer",
  overdueSummary: (count: number) =>
    `${count} ${count === 1 ? "question has" : "questions have"} waited over 24 hours for an answer`,
  answered: "Answered",
  reply: "Reply",
  privateNote:
    "Only you and the buyer see a question — there are none on the product page.",
  close: "Close",
  closeHint: "The buyer won't be able to write in this question any more.",
  write: "Write an answer…",
  choose: "Choose a question from the list.",
  closed: "The question is closed.",
  back: "Back to the list",
};

export const adminQuestionTexts: Widen<typeof uk.adminQuestionTexts> = {
  nav: "Question reports",
  title: "Question reports",
  tabs: { OPEN: "New", RESOLVED: "Reviewed" },
  empty: "No reports.",
  reporter: { BUYER: "Reported by a buyer", BRAND: "Reported by a brand" },
  author: { BUYER: "The buyer's message", BRAND: "The brand's message" },
  reason: (reason: string) => `Reason: ${reason}`,
  count: (count: number) => `Reports on this message: ${count}`,
  product: (name: string, brand: string) => `${name} · ${brand}`,
  hide: "Hide the message",
  dismiss: "Dismiss the report",
  resolutions: {
    DISMISSED: "Report dismissed",
    HIDDEN: "Message hidden",
  },
  hiddenNote:
    "Hidden — the buyer and the brand see “Message hidden by a moderator”.",
};

export const newArrivalsTexts: Widen<typeof uk.newArrivalsTexts> = {
  title: "New in",
  subtitle: (days: number) =>
    days >= 30
      ? "Things that arrived on FULLA in the last month · updated daily"
      : `Things that arrived on FULLA in the last ${days} ${days === 1 ? "day" : "days"} · updated daily`,
  groups: {
    thisWeek: "This week",
    lastWeek: "Last week",
    earlier: "Earlier this month",
  },
  empty: "Nothing new yet. Check back a little later.",
  emptyLink: "Go to the catalogue",
  listLabel: "New in",
  badgeUntil: (date: string) => `New until ${date}`,
  badgeHint: (days: number) =>
    `A product stays in “New in” for ${days} ${days === 1 ? "day" : "days"} from its first publication. Publishing it again doesn't change that.`,
};

export const eventsTexts: Widen<typeof uk.eventsTexts> = {
  menu: "Clothes for an event",
  title: "Where are you going?",
  subtitle: "Pick an event: we have the pieces from Ukrainian brands ready.",
  summary: (items: number, price: string) =>
    `${items} ${pluralUk(items, ["item", "items", "items"])} from ${price}`,
  open: "Choose an outfit",
  openLabel: (name: string) => `${name}: choose an outfit`,
  all: "All events",
  switchLabel: "Events",
  sectionsLabel: "For whom",
  sections: { all: "All", women: "Women", men: "Men" },
  events: {
    wedding: {
      name: "Wedding",
      lead: "Outfits for the guests: dresses, suits and menswear.",
      tip: "There are no white dresses here: that colour is the bride's.",
    },
    newYear: {
      name: "New Year",
      lead: "Shine, velvet and dresses to meet midnight in.",
      tip: "Choose one bright piece and keep the rest calm.",
    },
    birthday: {
      name: "Birthday",
      lead: "For your own party and for someone else's.",
      tip: "Going as a guest? Ask about the dress code first.",
    },
    travel: {
      name: "Travel",
      lead: "Comfortable layers for the road, the city and changing weather.",
      tip: "Take pieces of similar shades: they make more outfits.",
    },
    vacation: {
      name: "Holiday",
      lead: "Light dresses, shorts and linen for the sea and the heat.",
      tip: "Linen creases, but it keeps you cool.",
    },
    graduation: {
      name: "Graduation",
      lead: "Evening dresses and suits for the big night.",
      tip: "Order early to leave time for alterations.",
    },
    interview: {
      name: "Job interview",
      lead: "Jackets, shirts and straight trousers, nothing extra.",
      tip: "Try it all on the day before and check that it is comfortable to sit in.",
    },
  },
  groups: {
    dresses: "Dresses",
    suits: "Suits",
    shirts: "Shirts and blouses",
    jackets: "Jackets and waistcoats",
    shine: "Shine and velvet",
    tops: "Tops and T-shirts",
    skirts: "Skirts",
    cozy: "Jumpers and hoodies",
    trousers: "Trousers",
    outer: "Outerwear",
    linen: "Linen and beach",
    shorts: "Shorts",
    menJackets: "Men's jackets",
    menShirts: "Men's shirts and vyshyvankas",
    menTrousers: "Men's trousers",
  },
  filtersLabel: "Find an outfit",
  whatTitle: "What are you looking for?",
  paletteTitle: "Colour palette",
  paletteHint: "Is there a colour dress code? Pick a palette, then your shade.",
  shadesLabel: "Shades",
  allShades: "All shades",
  removeShade: "Remove the shade",
  addShade: "Put the shade back",
  families: {
    light: "White and milky",
    pink: "Powder and pink",
    wine: "Wine and red",
    caramel: "Beige and chocolate",
    sun: "Sun and terracotta",
    green: "Greens",
    sea: "Sky and sea",
    violet: "Lavender",
    night: "Grey and black",
  },
  shades: {
    white: "White",
    milky: "Milky",
    powder: "Powder",
    dustyRose: "Dusty rose",
    pink: "Pink",
    fuchsia: "Fuchsia",
    red: "Red",
    marsala: "Marsala",
    burgundy: "Burgundy",
    beige: "Beige",
    camel: "Camel",
    mocha: "Mocha",
    brown: "Brown",
    chocolate: "Chocolate",
    butter: "Butter",
    yellow: "Yellow",
    mustard: "Mustard",
    peach: "Peach and orange",
    terracotta: "Terracotta",
    mint: "Mint",
    olive: "Olive",
    khaki: "Khaki",
    green: "Green",
    emerald: "Emerald",
    lightBlue: "Light blue",
    turquoise: "Turquoise",
    blue: "Blue",
    electric: "Electric blue",
    navy: "Navy",
    lavender: "Lavender",
    purple: "Purple",
    plum: "Plum",
    metallic: "Silver and gold",
    gray: "Grey",
    graphite: "Graphite",
    black: "Black",
  },
  emptyFilter: "There is nothing in this palette now.",
  reset: "Clear the choice",
  outfit: "Ready outfit:",
  nextOutfit: "Another outfit",
  thingLabel: (name: string, price: string) => `${name}, ${price}`,
  more: "Show more",
  moreLabel: (group: string) => `${group}: show more`,
  loading: "Gathering the pieces…",
  error: "Couldn't load the pieces",
  retry: "Try again",
  empty: "There are too few pieces in the catalogue for this now.",
  emptyLink: "Go to the catalogue",
};

export const looksTexts: Widen<typeof uk.looksTexts> = {
  title: "Looks",
  subtitle: "Things that are worn together · refreshed every 3 days",
  count: (items: number, brands: number) =>
    `${items} ${items === 1 ? "item" : "items"} from ${brands} ${brands === 1 ? "brand" : "brands"}`,
  swipe: "Swipe the look",
  swipeLabel: (title: string) => `${title}: swipe the look`,
  empty: "No looks right now: the catalogue has too few things for them.",
  emptyLink: "Go to the catalogue",
  loading: "Putting the looks together…",
  error: "Couldn't load the looks",
  retry: "Try again",
};

export const rewardsTexts: Widen<typeof uk.rewardsTexts> = {
  brandOfWeek: "Brand of the week",
  brandOfWeekHint: "The brand with the most completed orders last week",
  viewBrand: "View brand",
  brandOfWeekLogo: (name: string) => `${name} logo`,
  badges: {
    BUYERS_FAVORITE: "Buyers' favourite",
    FAST_SHIPPING: "Fast shipping",
    FAST_REPLIES: "Replies fast",
    FEW_RETURNS: "Few returns",
  },
  badgesShort: {
    BUYERS_FAVORITE: "Favourite",
    FAST_SHIPPING: "Fast shipping",
    FAST_REPLIES: "Replies fast",
    FEW_RETURNS: "Few returns",
  },
  badgeHints: {
    BUYERS_FAVORITE:
      "At least 10 reviews from real buyers and an average rating of 4.5 or more",
    FAST_SHIPPING:
      "At least 90% of the orders of the last 30 days shipped within 2 days",
    FAST_REPLIES: "Answers buyers' questions in under a day on average",
    FEW_RETURNS: "Fewer than 5% of the items sold in the last 90 days returned",
  },
  tiers: { NEW: "New", SILVER: "Silver", GOLD: "Gold" },
  tierBadge: { SILVER: "Silver brand", GOLD: "Gold brand" },
  tierHints: {
    SILVER: "20+ completed orders in the last 90 days",
    GOLD: "100+ completed orders in 90 days and an average rating of 4.3 or more",
  },
  infoLabel: (name: string) => `${name}: what it is for`,
  brandBadgesLabel: "Brand awards",

  nav: "Rewards",
  title: "Rewards",
  intro:
    "Sell through FULLA, ship fast and answer buyers — your brand earns awards and more views in the feed.",
  howLink: "How it works",
  loading: "Loading…",
  level: "Your level",
  boost: (boost: string) => `Feed views ×${boost}`,
  newBrandUntil: (date: string) => `New brand: extra feed views until ${date}`,
  nextLevel: (tier: string) => `To the «${tier}» level`,
  topLevel: "The highest level — keep it up!",
  ratingNeeded: (rating: string) => `and an average rating of ${rating}+`,
  currentRating: (rating: string) => `now ${rating}`,
  noRating: "no reviews yet",
  badgesTitle: "Awards",
  earned: "Earned",
  revoked: (date: string) => `Removed by the administrator until ${date}`,
  weekTitle: "Brand of the week",
  weekCurrent:
    "This week you are the Brand of the week! Your brand is first on the home page.",
  weekNotEligible:
    "Your brand sits this week out: the Brand of the week can't win twice in a row.",
  weekLead: "You lead the week right now",
  weekEnds: (date: string) => `The week ends on ${date}`,
  weekProgress: (orders: number, items: number) =>
    `This week: ${orders} ${orders === 1 ? "order" : "orders"}, ${items} ${items === 1 ? "item" : "items"}`,
  historyTitle: "History",
  historyEmpty: "The brand hasn't been the Brand of the week yet.",
  historyItem: (range: string) => `Brand of the week ${range}`,
  historyRevoked: "removed",
  soon: "A commission discount for Gold brands — coming soon.",
  more: {
    orders: (n: number) => `${n} more ${n === 1 ? "sale" : "sales"}`,
    reviews: (n: number) => `${n} more ${n === 1 ? "review" : "reviews"}`,
    fiveStarReviews: (n: number) =>
      `${n} more 5-star ${n === 1 ? "review" : "reviews"}`,
    fastOrders: (n: number) =>
      `${n} more ${n === 1 ? "order" : "orders"} shipped within 2 days`,
    questions: (n: number) =>
      `${n} more ${n === 1 ? "question" : "questions"} from buyers`,
    items: (n: number) =>
      `${n} more ${n === 1 ? "item" : "items"} without a return`,
    weekOrders: (n: number) =>
      `${n} more ${n === 1 ? "sale" : "sales"} to pass the leader`,
    weekItems: (n: number) =>
      `${n} more ${n === 1 ? "item" : "items"} in orders (at least 5)`,
    replyFaster: "answer faster: the median must be under a day",
  },
  progressLabel: (name: string, value: number, target: number) =>
    `${name}: ${value} of ${target}`,

  howTitle: "How it works",
  backToRewards: "← Back to rewards",
  howIntro:
    "Everything is counted automatically from FULLA's data, once a day. The rules are the same for every brand.",
  howCountsTitle: "What counts",
  howCounts: [
    "A completed order is delivered and paid (by card or on delivery), with no return.",
    "Cancelled, unpaid and returned orders don't count; exchanges do.",
    "A brand's orders from itself don't count.",
    "A verified review comes from a buyer who really bought that product.",
  ],
  howWeekTitle: "Brand of the week",
  howWeek: [
    "Every Monday at 00:00 (Kyiv) the brand with the most completed orders of the past week wins — at least 5 items.",
    "On a tie: the bigger sum, then more verified reviews.",
    "For 5 days the brand is the first slide of the home page.",
    "No brand can win twice in a row.",
  ],
  howBadgesTitle: "Awards",
  howLevelsTitle: "Levels",
  howLevels: [
    "New — from the start.",
    "Silver — 20+ completed orders in 90 days; feed views ×1.1.",
    "Gold — 100+ completed orders in 90 days and an average rating of 4.3+; views ×1.2.",
    "A new brand gets another ×1.3 for the first 14 days after its first publication.",
  ],
  howFeed:
    "The feed boost is soft: it shows your products a little more often and never outweighs what a buyer likes.",
  howRemovalTitle: "Removing awards",
  howRemoval:
    "The administrator can remove an award, the level or the Brand of the week, with a reason, for 30 days.",

  adminNav: "Rewards",
  adminTitle: "Brand rewards",
  adminWeek: "Current Brand of the week",
  adminNoWeek: "There is no Brand of the week this week.",
  adminWeekNumbers: (orders: number, items: number, amount: string) =>
    `${orders} ${orders === 1 ? "order" : "orders"}, ${items} ${items === 1 ? "item" : "items"}, ${amount}`,
  adminBrands: "Brands",
  adminEmpty: "Nothing has been counted yet.",
  adminNumbers: (orders: number, reviews: number) =>
    `${orders} ${orders === 1 ? "order" : "orders"} in 90 days · ${reviews} ${reviews === 1 ? "review" : "reviews"}`,
  adminNoBadges: "No awards",
  adminRevoke: "Remove",
  adminRevokeTitle: (brand: string) => `Remove a reward: ${brand}`,
  adminReward: "What to remove",
  adminReason: "Reason",
  adminReasonHint: "1 to 500 characters; the brand sees it in the cabinet.",
  adminConfirm: "Remove for 30 days",
  adminCancel: "Cancel",
  adminRevokedUntil: (date: string) => `removed until ${date}`,
  adminKinds: {
    BUYERS_FAVORITE: "Buyers' favourite",
    FAST_SHIPPING: "Fast shipping",
    FAST_REPLIES: "Replies fast",
    FEW_RETURNS: "Few returns",
    TIER: "Level (back to «New»)",
    BRAND_OF_WEEK: "Brand of the week",
  },
};

/** «5,000 ₴»: the gift certificate's sums. */
function uah(amount: number): string {
  return `${amount.toLocaleString("en-US")}\u00a0₴`;
}

export const certificateTexts: Widen<typeof uk.certificateTexts> = {
  menu: "FULLA gift card",
  pageTitle: "FULLA gift card",
  heading: "FULLA gift card",
  subtitle: (brands: number) =>
    `Give the choice: ${brands} Ukrainian ${brands === 1 ? "brand" : "brands"} in one gift card`,
  subtitleNoCount: "Give the choice: Ukrainian brands in one gift card",
  amount: uah,
  cardBrand: "FULLA",
  cardKind: "Gift card",
  cardFor: "for any item of any brand",
  cardLabel: (amount: number) => `FULLA gift card for ${uah(amount)}`,
  amountsLabel: "Amount",
  benefitsLabel: "Gift card benefits",
  benefits: [
    "Any item of any brand on FULLA",
    "Can be spent in parts",
    "Arrives by email at once, with your greeting",
  ],
  to: "To",
  toPlaceholder: "Name",
  email: "Recipient's email",
  from: "From",
  fromPlaceholder: "Your name",
  greeting: "Greeting",
  greetingPlaceholder: "A few warm words",
  optional: "optional",
  greetingCount: (length: number, max: number) => `${length} / ${max}`,
  emailRequired: "Enter the recipient's email",
  emailFormat: "Check the email format",
  greetingTooLong: (max: number) => `A greeting is up to ${max} characters`,
  buy: (amount: number) => `Buy gift card · ${uah(amount)}`,
  demoSmall: "Demo mode: payment and sending will come later",
  confirmTitle: "FULLA gift card",
  confirmTo: "To",
  confirmGreeting: "Greeting",
  confirmDemo:
    "This is a demo: the gift card is not sent yet and no payment is taken",
  confirmOk: "Got it",
};

export const swipeGuideTexts: Widen<typeof uk.swipeGuideTexts> = {
  open: "How the swipe feed works",
  // draft, Nastia will write the text
  title: "How the swipe feed works",
  // draft, Nastia will write the text
  lineSwipe:
    "Swipe right if you like it, left if you don't. Every swipe tells us a little about your taste.",
  // draft, Nastia will write the text
  lineLearns:
    "The feed learns from your swipes: brands you like show up more often, and after «Not today» similar things — same brand, category and colour — come up less for a while.",
  // draft, Nastia will write the text
  lineSettings:
    "To tune the feed even closer, open ✦ → «Set up the feed» and pick your favourite brands, colours and style.",
  // draft, Nastia will write the text
  lineMix:
    "New arrivals, things for the season and the weather, and what others like right now come up a little more often. We also mix in brands that are new to you.",
  // draft, Nastia will write the text
  lineFavorites:
    "Everything you liked waits in Favourites — come back and buy whenever it suits you.",
  // draft, Nastia will write the text
  start: "Start swiping",
  close: "Close",
};

export const tailoringTexts = {
  labels: {
    height: "Height",
    chest: "Chest",
    waist: "Waist",
    hips: "Hips",
    sleeve: "Sleeve length",
    inseam: "Inseam",
    shoulders: "Shoulder width",
  },
  short: {
    height: "Height",
    chest: "Chest",
    waist: "Waist",
    hips: "Hips",
    sleeve: "Sleeve",
    inseam: "Inseam",
    shoulders: "Shoulders",
  },
  tips: {
    height:
      "Stand straight against a wall without shoes, from the top of the head to the floor.",
    chest:
      "Around the fullest part of the chest, the tape parallel to the floor.",
    waist:
      "Around the narrowest part of the waist, without pulling the stomach in.",
    hips: "Around the fullest part of the hips, feet together.",
    sleeve: "From the shoulder point to the wrist along a slightly bent arm.",
    inseam: "From the crotch to the floor along the inside of the leg.",
    shoulders: "From one shoulder point to the other across the back.",
  },
  cm: "cm",
  range: (min: number, max: number) => `${min}–${max} cm`,
  outOfRange: (min: number, max: number) => `Enter ${min} to ${max} cm`,
  required: "Fill in this measurement",
  halfStep: "Up to 0.5 cm precision",
  tile: "Made to measure",
  tileLabel: "Make it to my measurements",
  panelTitle: (surcharge: string, min: number, max: number) =>
    `Made to your measurements · ${surcharge} · ${min}–${max} days`,
  surcharge: (amount: string) => `+${amount}`,
  howToMeasure: "How to measure",
  guideTitle: "How to measure",
  guideIntro:
    "Measure with a soft tape over underwear; keep the tape snug but not tight. It's easier if someone helps.",
  guideFigure: "A silhouette with the measurement lines",
  guideClose: "Got it",
  comment: "Comment for the brand",
  commentHint: "Optional, up to 500 characters",
  commentTooLong: "No more than 500 characters",
  prefilled: "We filled in your saved measurements",
  saveToProfile: "Save the measurements to my profile for next orders",
  add: "Add to cart",
  adding: "Adding…",
  save: "Save measurements",
  saving: "Saving…",
  close: "Close",
  cartSize: "Made to measure",
  change: "Change",
  changeLabel: (name: string) => `Change the measurements: ${name}`,
  changeTitle: "Your measurements",
  leadTime: (min: number, max: number) => `Tailoring ${min}–${max} days`,
  noReturnWarning:
    "Items made to your measurements usually can't be returned. The brand sets the terms.",
  understand: "I understand",
  understandRequired:
    "Confirm that you understand the terms for made-to-measure items",
  parcelLeadTime: (min: number, max: number) =>
    `Tailoring ${min}–${max} days, then delivery`,
  myTitle: "My measurements",
  myLead:
    "We'll fill them in when you order an item made to measure. Only you and the brand you order from see them.",
  myEmpty: "No saved measurements yet.",
  myUpdated: (date: string) => `Updated ${date}`,
  mySaved: "Measurements saved",
  myDelete: "Delete measurements",
  myDeleteConfirm: "Delete the saved measurements?",
  myDeleted: "Measurements deleted",
  myEdit: "Change",
  myAdd: "Add measurements",
  myCancel: "Cancel",
  myAtLeastOne: "Fill in at least one measurement",
  cabinetTitle: "Made to measure",
  cabinetEnabled: "Can be made to the buyer's measurements",
  cabinetSurcharge: "Surcharge, ₴",
  cabinetLeadTime: "Tailoring time, days",
  cabinetFrom: "from",
  cabinetTo: "to",
  cabinetMeasurements: "Measurements needed",
  cabinetHint:
    "For trousers usually waist, hips and inseam; for a dress — chest, waist, hips and height.",
  cabinetSave: "Save",
  cabinetSaving: "Saving…",
  cabinetSaved: "Saved",
  cabinetLeadInvalid: "Enter 1 to 365 days, «from» not more than «to»",
  cabinetSurchargeInvalid: "Surcharge from 0 to 1,000,000 ₴",
  cabinetMeasurementsInvalid: "Choose at least one measurement",
  cabinetCheckoutOff:
    "Made to measure is available when ordering on FULLA is on.",
  orderTitle: "Made to measure",
  orderComment: "Buyer's comment",
  orderLeadTime: (min: number, max: number) =>
    `Tailoring time: ${min}–${max} days`,
};

export const sellTexts: Widen<typeof uk.sellTexts> = {
  pageTitle: "Sell on FULLA — for Ukrainian brands",
  metaDescription:
    "Become a FULLA brand: buyers find your pieces in the swipe feed, and payments go straight to your LiqPay account. No commission for the first months.",
  title: "Your brand in the feed people swipe",
  lead: "Add your pieces once. FULLA shows them to buyers whose style, season and size they suit.",
  cta: "Register your brand",
  howLink: "How it works",
  facts: [
    "Free registration",
    "No commission for the first months",
    "Payments straight to your LiqPay",
  ],
  howTitle: "From registration to a sale",
  steps: [
    {
      title: "Create a cabinet",
      text: "Fill in the brand profile, verify your website and connect your LiqPay.",
    },
    {
      title: "Add your pieces",
      text: "Import the catalogue from your website, upload a CSV or fill in the cards by hand.",
    },
    {
      title: "Ship the orders",
      text: "The order comes to your cabinet, the money to your account. You pack and ship.",
    },
  ],
  demo: {
    productName: "Your piece",
    profile: [
      { label: "Name", value: "Your brand" },
      { label: "Website", value: "verified" },
      { label: "LiqPay", value: "connected" },
    ],
    order: "New order",
    paid: "paid",
  },
  dutiesTitle: "Who does what",
  duties: {
    fulla: {
      title: "FULLA",
      items: [
        "Shows your pieces in the feed, the catalogue and the search",
        "Lets buyers try pieces on with FULLA+ before ordering",
        "Keeps orders, questions and returns in one cabinet",
        "Reviews disputes when you can't agree",
      ],
    },
    brand: {
      title: "Your brand",
      items: [
        "Is a registered business (FOP or TOV) and the seller for the buyer",
        "Keeps only what is in stock in the catalogue",
        "Ships the orders and adds the tracking number",
        "Answers questions and return requests",
      ],
    },
  },
  faqTitle: "Frequently asked questions",
  faq: [
    {
      question: "How much does it cost?",
      answer:
        "Registration is free, and we take no commission for the first months. After that the commission will apply only to completed orders; we will announce the rate in advance.",
    },
    {
      question: "How do my pieces get into the feed?",
      answer:
        "Publish a product card in the cabinet and it appears in the swipe feed, the catalogue and the search. The feed takes the buyer's style and the season into account and gives every brand a place.",
    },
    {
      question: "Who is responsible for delivery?",
      answer:
        "Your brand: you ship the order to the buyer and add the tracking number in the cabinet.",
    },
    {
      question: "What about returns?",
      answer:
        "The buyer sends a request on FULLA and you answer it in the cabinet. You also choose there who pays for the return shipping. If you can't agree, FULLA reviews the dispute.",
    },
    {
      question: "How soon do I get the money?",
      answer:
        "Card payments go straight to your LiqPay account: FULLA does not hold your money. When it reaches your bank card or account depends on LiqPay's terms.",
    },
  ],
  finalTitle: "Your place in the feed is waiting",
};

export const advertiseTexts: Widen<typeof uk.advertiseTexts> = {
  pageTitle: "Advertise on FULLA",
  metaDescription:
    "Advertise on FULLA: a home page banner, a boost in the swipe feed, looks of the week, the catalogue menu, Instagram and the newsletter. Leave a request and we will write to you.",
  title: "Tell people who are looking for you about your brand",
  lead: "Advertising on FULLA — among people who already swipe Ukrainian clothes",
  cta: "Leave a request",
  formatsTitle: "Formats",
  price: "Price on request",
  formats: {
    HOME_BANNER: {
      title: "Home page banner",
      text: "The first slide of the carousel, seen as soon as the site opens.",
    },
    FEED_BOOST: {
      title: "Boost in the swipe feed",
      text: "Your products are among the first more often, for the gender and season you need.",
    },
    WEEKLY_LOOK: {
      title: "A place in the looks of the week",
      text: "Your piece in a ready look next to other Ukrainian brands.",
    },
    MENU_SELECTION: {
      title: "A selection in the catalogue menu",
      text: "A separate selection of your pieces in the menu where buyers start their search.",
    },
    INSTAGRAM: {
      title: "A mention on Instagram and in the FULLA newsletter",
      text: "A story about your brand or event in our channels.",
    },
  },
  audienceTitle: "Who it is for",
  audience: [
    {
      title: "Brands on FULLA",
      text: "Brands with FULLA badges get a discount on advertising.",
    },
    {
      title: "And others too",
      text: "Ukrainian shops, events and collaborations.",
    },
  ],
  termsTitle: "Terms",
  terms: [
    {
      title: "The “Advertisement” label is required",
      text: "Every advertising place on FULLA is labelled “Advertisement”, so buyers can see that it is one.",
    },
    {
      title: "Price on request",
      text: "We agree the cost and the dates with you before the start.",
    },
  ],
  formTitle: "Leave a request",
  form: {
    brandName: "Brand name",
    contactName: "Contact person",
    email: "Email",
    phone: "Phone (optional)",
    formats: "What are you interested in",
    message: "Message",
    privacyStart: "I agree to the",
    privacyLink: "privacy policy",
    submit: "Send the request",
    submitting: "Sending…",
    thanks: "Thank you! We will write to you within 2 working days",
    phoneInvalid: "Check the phone number: for example, +380 67 123 45 67",
    formatsRequired: "Choose at least one format",
    messageRequired: "Write a few words about the advertising",
    messageTooLong: "The message must be up to 1000 characters",
    privacyRequired: "We need your consent to send the request",
  },
  admin: {
    nav: "Advertising requests",
    title: "Advertising requests",
    empty: "No requests.",
    loading: "Loading…",
  },
};
