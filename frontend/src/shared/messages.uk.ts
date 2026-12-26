import type { CsvRowCode, ErrorCode, ProductCategory } from "../api/types";
import type { ColorGroupKey, ColorKey } from "./colors";

/**
 * Names of the fixed clothing categories (ADR-0019), keyed like the backend's ProductCategory.
 * The catalogue filter, its chips, the cabinet form and the cabinet list all use these.
 */
export const categoryLabels: Record<ProductCategory, string> = {
  tops: "Футболки й топи",
  shirts: "Сорочки й блузи",
  knitwear: "Светри, худі й світшоти",
  dresses: "Сукні",
  skirts: "Спідниці",
  trousers: "Штани й джинси",
  shorts: "Шорти",
  jackets: "Піджаки й жакети",
  outerwear: "Верхній одяг (пальта, куртки)",
  suits: "Костюми й комплекти",
  jumpsuits: "Комбінезони",
  home: "Білизна й домашній одяг",
  other: "Інше",
};

/** «Колір» of the filter panel: the names of FULLA's fixed colours (shared/colors.ts). */
export const colorLabels: Record<ColorKey, string> = {
  white: "Білий",
  black: "Чорний",
  gray: "Сірий",
  beige: "Бежевий",
  brown: "Коричневий",
  blue: "Синій",
  green: "Зелений",
  red: "Червоний",
  pink: "Рожевий",
  milky: "Молочний",
  cream: "Кремовий",
  sand: "Пісочний",
  "light-blue": "Блакитний",
  navy: "Темно-синій",
  olive: "Оливковий",
  khaki: "Хакі",
  mint: "М'ятний",
  burgundy: "Бордовий",
  powder: "Пудровий",
  yellow: "Жовтий",
  mustard: "Гірчичний",
  orange: "Помаранчевий",
  terracotta: "Теракотовий",
  purple: "Фіолетовий",
  lavender: "Лавандовий",
  multicolor: "Мультиколор / принт",
  metallic: "Металік (срібний, золотий)",
};

/** The small titles over the groups of «Більше кольорів». */
export const colorGroupLabels: Record<ColorGroupKey, string> = {
  light: "Світлі",
  blues: "Сині",
  greens: "Зелені",
  reds: "Червоні й рожеві",
  warm: "Жовті й помаранчеві",
  purples: "Фіолетові",
  other: "Інше",
};

/**
 * Shown under «Назва бренду» when only the name is wrong. The US-22.1 S2 hint for
 * PROFILE_INVALID also asks for a logo image, which is misleading under the name field.
 * PROVISIONAL: the name part of that hint plus the limits from US-22.1 CL.
 */
export const brandNameInvalidMessage = "Вкажіть назву бренду (2–50 символів)";

/**
 * Under «Сайт бренду» for PROFILE_INVALID on websiteUrl (registration and profile).
 * PROVISIONAL: no story gives this text (Q-08).
 */
export const websiteUrlInvalidMessage =
  "Вкажіть адресу сайту бренду, що починається з https://, наприклад https://brand.com.ua";

/**
 * The only place for Ukrainian error texts (api.md §3.2, ADR-0008).
 * A code added to ErrorCode without a text here fails the typecheck.
 */
export const messages: Record<ErrorCode, string> = {
  // Exact texts from the user stories — do not reword.
  EMAIL_TAKEN_OR_INVALID:
    "Цей email вже використовується або має некоректний формат", // US-21 S2
  // From the task text (ADR-0016): the buyer's «Email або номер телефону».
  LOGIN_INVALID: "Введіть email або номер телефону у форматі +380…",
  INVALID_CREDENTIALS: "Невірний email або пароль", // US-21.1 S2
  // Login: what exactly is wrong, under that field (ADR-0018)
  EMAIL_NOT_FOUND: "Акаунт з такою поштою не знайдено",
  WRONG_PASSWORD: "Неправильний пароль",
  BRAND_NAME_MISMATCH: "Назва бренду не збігається з вказаною при реєстрації",
  NAME_MISMATCH: "Імʼя не збігається з вказаним при реєстрації",
  PROFILE_INVALID:
    "Вкажіть назву бренду та завантажте зображення у форматі JPG, PNG або WEBP", // US-22.1 S2
  CARD_INVALID_PRICE_OR_PHOTO:
    "Вкажіть коректну ціну більше нуля та додайте фотографію товару", // US-25.1 S2
  CARD_INVALID_URL:
    "Введіть повне посилання на сторінку товару, що починається з https:// або http://", // US-26 S2
  CONSENT_REQUIRED:
    "Для показу товарів на платформі необхідно підтвердити згоду на демонстрацію матеріалів бренду", // US-22.2 S2
  PUBLISH_FIELDS_MISSING:
    "Заповніть усі обов'язкові поля картки (назва, фото, ціна, посилання) перед публікацією", // US-31 S2
  // Q-08 stopgap: the US-22.1 S2 text; the card form will need the US-25.1 S2 text instead.
  IMAGE_INVALID:
    "Вкажіть назву бренду та завантажте зображення у форматі JPG, PNG або WEBP",

  // PROVISIONAL: no story gives a text for these codes (Q-08, Q-13).
  // To be replaced by the designer/lead.
  PASSWORD_TOO_SHORT: "Пароль має містити від 8 до 72 символів",
  RETURN_INVALID:
    "Перевірте заявку: тип, причину, товари й коментар до 500 символів",
  RETURN_PHOTO_REQUIRED:
    "Додайте хоча б одне фото: для браку чи не того товару воно обовʼязкове",
  RETURN_WINDOW_CLOSED:
    "Повернути чи обміняти можна протягом 14 днів після отримання замовлення",
  RETURN_QUANTITY_EXCEEDED: "Ця річ уже є в іншій заявці на повернення",
  EXCHANGE_VARIANT_UNAVAILABLE:
    "Такого розміру чи кольору цього товару зараз немає в наявності",
  MEASUREMENTS_INVALID:
    "Перевір мірки: заповни всі поля в межах, указаних біля них",
  TAILORING_INVALID: "Перевір налаштування пошиття: доплату, термін і мірки",
  TOO_MANY_REQUESTS: "Забагато спроб. Спробуйте ще раз за хвилину",
  REVIEW_TEXT_REJECTED:
    "У тексті є неприпустимі слова. Перепишіть, будь ласка, без них",
  REVIEW_NOT_PURCHASED: "Відгук можуть залишити ті, хто купив і отримав цю річ",
  VALIDATION_FAILED: "Перевірте введені дані та спробуйте ще раз",
  UNAUTHENTICATED: "Увійдіть, щоб продовжити",
  FORBIDDEN: "Немає доступу. Оновіть сторінку та спробуйте ще раз",
  NOT_FOUND: "Не знайдено",
  SERVICE_UNAVAILABLE: "Сервіс тимчасово недоступний. Спробуйте пізніше",
  CONSENT_LOCKED: "Надану згоду не можна скасувати в кабінеті",
  PROFILE_INCOMPLETE: "Спочатку збережіть назву бренду в профілі",
  CARD_INVALID_NAME: "Вкажіть назву товару (до 100 символів)",
  CARD_NOT_EDITABLE:
    "Опубліковану картку не можна редагувати. Спочатку зніміть її з публікації",
  INVALID_STATE: "Стан картки вже змінився. Оновіть сторінку",
  // Brand site import (ADR-0017). PROVISIONAL: no story gives these texts (Q-08).
  SITE_NOT_SET: "Спочатку вкажіть сайт бренду в профілі",
  SITE_VERIFICATION_FAILED:
    "Не вдалося підтвердити сайт: мета-тег або файл з кодом не знайдено на головній сторінці. Перевірте, що зміни опубліковані, і спробуйте ще раз",
  SITE_NOT_VERIFIED: "Спочатку підтвердьте, що сайт належить вашому бренду",
  SITE_UNREACHABLE:
    "Не вдалося відкрити ваш сайт. Перевірте, що він працює, і спробуйте пізніше",
  SITE_ROBOTS_DISALLOWED:
    "Файл robots.txt вашого сайту забороняє FULLA-bot читати сторінки товарів",
  NO_PRODUCTS_FOUND:
    "На сайті не знайдено одягу: немає товарного фіду, Shopify-каталогу чи розмітки товарів. Додайте посилання на товарний фід",
  FEED_FORMAT_UNSUPPORTED:
    "Формат вашого фіду не підтримується. Потрібен XML-фід для Google Merchant / Facebook (з полями g:id, g:title, g:price) або для Rozetka / Prom (YML). CSV поки не підтримується",
  IMPORT_TOO_FREQUENT: "Імпорт можна запускати не частіше ніж раз на 10 хвилин",
  IMPORT_FAILED: "Імпорт перервався. Спробуйте запустити його ще раз",
  PRODUCT_NOT_ON_SITE: "Цього товару більше немає на сайті бренду",
  // PROVISIONAL (ADR-0017 addendum (3)): no story gives this text.
  CSV_INVALID:
    "Не вдалося прочитати файл. Збережіть таблицю як CSV (до 1 МБ, до 1000 товарів) за шаблоном і спробуйте ще раз",
  // PROVISIONAL: no story gives this text (DEMO password reset by code).
  RESET_CODE_INVALID:
    "Код неправильний або застарів. Перевірте його або запросіть новий",
  // From the task text (ADR-0012 limits), no story yet.
  FAVORITES_LIMIT_REACHED:
    "Вподобане заповнене. Видаліть кілька товарів, щоб додати нові.",
  // Checkout on the platform (ADR-0029). PROVISIONAL: no story gives these texts yet.
  VARIANTS_INVALID:
    "Перевірте розміри: кожен розмір один раз, залишок — ціле число від 0, артикул — латиниця й цифри",
  SIZE_REQUIRED: "Оберіть розмір",
  QUANTITY_INVALID: "Кількість — від 1 до 99",
  OUT_OF_STOCK: "Стільки немає в наявності. Зменште кількість",
  PRODUCT_UNAVAILABLE:
    "Цей товар зараз не можна купити на FULLA. Його можна знайти на сайті бренду",
  CART_EMPTY: "Кошик порожній",
  PRICE_CHANGED:
    "Ціна змінилася, поки ви оформлювали замовлення. Перевірте нову суму й підтвердьте ще раз",
  CHECKOUT_NAME_INVALID: "Вкажіть імʼя та прізвище літерами",
  CHECKOUT_PHONE_INVALID: "Вкажіть номер у форматі +380 XX XXX XX XX",
  CHECKOUT_EMAIL_INVALID: "Вкажіть email у форматі name@example.com",
  DELIVERY_INVALID:
    "Оберіть місто й відділення (або вкажіть адресу для курʼєра)",
  TERMS_NOT_ACCEPTED: "Щоб оформити замовлення, погодьтеся з умовами",
  RESERVATION_EXPIRED: "Час на оплату минув. Оформіть замовлення ще раз",
  PAYMENT_SIGNATURE_INVALID: "Не вдалося підтвердити оплату",
  PAYMENT_NOT_CONFIGURED: "Бренд ще не налаштував оплату",
  PAYMENT_METHOD_UNAVAILABLE:
    "Цей спосіб оплати не приймає один із брендів у кошику",
  PAYMENT_SETTINGS_INVALID:
    "Перевірте ключ: лише латинські літери, цифри й «_», без пробілів",
  PAYMENT_KEYS_INVALID:
    "LiqPay не прийняв ключі. Перевірте, що вони скопійовані повністю й відповідають режиму (тестовий чи бойовий)",
  TTN_INVALID: "ТТН Нової Пошти — 14 цифр",
  CANCEL_REASON_REQUIRED: "Вкажіть причину скасування",
  SUBSCRIPTION_REQUIRED: "Ця функція доступна з підпискою FULLA+",
  TRY_ON_CONSENT_REQUIRED:
    "Щоб завантажити фото, погодьтеся з умовами його використання",
  TRY_ON_PHOTO_REQUIRED: "Спершу завантажте своє фото в профілі",
  TRY_ON_FAILED: "Не вдалося приміряти. Спробуйте ще раз",
  TRY_ON_GARMENT_UNSUPPORTED: "Примірка для цього типу одягу поки недоступна",
  // «Знижки й акції». PROVISIONAL: from the task text, no story yet.
  CARD_INVALID_OLD_PRICE: "Стара ціна має бути більшою за нову",
  PROMO_NOT_FOUND: "Такого промокоду немає",
  PROMO_EXPIRED: "Термін дії промокоду минув",
  PROMO_MIN_ORDER: "Сума замовлення замала для цього промокоду",
  PROMO_ALREADY_USED: "Промокод діє лише на перше замовлення",
};

/**
 * Ukrainian plural form for a count: «1 товар», «3 товари», «5 товарів», «11 товарів»,
 * «21 товар». `forms` = [one, few, many].
 */
export function pluralUk(
  count: number,
  forms: readonly [one: string, few: string, many: string],
): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return forms[1];
  }
  return forms[2];
}

/** «1 товар», «3 товари», «5 товарів», «11 товарів», «21 товар». */
export function productsCount(count: number): string {
  return `${count} ${pluralUk(count, ["товар", "товари", "товарів"])}`;
}

/** «1 новий товар», «3 нові товари», «5 нових товарів». */
export function newProductsCount(count: number): string {
  const words = pluralUk(count, [
    "новий товар",
    "нові товари",
    "нових товарів",
  ]);
  return `${count} ${words}`;
}

/** «1 бренд», «3 бренди», «5 брендів». */
export function brandsCount(count: number): string {
  return `${count} ${pluralUk(count, ["бренд", "бренди", "брендів"])}`;
}

/** Common parts of the «Вподобане» page (shared/SavedProducts). */
export const savedProductsTexts = {
  count: (count: number) => productsCount(count),
  goToBrandSite: "Перейти на сайт бренду",
  goToBrandSiteLabel: (name: string) =>
    `Перейти на сайт бренду: ${name} (відкриється в новій вкладці)`,
  /** A compact card in the list opens the full card over the page. */
  openCardLabel: (name: string) => `Відкрити картку: ${name}`,
  closeCard: "Закрити картку",
  /** «✕» on a tile: «Прибрати з вподобаного «Сукня льняна»» (the page's removeLabel + name). */
  removeItemLabel: (removeLabel: string, name: string) =>
    `${removeLabel} «${name}»`,
} as const;

/**
 * The product order (shared/productSort.ts): the same labels in the filter panel of the
 * catalogue and the search and in the search's «Сортування» list. «Спочатку дешевші» is the
 * default.
 */
export const sortTexts = {
  label: "Сортування",
  options: {
    price_asc: "Спочатку дешевші",
    price_desc: "Спочатку дорожчі",
    newest: "Спочатку нові",
  },
  /** The catalogue (/) without a chosen order: a new random order on every page load. */
  none: "Без сортування",
} as const;

/** «Вподобане» (/favorites): likes from the swipe feed and hearts from the catalogue. */
export const favoritesTexts = {
  title: "Вподобане",
  empty: "Тут з'являться товари, які вам сподобались",
  toFeed: "Почати свайпати",
  toCatalog: "До каталогу",
  listLabel: "Вподобані товари",
  /** The round «✕» in the top right corner of each card: removes the product. */
  removeLabel: "Прибрати з вподобаного",
  /** Right of the title; the first press asks, the second (within 4 s) clears the whole list. */
  clearAll: "Очистити все",
  clearAllConfirm: "Точно очистити?",
} as const;

/** «Для тебе»: the tabs of /favorites and the rows of recommendations. */
export const forYouTexts = {
  tabsLabel: "Вподобане і рекомендації",
  favoritesTab: (count: number) => `Обране · ${count}`,
  forYouTab: "Для тебе",
  loading: "Підбираємо речі для тебе…",
  empty: "Лайкни кілька речей у стрічці, і тут з'являться підбірки для тебе",
  toFeed: "До стрічки",
  all: "Усі →",
  allLabel: (title: string) => `Усі речі: ${title}`,
  rowLabel: (title: string) => `Підбірка: ${title}`,
  like: (name: string) => `Сподобалось: «${name}»`,
} as const;

/** «Вподобане» is full (shared/FavoritesLimitDialog, the counter on /favorites). */
export const favoritesLimitTexts = {
  /** Non-breaking spaces in «(25 з 25)»: it never breaks over two lines. */
  title: (limit: number) =>
    `Вподобане заповнене (${limit}\u00A0з\u00A0${limit})`,
  guestText:
    "Щоб зберігати більше товарів, створіть акаунт. Або звільніть місце у вподобаному.",
  accountText: "Видаліть кілька товарів, щоб додати нові.",
  register: "Зареєструватися",
  toFavorites: "Перейти у вподобане",
  /** The ✕ in the corner (it replaced «Скасувати»). */
  close: "Закрити",
  /** Next to the «Вподобане» title: «18 з 50». */
  counter: (count: number, limit: number) => `${count} з ${limit}`,
  counterLabel: (count: number, limit: number) =>
    `Збережено ${count} з ${limit} можливих`,
  /** In the dialog and by the counter: a guest gets more with an account (→ /login). */
  guestUpsell: (limit: number) => `Увійди — і зберігай до ${limit} речей`,
  /** A buyer without FULLA+ gets more with it (→ /plus). */
  plusUpsell: (limit: number) => `З FULLA+ — до ${limit} речей`,
} as const;

/** Texts of the buyer header (BuyerHeader.tsx). */
/** The product search (ADR-0025): the box in the header and the page /search. */
export const searchTexts = {
  /** The header's magnifier button. */
  open: "Пошук",
  /** The search field on the black header (features/search/HeaderSearch). */
  fieldLabel: "Пошук",
  fieldPlaceholder: "Пошук одягу чи бренду",
  /** The olive pill at the end of the field. */
  find: "Знайти",
  /** Phone and tablet: closes the full-screen suggestions. */
  back: "Назад",
  /** The completions of the typed text (GET /api/search/suggest `queries`). */
  queries: "Варіанти запиту",
  /** The chips: a category → /search with it, a brand → its page. */
  chips: "Категорії і бренди",
  allResults: (count: number) =>
    `Усі ${count} ${pluralUk(count, ["результат", "результати", "результатів"])} →`,
  nothingFound: "Нічого не знайдено, спробуй інше слово",
  submit: "Шукати",
  close: "Закрити пошук",
  dialogLabel: "Пошук товарів",
  placeholder: "Пошук: бренд, річ, колір…",
  inputLabel: "Що шукаєте?",
  clear: "Очистити",
  suggestionsLabel: "Підказки пошуку",
  brands: "Бренди",
  categories: "Категорії",
  products: "Товари",
  recent: "Нещодавні запити",
  removeRecent: (query: string) => `Видалити «${query}» з нещодавніх`,
  showAll: "Показати всі результати",
  showAllFor: (query: string) => `Показати всі результати за «${query}»`,
  tooShort: "Введіть щонайменше 2 символи",
  noSuggestions: "Нічого не знайшли — натисніть Enter, щоб шукати всюди",
  loading: "Шукаємо…",
  brandCount: (count: number) => productsCount(count),
  /** The page /search. */
  pageTitle: (query: string) => `«${query}» — пошук FULLA`,
  heading: "Пошук",
  resultsFor: (query: string) => `Результати за запитом «${query}»`,
  found: (count: number) => `Знайдено ${productsCount(count)}`,
  sortLabel: sortTexts.label,
  sorts: sortTexts.options,
  emptyTitle: (query: string) => `Нічого не знайдено за запитом «${query}»`,
  emptyCardTitle: "Їжачок нічого не знайшов",
  emptyCardText: (query: string) => `За запитом «${query}» нічого не знайдено`,
  /** 0 results because of the filters (the query itself finds cards). */
  emptyFilteredText: (query: string) =>
    `За запитом «${query}» з цими фільтрами нічого не знайдено`,
  resetFilters: "Скинути фільтри",
  /** The cherry button of the hedgehog's card: the whole catalogue. */
  allItems: "Дивитися всі речі",
  /** The popular products of the empty search page (popularProducts.ts). */
  youMayLike: "Можливо, тобі сподобається",
  allProducts: "Усі товари →",
  allProductsLabel: "Усі товари каталогу",
  popularBrands: "Популярні бренди",
  allBrands: "Усі бренди →",
  allBrandsLabel: "Усі бренди на головній",
  popularCategories: "Популярні категорії",
  noQuery: "Введіть запит у поле пошуку вгорі",
  error: "Не вдалося виконати пошук. Спробуйте ще раз.",
  retry: "Спробувати ще раз",
} as const;

export const headerTexts = {
  logoLabel: "FULLA — на головну",
  navLabel: "Навігація покупця",
  swipe: "Свайпати",
  favorites: "Вподобане",
  /** Accessible name of an icon with a counter of new items, e.g. «Вподобане: 3 нові товари». */
  withCount: (label: string, count: number) =>
    count === 0 ? label : `${label}: ${newProductsCount(count)}`,
  profile: "Профіль",
  city: "Місто",
  /** The city picker (shared/CityPicker.tsx). */
  cityAll: "Уся Україна",
  cityWholeRegion: (region: string) => `Уся ${region}`,
  citySearch: "Знайти місто",
  /** The chips of the big cities over the list. */
  cityPopular: "Популярні",
  cityRegions: "Області",
  cityEmpty: "Нічого не знайдено",
  cityListLabel: "Міста й області",
  language: "Мова",
  menuOpen: "Відкрити меню",
  menuClose: "Закрити меню",
  menuLabel: "Місто та мова",
  /** The thin bar after scrolling: its arrow opens the full header over the page. */
  compactExpand: "Розгорнути меню",
  compactCollapse: "Згорнути меню",
  /** The round arrow bottom right (shared/ScrollTopButton.tsx). */
  scrollTop: "На початок сторінки",
} as const;

/** «Жіноче» / «Чоловіче»: the sections of the catalogue, the header menu and the feed. */
export const genderTexts = {
  women: "Жіноче",
  men: "Чоловіче",
  all: "Все",
  unisex: "Унісекс",
  /** The tab list's name for screen readers. */
  tabs: "Розділ каталогу",
  /** The catalogue's category pills (and the feed step's). */
  categories: "Категорії розділу",
  /** The cabinet card form. */
  formLabel: "Для кого",
  formHint: "Унісекс бачать і в «Жіночому», і в «Чоловічому»",
  /** The options of «Для кого»: «Жіноче», «Чоловіче», «Унісекс». */
  option: { WOMEN: "Жіноче", MEN: "Чоловіче", UNISEX: "Унісекс" },
  /** The step before swiping (features/feed). */
  stepTitle: "Що показати?",
  stepCategoriesTitle: "Які категорії?",
  stepCategoriesHint: "Можна кілька. Не обрали жодної — покажемо всі",
  stepStart: "Почати свайпати",
  stepBack: "Назад",
  /** The feed's button that opens the step again: «Розділ: Жіноче». */
  feedSection: (label: string) => `Розділ: ${label}`,
  feedSectionAll: "Розділ: Все",
} as const;

/** «Каталог» in the buyer header (shared/CatalogMenu): sections, categories, brands, looks. */
export const catalogMenuTexts = {
  trigger: "Каталог",
  /** The button's name: the word «Каталог» plus what it does. */
  open: "Відкрити каталог",
  close: "Закрити каталог",
  title: "Каталог",
  sectionsLabel: "Розділи каталогу",
  back: "Назад",
  backLabel: "Назад до розділів",
  loading: "Завантажуємо каталог…",
  error: "Не вдалося завантажити каталог",
  empty: "Тут поки немає товарів",
  sections: {
    women: "Жіноче",
    men: "Чоловіче",
    brands: "Бренди",
    looks: "Образи",
    events: "Події",
    new: "Новинки",
    season: (season: string) => `Сезон: ${season}`,
  },
  seasons: {
    WINTER: "зима",
    SPRING: "весна",
    SUMMER: "літо",
    AUTUMN: "осінь",
  },
  /** «Сезон» in the menu: the heading, the four tabs and «зараз зима» under the current one. */
  seasonTitle: "Сезон",
  seasonNames: {
    WINTER: "Зима",
    SPRING: "Весна",
    SUMMER: "Літо",
    AUTUMN: "Осінь",
  },
  seasonNow: (season: string) => `зараз ${season}`,
  seasonLinkLabel: (season: string) => `Свайпати: ${season}`,
  popular: "Популярне",
  categories: "Категорії",
  /** «Верхній одяг · 12»: the group's heading and its number of things. */
  groupCount: (count: number) => `· ${count}`,
  groupCountLabel: (group: string, count: number) =>
    `${group}, ${count} ${pluralUk(count, ["річ", "речі", "речей"])}`,
  /** The gold link at the bottom of a group's card: the whole group. */
  groupAll: "Переглянути все →",
  groupAllLabel: (group: string) => `Переглянути все: ${group}`,
  groups: {
    outer: "Верхній одяг",
    top: "Верх",
    bottom: "Низ",
    dresses: "Сукні й комбінезони",
    suits: "Костюми",
    home: "Для дому",
  },
  items: {
    coats: "Пальта",
    puffers: "Пуховики",
    trenches: "Тренчі",
    blazers: "Жакети",
    tees: "Футболки",
    shirts: "Сорочки та блузи",
    knitwear: "Светри й кардигани",
    jeans: "Джинси",
    trousers: "Штани",
    skirts: "Спідниці",
    shorts: "Шорти",
    dresses: "Сукні",
    jumpsuits: "Комбінезони",
    suits: "Костюми й комплекти",
    home: "Білизна й домашній одяг",
    sweaters: "Светри",
    hoodies: "Худі",
    cardigans: "Кардигани",
    shirtsWord: "Сорочки",
    tShirts: "Футболки",
    midiDresses: "Сукні міді",
  } as Record<string, string>,
  color: "Колір",
  colorLabel: (color: string) => `Колір: ${color}`,
  swipe: {
    women: "Свайпати жіноче",
    men: "Свайпати чоловіче",
    new: "Свайпати новинки",
    season: "Свайпати сезон",
  },
  swipeCount: (count: number) =>
    `${count} ${pluralUk(count, ["річ", "речі", "речей"])}`,
  allBrands: "Усі бренди →",
  allBrandsLabel: "Усі бренди на головній",
  /** A look tile: the theme's title and «Свайпати». */
  lookLabel: (title: string) => `${title}: свайпати образ`,
  /* The minimal menu: the left column, 4 columns, «Образ тижня», the phone's accordion. */
  genderSwitch: "Жіноче чи чоловіче",
  /** The four columns' headings (shown in capitals); «Сукні» also has the suits. */
  columns: {
    outer: "Верхній одяг",
    top: "Верх",
    bottom: "Низ",
    dresses: "Сукні",
  },
  /** A column heading is a link to the whole column. */
  columnAllLabel: (column: string) => `Усе в категорії «${column}»`,
  /** The phone's accordion rows. */
  accordion: {
    outer: "Верхній одяг",
    top: "Верх",
    bottom: "Низ",
    dresses: "Сукні й костюми",
  },
  /** The first link of an open accordion row: «Усе в "Верх" · 12». */
  accordionAll: (column: string, count: number | null) =>
    count === null ? `Усе в «${column}»` : `Усе в «${column}» · ${count}`,
  weekly: "Образ тижня",
  /** «5 речей від 3 брендів». */
  weeklyMeta: (items: number, brands: number) =>
    `${items} ${pluralUk(items, ["річ", "речі", "речей"])} від ${brands} ${brands === 1 ? "бренду" : "брендів"}`,
  weeklyLabel: (title: string) => `Образ тижня: ${title}`,
} as const;

/**
 * The swipe card (shared/ProductCard): feed, «Вподобане», brand preview.
 * The stories call the buttons «Подобається» / «Пропустити» (US-08.1, US-09, US-10);
 * the current design uses «Сподобалось» / «Не сьогодні».
 */
export const productCardTexts = {
  /** The whole card is a button that flips it (a click anywhere but its controls, Enter, Space). */
  flipCardLabel: "Перевернути картку",
  /** The brand name on the card: a link to the brand's site (its home page). */
  brandSiteLabel: (brand: string) =>
    `Відкрити сайт бренду ${brand} у новій вкладці`,
  photoPlaceholder: "Фото недоступне",
  sizes: "Розміри",
  /** «+3» after the sizes that fit in one line: a button that shows the rest. */
  moreSizes: (count: number) => `+${count}`,
  moreSizesLabel: (count: number) =>
    `Показати ще ${count} ${pluralUk(count, ["розмір", "розміри", "розмірів"])}`,
  /** The same button once the rest is shown: «−», folds them back into one line. */
  lessSizes: "−",
  lessSizesLabel: "Згорнути розміри",
  outOfStock: "Немає в наявності",
  /** A sold-out size circle: «M — немає в наявності». */
  soldOutSizeLabel: (label: string) => `${label} — немає в наявності`,
  /**
   * A size with its badge (1–2 items left, shared/sizes.ts lowStockQuantity), for screen
   * readers: «M, залишилось 2 шт.».
   */
  lowStockSizeLabel: (label: string, count: number) =>
    `${label}, залишилось ${count} шт.`,
  /** The hint of such a size on hover and on a tap: «Залишилось 1 шт.». */
  lowStockNote: (count: number) => `Залишилось ${count} шт.`,
  /**
   * The back side, under the sizes: «Залишилось мало: XS, S — по 1 шт.» (several sizes with the
   * same count take «по»), groups joined with «; »: «…; M — 2 шт.».
   */
  lowStockSummary: (
    groups: readonly { count: number; labels: readonly string[] }[],
  ) =>
    `Залишилось мало: ${groups
      .map(
        ({ count, labels }) =>
          `${labels.join(", ")} — ${labels.length > 1 ? "по " : ""}${count} шт.`,
      )
      .join("; ")}`,
  colors: "Колір",
  /** A colour of the model that can't be ordered now (its circle on the open card). */
  colorSoldOut: (label: string) => `${label} — немає в наявності`,
  material: "Матеріал",
  description: "Опис",
  price: "Ціна",
  /** FlipButton on the photo (front): shown in capitals by CSS. */
  flip: "Перевернути",
  flipLabel: "Перевернути картку",
  /** FlipButton on the back, in the same corner. */
  back: "Назад",
  backLabel: "Перевернути картку назад до фото",
  detailsTitle: "Деталі товару",
  noDetails: "Бренд ще не додав деталей до цього товару.",
  /** The small grey text instead of the circles when every size is sold out. */
  stockNone: "Немає в наявності",
  /** The back's heading over the size buttons of «Додати в кошик» (shown in capitals). */
  chooseSize: "Оберіть розмір",
  /** One size left in stock (shared/sizes.ts fewSizesInStock): «Залишився лише розмір M». */
  onlySizeLeft: (label: string) => `Залишився лише розмір ${label}`,
  /** Two sizes left in stock: «Лише 2 розміри в наявності». */
  fewSizesLeft: (count: number) =>
    `Лише ${count} ${pluralUk(count, ["розмір", "розміри", "розмірів"])} в наявності`,
  /** The label of the size circles: «Доступні розміри: S, M.» (the sizes in stock). */
  sizesInStockLabel: (labels: readonly string[]) =>
    `Доступні розміри: ${labels.join(", ")}.`,
} as const;

/** The swipe feed page (/feed). */
export const feedTexts = {
  title: "Стрічка",
  loading: "Завантажуємо речі…",
  retry: "Спробувати ще раз",
  like: "Сподобалось",
  likeLabel: "Сподобалось: зберегти й показати наступну річ",
  skip: "Не сьогодні",
  skipLabel: "Не сьогодні: пропустити й показати наступну річ",
  stampLike: "Подобається",
  stampSkip: "Не сьогодні",
  allViewed: "Ви переглянули всі доступні речі",
  /** /feed?brand=<key> («Свайпати <бренд>» of the hero carousel): the plaque over the card. */
  brandOnly: (brand: string) => `Бренд: ${brand}`,
  brandOnlyRemove: (brand: string) =>
    `Прибрати фільтр «${brand}» і свайпати все`,
  /** /feed?brand=<key>: the brand's cards are all viewed. */
  brandViewed: (brand: string) => `Ви переглянули всі товари ${brand}`,
  swipeAll: "Свайпати все",
  toHome: "На головну",
  /** Filters on /feed (the same as in the catalogue, shared through the URL). */
  filtersEmpty: "За цими фільтрами нових карток немає",
  resetFilters: "Скинути фільтри",
  toCatalog: "Дивитися каталог",
  /** Announced (aria-live) after the filters change: unviewed cards that pass them. */
  cardsLeft: (count: number) =>
    pluralUk(count, [
      `Залишилась ${count} картка`,
      `Залишилось ${count} картки`,
      `Залишилось ${count} карток`,
    ]),
  toFavorites: "Переглянути Вподобане",
  hintOpen: "Як користуватись свайпанням",
  hintTitle: "Як це працює",
  hintClose: "Закрити підказку",
  /** «Зрозуміло» at the bottom of the hint: closes it like the cross. */
  hintGotIt: "Зрозуміло",
  /** The rows of the hint: a bold action + a short explanation (icons in HintDialog). */
  hintLines: [
    { action: "Вправо", text: "подобається" },
    { action: "Вліво", text: "не сьогодні" },
    { action: "Натисніть на картку", text: "подробиці" },
    { action: "Двічі натисніть на картку", text: "одразу в кошик" },
    { action: "Стрілка назад", text: "повернути попередню" },
  ],
  /** Shown only with a mouse/trackpad: (hover: hover) and (pointer: fine). */
  hintKeyboardTitle: "Клавіатура",
  /**
   * Each key: what is printed on the <kbd> and how a screen reader says it, then the action.
   * A key with several variants («⌫ або Ctrl/Cmd+Z») lists them all.
   */
  hintKeys: [
    { keys: [{ shown: "←", spoken: "стрілка вліво" }], text: "не сьогодні" },
    { keys: [{ shown: "→", spoken: "стрілка вправо" }], text: "подобається" },
    { keys: [{ shown: "Пробіл", spoken: "пробіл" }], text: "подробиці" },
    { keys: [{ shown: "O", spoken: "літера O" }], text: "сайт бренду" },
    {
      keys: [
        { shown: "⌫", spoken: "Backspace" },
        { shown: "Ctrl/Cmd+Z", spoken: "Ctrl або Cmd плюс Z" },
      ],
      text: "назад",
    },
  ],
  /** Between two keys of one action: «⌫ або Ctrl/Cmd+Z». */
  hintKeysOr: "або",
  /** «Повернути попередню» (ADR-0021): the round button between the two big ones; its label. */
  undo: "Повернути попередню",
  /** The caption under it. */
  undoShort: "Повернути",
  /** Its title while there is something to return: with the keys of keyboard.ts. */
  undoTitle: "Повернути попередню (⌫ або Ctrl/Cmd+Z)",
  /** Its title while nothing has been decided yet (or everything is back). */
  undoNothing: "Ще немає що повертати",
  /** Announced (aria-live) after an undo. */
  undone: "Картку повернуто",
  cardRegion: "Картка товару",
  demoPicture: (n: number) => `Картинка ${n}`,
} as const;

/** Catalogue home page (/): banner, filters placeholder and the grid of all products. */
/** The numbered pages under every product grid (shared/Pagination). */
export const paginationTexts = {
  label: "Сторінки",
  next: "Наступна сторінка",
  previousLabel: "Попередня сторінка",
  nextLabel: "Наступна сторінка",
  pageLabel: (page: number) => `Сторінка ${page}`,
  /** The phone's «2 / 40». */
  compactLabel: (page: number, total: number) => `Сторінка ${page} з ${total}`,
  /** «Показано 37–72 з 1489 товарів» («з 1 товару», «з 21 товару»). */
  shown: (from: number, to: number, total: number) =>
    `Показано ${from}–${to} з ${total} ${total % 10 === 1 && total % 100 !== 11 ? "товару" : "товарів"}`,
} as const;

export const catalogTexts = {
  /** h1 over the hero photo, one entry per line. */
  bannerTitleLines: ["Свайпай і", "знаходь своє"],
  /** The button-styled text at the bottom of the banner link. */
  bannerCta: "Почати свайпати",
  /** Hero carousel (HeroCarousel.tsx): slides 2–7 advertise a brand. */
  heroCarouselLabel: "Головні пропозиції",
  heroSlideLabel: (index: number, count: number) => `Слайд ${index} з ${count}`,
  heroPrevious: "Попередній слайд",
  heroNext: "Наступний слайд",
  heroDot: (index: number) => `Показати слайд ${index}`,
  title: "Усі товари",
  count: (count: number) => productsCount(count),
  /** While the rest of the catalogue arrives page by page (shared/feedQuery.ts). */
  loadingMore: (loaded: number, total: number) =>
    `Завантажуємо каталог: ${loaded} з ${total}…`,
  filters: "Фільтри",
  filtersClose: "Закрити фільтри",
  /** Panel order of the filter groups. */
  /** The categories are in the header («Каталог», shared/CatalogMenu), not in the panel. */
  filterGroups: ["Розмір", "Ціна", "Бренд", "Колір", "Сезон"],
  /** The top block of the filter panel on /feed (features/catalog/AppliedFilters). */
  appliedFilters: "Застосовані фільтри",
  /** «×» next to the chosen category's name over the grid. */
  categoryReset: (label: string) => `Скинути категорію: ${label}`,
  categoryGroup: "Категорія одягу",
  /** A category pill's accessible name: «Сукні, 5 товарів». */
  categoryLabel: (label: string, count: number) =>
    `${label}, ${productsCount(count)}`,
  categoryCount: (count: number) => `(${count})`,
  categoryListLabel: "Категорії одягу",
  categoryEmpty: "Категорій поки немає",
  categoryChipLabel: (label: string) => `Скинути фільтр: ${label}`,
  /** The buyer's place (shared/cities.ts): badge, chip and the switch in the filter panel. */
  storeIn: (place: string) => `Магазин ${place}`,
  nearbyChipLabel: (label: string) => `Скинути фільтр: ${label}`,
  nearbySwitch: "Лише бренди з магазином у моєму місті",
  /** The «Магазин у Києві» card of the filter panel. */
  nearbySwitchPlace: (place: string) => `Магазин ${place}`,
  priceGroup: "Ціна",
  brandGroup: "Бренд",
  sizeGroup: "Розмір",
  colorGroup: "Колір",
  /** A colour: «Синій, 5 товарів». */
  colorLabel: (label: string, count: number) =>
    `${label}, ${productsCount(count)}`,
  colorCount: (count: number) => `(${count})`,
  colorChipLabel: (label: string) => `Скинути фільтр: колір ${label}`,
  /** «Сезон»: four checkboxes with their counts; «· зараз» after the current season. */
  seasonGroup: "Сезон",
  seasonNowMark: "· зараз",
  seasonCount: (count: number) => `${count}`,
  seasonOptionLabel: (season: string, count: number) =>
    `${season}, ${count} ${pluralUk(count, ["річ", "речі", "речей"])}`,
  seasonChip: (label: string) => `Сезон: ${label}`,
  seasonChipLabel: (label: string) => `Скинути фільтр: сезон ${label}`,
  colorListLabel: "Кольори",
  colorEmpty: "Кольорів поки немає",
  /** Under the base colours: «Більше кольорів +» / «Згорнути −». */
  colorShowMore: "Більше кольорів",
  colorCollapse: "Згорнути",
  colorMoreListLabel: "Більше кольорів",
  /** A size button: «Розмір M, 5 товарів». */
  sizeLabel: (size: string, count: number) =>
    `Розмір ${size}, ${productsCount(count)}`,
  sizeChip: (size: string) => `Розмір ${size}`,
  sizeChipLabel: (size: string) => `Скинути фільтр: розмір ${size}`,
  sizeListLabel: "Розміри в наявності",
  sizeEmpty: "Розмірів у наявності поки немає",
  /** Under XS…XXL: the button that shows the other sizes, «Інші розміри (14)». */
  sizeShowMore: (count: number) => `Інші розміри (${count})`,
  sizeCollapse: "Згорнути",
  sizeMoreListLabel: "Інші розміри в наявності",
  /** The small titles of the groups of «Інші розміри» (shared/sizes.ts groupExtraSizes). */
  sizeGroups: {
    extended: "Розширені",
    intermediate: "Проміжні",
    eu: "Європейські (EU)",
    jeans: "Джинси (талія, W)",
    kids: "Дитячі (зріст, см)",
    universal: "Універсальні",
    other: "Інше",
  },
  /** Next to «Бренд» in the panel: «Бренд · 2». */
  brandSelected: (count: number) => `· ${count}`,
  brandLoading: "Завантаження…",
  brandCount: (count: number) => `(${count})`,
  brandShowAll: (count: number) => `Показати всі (${count})`,
  brandCollapse: "Згорнути",
  brandSearchLabel: "Знайти бренд",
  brandSearchEmpty: "Нічого не знайдено",
  /** Announced (aria-live) while searching brands. */
  brandsFound: (count: number) => `Знайдено брендів: ${count}`,
  brandChipLabel: (name: string) => `Скинути фільтр: бренд ${name}`,
  /** «Бренди» block between the banner and «Усі товари» (catalog/BrandTiles). */
  brandsTitle: "Бренди",
  brandsCount: (count: number) => brandsCount(count),
  brandsAll: (count: number) => `Усі бренди (${count})`,
  brandsCollapse: "Згорнути",
  brandsLoading: "Завантажуємо бренди…",
  brandTileCount: (count: number) => productsCount(count),
  brandLogoAlt: (name: string) => `Логотип ${name}`,
  brandTileLabel: (name: string, count: number) =>
    `Бренд ${name}, ${productsCount(count)}`,
  /** A brand's slide of the hero carousel (catalog/BrandBannerSlide). */
  brandBannerSwipe: "Свайпати",
  brandBannerSwipeLabel: (name: string) => `Свайпати речі бренду ${name}`,
  brandBannerAll: "Усі речі бренду",
  brandBannerAllLabel: (name: string, count: number) =>
    `Усі речі бренду ${name}, ${productsCount(count)}`,
  brandBannerPhotoAlt: (name: string) => `${name} — фото колекції`,
  /** ADR-0037: the ribbon of the «Бренд тижня» slide, the hero carousel's first. */
  brandOfWeek: "Бренд тижня",
  backToAll: "Увесь каталог",
  brandPageEmpty: "Товарів цього бренду поки немає",
  brandPageTitle: (name: string) => `${name} — FULLA`,
  /** ADR-0020: «Колекції» of a marketplace brand under its header («Усі · 12», «SIL' · 4»). */
  collectionsLabel: "Колекції",
  collectionAll: "Усі",
  collectionPill: (name: string, count: number) => `${name} · ${count}`,
  /** The collapsed toggle of a brand page's collections: their number, without «Усі». */
  collectionsShow: (count: number) => `Колекції (${count})`,
  collectionsHide: "Сховати колекції",
  collectionChip: (name: string) => `Колекція: ${name}`,
  collectionChipLabel: (name: string) => `Скинути фільтр: колекція ${name}`,
  resetAll: "Скинути все",
  /** Sticky button at the bottom of the drawer; closes it. */
  showResults: (count: number) => `Показати ${productsCount(count)}`,
  /** «Показати…» while the count is still being worked out (a spinner next to it). */
  showResultsPending: "Показати…",
  /** «Скинути» at the bottom of the panel: every filter off, the panel stays open. */
  resetFilters: "Скинути",
  /** The summary on a card's heading row with nothing chosen: «Будь-який» розмір / колір. */
  summaryAnyMasculine: "Будь-який",
  /** … «Будь-яка» ціна. */
  summaryAnyFeminine: "Будь-яка",
  /** … «Усі» бренди. */
  summaryAll: "Усі",
  /** More chosen than shown: «M, L +2». */
  summaryMore: (count: number) => `+${count}`,
  /** The price on its card's heading row: «800–3 500 грн», «від 800 грн», «до 3 500 грн». */
  priceSummaryBetween: (min: string, max: string) => `${min}–${max} грн`,
  priceSummaryFrom: (min: string) => `від ${min} грн`,
  priceSummaryTo: (max: string) => `до ${max} грн`,
  /** Announced (aria-live) after a filter changes. */
  found: (count: number) => `Знайдено ${productsCount(count)}`,
  soon: "Скоро",
  activeFilters: (count: number) => `активних фільтрів: ${count}`,
  /** Visible labels over the two fields of the «Ціна» group. */
  priceFromLabel: "Від",
  priceToLabel: "До",
  currency: "грн",
  /** The apply button under the slider; the prices come formatted («2 500»). */
  priceShowBetween: (min: string, max: string) =>
    `Показати від ${min} до ${max} грн`,
  priceShowFrom: (min: string) => `Показати від ${min} грн`,
  priceShowTo: (max: string) => `Показати до ${max} грн`,
  priceShowAll: "Показати всі ціни",
  priceMinThumb: "Мінімальна ціна",
  priceMaxThumb: "Максимальна ціна",
  /** The rightmost value: no upper limit. */
  priceOrMore: (amount: number) => `${amount}+ грн`,
  priceFrom: (price: string) => `від ${price}`,
  priceTo: (price: string) => `до ${price}`,
  /** «500 – 2500 грн»: the currency once, after the upper price. */
  priceBetween: (min: string, max: string) => `${min} – ${max}`,
  priceReset: "Скинути",
  priceResetLabel: "Скинути фільтр за ціною",
  priceChip: (range: string) => `Ціна: ${range}`,
  priceChipLabel: (range: string) => `Скинути фільтр: ціна ${range}`,
  emptyFiltered: "Немає одягу за цими фільтрами",
  /** Offered on / and /feed opened without filters while some are remembered. */
  restoreFilters: (labels: string) => `Повернути фільтри: ${labels}`,
  /** The toast with «Повернути фільтри: …»: its gold button and its ✕. */
  restoreFiltersAction: "Повернути",
  restoreFiltersClose: "Закрити підказку",
  loading: "Завантажуємо товари…",
  empty: "Товарів поки немає",
  error: "Не вдалося завантажити товари",
  retry: "Спробувати ще раз",
  listLabel: "Усі товари",
  favoriteLabel: (name: string) => `Додати у Вподобане: ${name}`,
  photoPlaceholder: "Фото недоступне",
} as const;

/** True for a code of the dictionary; the server or a library may send anything. */
export function isErrorCode(code: unknown): code is ErrorCode {
  return typeof code === "string" && Object.hasOwn(messages, code);
}

/** Text for a code that arrives as a plain string (form libraries, unknown codes). */
export function errorText(code: string): string {
  return messages[isErrorCode(code) ? code : "SERVICE_UNAVAILABLE"];
}

/** Single login page /login with the «Вхід» / «Вхід для бренду» tabs. */
export const loginTexts = {
  title: "Вхід до FULLA",
  /** Under the password on both tabs; leads to /forgot-password (a stub for now). */
  forgotPassword: "Забули пароль?",
  /** The first field of each tab (2026-12-02): «Вхід» asks the name, «Вхід для бренду» the brand. */
  buyerName: "Ваше імʼя",
  brandName: "Назва бренду",
  brandNameRequired: "Введіть назву бренду",
  brandNameTooLong: "Назва бренду — до 50 символів",
  /** Before sending (ADR-0018): each under its own field. */
  emailRequired: "Введіть email",
  emailFormat: "Перевірте формат email",
  passwordRequired: "Введіть пароль",
  /** 429 on /login: once for the form. */
  tooManyAttempts: "Забагато спроб. Спробуйте за кілька хвилин",
  /** Next to EMAIL_NOT_FOUND under «Email». */
  registerLink: "Зареєструватися",
  tabsLabel: "Тип входу",
  buyerTab: "Вхід",
  brandTab: "Вхід для бренду",
  noAccount: "Немає акаунту?",
  registerBuyer: "Зареєструватися",
  registerBrand: "Зареєструвати бренд",
  /** /login?reset=done: after a password reset by code (/forgot-password). */
  passwordChanged: "Пароль змінено. Увійдіть з новим паролем",
} as const;

/** Brand registration (/brand/register, US-21). */
export const brandRegisterTexts = {
  title: "Реєстрація бренду",
  /** The brand's contact person, the first field of the form. */
  contactName: "Ваше імʼя",
  name: "Назва бренду",
  website: "Сайт бренду",
  websitePlaceholder: "https://brand.com.ua",
  email: "Email",
  password: "Пароль",
  submit: "Зареєструвати бренд",
  submitting: "Реєструємо…",
  haveCabinet: "Вже маєте кабінет?",
  login: "Увійти",
} as const;

/** «Міста, де є ваші магазини або шоуруми» in the brand profile (data-model.md §2.7). */
/**
 * «Банер на головній» of the brand profile (cabinet-profile/HeroBannerField.tsx, ADR-0032): how
 * the brand's slide of the home page's hero carousel looks. PROVISIONAL: no story gives these texts.
 */
export const heroBannerTexts = {
  title: "Банер на головній",
  subtitle:
    "Як ваш бренд виглядатиме у великій каруселі на головній сторінці FULLA",
  modesLabel: "Вигляд слайда",
  modes: {
    AUTO: {
      name: "FULLA обере сама",
      caption: "Два фото з ваших товарів у спокійних кольорах",
    },
    WIDE: {
      name: "Одне горизонтальне",
      caption: "Ваш кадр на всю праву частину, від 1800×1200 px",
    },
    PAIR: {
      name: "Два вертикальні",
      caption: "Завантажте 2 фото або оберіть з ваших товарів, від 900×1200 px",
    },
  },
  autoHint:
    "FULLA сама підбере два фото з ваших опублікованих товарів у кольорах, що пасують до банера. Ваші власні фото збережуться, до них можна повернутися будь-коли.",
  slotWide: "Горизонтальне фото",
  slotPair: (n: number) => `Фото ${n}`,
  slotEmpty: "Фото ще не вибрано",
  upload: "Завантажити фото",
  uploadShort: "Завантажити",
  pickFromProducts: "Обрати з моїх товарів",
  replace: "Замінити",
  remove: "Прибрати",
  removeLabel: (slot: string) => `Прибрати: ${slot}`,
  photoAlt: (slot: string) => `Прев'ю: ${slot}`,
  pickerTitle: "Оберіть фото з ваших товарів",
  pickerEmpty: "Поки немає опублікованих товарів з фото",
  pickerClose: "Закрити",
  pickerPhotoLabel: (name: string) => `Обрати фото товару «${name}»`,
  previewTitle: "Попередній перегляд",
  previewHint: "Так слайд виглядатиме на головній сторінці",
  save: "Зберегти",
  saving: "Зберігаємо…",
  saved: "Банер збережено. Зміни вже на головній",
  needPhoto: "Додайте фото для цього режиму",
  wideTooSmall: (width: number, height: number) =>
    `Фото замале: ${width}×${height} px. Потрібно щонайменше 1800×1200 px`,
  wideNotLandscape:
    "Потрібне горизонтальне фото: ширина має бути більшою за висоту",
  pairTooSmall: (width: number, height: number) =>
    `Фото замале: ${width}×${height} px. Потрібно щонайменше 900×1200 px`,
  pairNotPortrait:
    "Потрібне вертикальне фото: висота має бути більшою за ширину",
  loadFailed: "Не вдалося відкрити це фото. Спробуйте інше",
  samePhoto: "Оберіть два різні фото",
  invalid:
    "Це фото не можна використати. Завантажте інше або оберіть з ваших товарів",
};

export const storeCitiesTexts = {
  label: "Міста, де є ваші магазини або шоуруми",
  placeholder: "Почніть вводити місто, наприклад «Львів»",
  chosen: "Вибрані міста",
  remove: (city: string) => `Прибрати ${city}`,
  onlineOnly: "Лише онлайн",
  hint: "Можна не вибирати жодного, якщо ви продаєте лише онлайн",
  full: (max: number) => `Вибрано максимум — ${max} міст`,
  invalid: "Перевірте міста: можна вибрати до 30 зі списку",
  /** The cabinet home's profile header: «Магазини: Київ, Львів» / «Лише онлайн». */
  stores: (names: string) => `Магазини: ${names}`,
} as const;

/** The buyer's avatar and the profile page /account (US-03). */
export const buyerProfileTexts = {
  avatarAlt: "Аватар: їжачок",
  /** The header avatar (tooltip and aria-label) when logged in; «Увійти» otherwise. */
  myAccount: "Мій кабінет",
  signIn: "Увійти",
  pageTitle: "Мій кабінет — FULLA",
  hello: (name: string) => `Привіт, ${name}!`,
  /** The h1 of /account: «Привіт, Софіє». */
  greeting: (name: string) => `Привіт, ${name}`,
  /** The three numbers of the cabinet's header: the number is bold, then the word. */
  statFavorites: (count: number) =>
    pluralUk(count, ["вподобання", "вподобання", "вподобань"]),
  statOrders: (count: number) =>
    pluralUk(count, ["замовлення", "замовлення", "замовлень"]),
  statBonuses: "бонусів",
  bonusesValue: (uah: number) => `${uah} ₴`,
  /** FULLA's bonuses are switched off (ADR-0033): «скоро» instead of the sum. */
  bonusesSoon: "скоро",
  statsLabel: "Коротко про кабінет",
  tabsLabel: "Розділи кабінету",
  tabs: {
    overview: "Огляд",
    orders: "Замовлення",
    returns: "Повернення",
    questions: "Питання",
    details: "Дані",
  },
  /** «Огляд». */
  lastOrderTitle: "Останнє замовлення",
  orderNumber: (number: string) => `№ ${number}`,
  orderStepsLabel: "Етапи замовлення",
  orderSteps: ["Оформлено", "Відправлено", "Отримано"],
  trackOrder: "Відстежити",
  noOrders: "Ще жодного замовлення",
  ordersFailed: "Не вдалося завантажити замовлення. Онови сторінку",
  toFeed: "До стрічки",
  favoritesTitle: "Вподобане",
  favoritesCount: (count: number, limit: number) =>
    `Вподобане · ${count} з ${limit}`,
  favoritesEmpty: "Тут зʼявляться речі, які тобі сподобались",
  allFavorites: "Усі вподобані",
  myDataTitle: "Мої дані",
  deliveryLabel: "Доставка",
  /** An empty field: opens the editing. */
  add: "+ Додати",
  addLabel: (field: string) => `Додати: ${field}`,
  phoneBanner: "Додай телефон — щоб курʼєр міг звʼязатися з тобою",
  phoneBannerAdd: "Додати",
  plusBadge: "FULLA+",
  plusActiveTitle: "FULLA+ · активна",
  plusText: "Приміряй речі на собі перед покупкою",
  plusTryOn: "Приміряти зараз",
  plusTry: "Спробувати FULLA+",
  logout: "Вийти",
  loggingOut: "Виходимо…",
  logoutConfirmTitle: "Ви точно хочете вийти з профілю?",
  logoutConfirm: "Вийти",
  logoutCancel: "Залишитися",
  loading: "Завантаження…",
  /** «Особисті дані» on /account and the page /account/profile (PATCH /api/me/profile). */
  personalTitle: "Особисті дані",
  nameLabel: "Імʼя",
  emailLabel: "Email",
  phoneLabel: "Номер телефону",
  /** The short labels of the rows. */
  phoneShortLabel: "Телефон",
  ageLabel: "Вік",
  /** «24 роки» (ADR-0024: the age from the birth year). */
  age: (years: number) =>
    `${years} ${pluralUk(years, ["рік", "роки", "років"])}`,
  /** /account/profile: the optional date of birth (ADR-0027). */
  birthDateLabel: "Дата народження",
  birthDateHint: "Необовʼязково",
  birthDateInvalid: "Вкажіть дату від 01.01.1900 до сьогодні",
  edit: "Редагувати",
  /** The collapsed block of /account/profile (POST /api/me/password). */
  passwordTitle: "Змінити пароль",
  currentPassword: "Поточний пароль",
  /** Under «Поточний пароль»: to /forgot-password with the buyer's email (ADR-0026). */
  forgotCurrentPassword: "Забули поточний пароль?",
  currentPasswordHint: "Потрібен, якщо змінюєте email або номер телефону",
  newPassword: "Новий пароль",
  confirmNewPassword: "Повторіть новий пароль",
  save: "Зберегти",
  saving: "Зберігаємо…",
  cancel: "Скасувати",
  saved: "Збережено",
  /** No answer within 15 s (PROFILE_SAVE_TIMEOUT_MS), or no connection. */
  saveFailed: "Не вдалося зберегти. Спробуйте ще раз",
  contactRequired: "Вкажіть email або номер телефону",
  emailInvalid: "Введіть email у форматі name@mail.com",
  phoneInvalid: "Введіть номер телефону у форматі +380…",
  /** 409 on /account/profile: here it may say which one is taken (the buyer is logged in). */
  emailTaken: "Цей email уже використовує інший акаунт",
  phoneTaken: "Цей номер телефону вже використовує інший акаунт",
  currentPasswordRequired: "Введіть поточний пароль",
  wrongCurrentPassword: "Неправильний поточний пароль",
  /** The aria-label of the avatar on /account: a click anywhere on it opens the wardrobe. */
  openWardrobe: "Відкрити гардероб їжачка",
  /** /account/hedgehog (ADR-0023); the rest of its texts are in wardrobeTexts. */
  wardrobePageTitle: "Гардероб їжачка — FULLA",
  backToAccount: "Назад до кабінету",
  /** After the merge of the guest «Вподобане» (POST /api/me/favorites) some did not fit. */
  favoritesSkipped: (count: number, limit: number) =>
    `${count} ${count === 1 ? "товар не вмістився" : count < 5 ? "товари не вмістилися" : "товарів не вмістилися"} у Вподобане: можна зберегти до ${limit}`,
} as const;

/** «Гардероб їжачка» (/account/hedgehog, ADR-0023): items, their states and messages. */
export const wardrobeTexts = {
  avatarAlt: "Аватар: їжачок",
  /** «Аватар: їжачок у окулярах та короні». */
  avatarAltWearing: (worn: readonly string[]) =>
    `Аватар: їжачок у ${worn.length > 1 ? `${worn.slice(0, -1).join(", ")} та ${worn[worn.length - 1]}` : (worn[0] ?? "")}`,
  /** The names on the item cards, by item ID (shared/avatar/wardrobe.ts). */
  itemNames: {
    "beanie-hat": "Шапка",
    bow: "Бантик",
    crown: "Корона",
    "mushroom-hat": "Шапка-грибочок",
    "wizard-hat": "Шапка мага",
    headphones: "Навушники",
    cap: "Кепка",
    sunglasses: "Окуляри",
    "fulla-hedgehog-hoodie": "Худі FULLA",
    "heart-glasses": "Окуляри-сердечка",
    scarf: "Шарф",
    coffee: "Кава",
    "magic-wand": "Чарівна паличка",
    "fulla-hedgehog-dino": "Динозаврик",
    "fulla-hedgehog-bear-hoodie": "Худі Ведмедик",
    "fulla-hedgehog-sneakers": "Кросівочки",
  },
  /** «у …» in the avatar's alt, by item ID. */
  itemWornIn: {
    "beanie-hat": "шапці",
    bow: "бантику",
    crown: "короні",
    "mushroom-hat": "шапці-грибочку",
    "wizard-hat": "шапці мага",
    headphones: "навушниках",
    cap: "кепці",
    sunglasses: "окулярах",
    "fulla-hedgehog-hoodie": "худі FULLA",
    "heart-glasses": "окулярах-сердечках",
    scarf: "шарфі",
    "fulla-hedgehog-dino": "костюмі динозаврика",
    "fulla-hedgehog-bear-hoodie": "худі-ведмедику",
    "fulla-hedgehog-sneakers": "кросівочках",
  },
  itemsTitle: "Речі",
  worn: "Вдягнено",
  takeOffAll: "Зняти все",
  /** The hedgehog's name under the big avatar. */
  namePlaceholder: "Придумай ім'я своєму їжачку",
  nameLabel: "Ім'я їжачка",
  nameSave: "Зберегти",
  /** The pencil button next to the name: its aria-label and its tooltip. */
  nameEditLabel: "Змінити ім'я їжачка",
  nameEditHint: "Змінити ім'я",
  /** The small link under the name; it opens the field too. */
  nameEditLink: "Змінити ім'я",
  nameCancel: "Скасувати",
  nameInvalid: "Від 1 до 20 символів: літери, цифри, пробіл, дефіс",
  nameSaveFailed: "Не вдалося зберегти ім'я. Спробуйте ще раз.",
  /** The wardrobe's title; with a name, the name in the genitive goes under it (toGenitiveUk). */
  titleWord: "Гардероб",
  /** Over «Зняти все» (hover, keyboard focus) or under it on a phone, while nothing is worn. */
  takeOffAllNothingWorn: "Їжачок поки без обновок, знімати нічого 🦔",
  allTakenOff: "Усе знято",
  saveFailed: "Не вдалося зберегти вбрання. Спробуйте ще раз.",
} as const;

/** Buyer login (the «Вхід» tab of /login, US-03) and registration (/register, US-02). */
export const buyerAuthTexts = {
  email: "Email",
  password: "Пароль",
  confirmPassword: "Підтвердити пароль",
  /** /register (ADR-0016): the optional name and one field for email or phone. */
  nameLabel: "Імʼя",
  loginLabel: "Email або номер телефону",
  showPassword: "Показати пароль",
  login: "Увійти",
  loggingIn: "Входимо…",
  registerTitle: "Реєстрація",
  /** The US-02 S1 button is «Зареєструватися»; the current design says «Створити акаунт». */
  createAccount: "Створити акаунт",
  creatingAccount: "Створюємо акаунт…",
  accountCreated: "Акаунт створено",
  passwordHint: (min: number) => `Мінімум ${min} символів`,
  /** US-02 CL: the note under the form. */
  privacyNote: "Ми зберігаємо вашу пошту та вподобані товари",
  haveAccount: "Вже є акаунт?",
  toLogin: "Увійти",
  // PROVISIONAL: no story gives these texts (Q-08); written for this form.
  emailRequired: "Введіть email",
  emailInvalid: "Введіть email у форматі name@mail.com",
  passwordRequired: "Введіть пароль",
  confirmRequired: "Підтвердіть пароль",
  loginInvalid: "Введіть email або номер телефону у форматі +380…",
  /** 409 at registration: one neutral text, it never says whether the email or the phone is taken. */
  loginTaken:
    "Цей email або номер телефону вже використовується або має некоректний формат",
  nameRequired: "Введіть імʼя",
  nameInvalid: "Імʼя — до 50 символів",
  loginRequired: "Введіть email або номер телефону",
  /** 401 EMAIL_NOT_FOUND at buyer login: the login may be an email or a phone. */
  loginNotFound: "Акаунт з такою поштою або номером телефону не знайдено",
  passwordsMismatch: "Паролі не збігаються",
  tooManyAttempts: "Забагато спроб, спробуйте пізніше",
  network: "Не вдалося з'єднатися, спробуйте ще раз",
} as const;

/**
 * /forgot-password. A buyer gets a 6-digit code (DEMO: shown on the page); for a brand it is still a stub
 * without a server request (password reset of brands is out of the MVP, CLAUDE.md §1.2).
 * PROVISIONAL texts, agreed in prompts/6.42 and prompts/6.78.
 */
export const forgotPasswordTexts = {
  title: "Відновлення пароля",
  intro: "Введіть пошту, яку ви вказували при реєстрації",
  emailLabel: "Email",
  submit: "Надіслати",
  submitting: "Надсилаємо…",
  /** Brand: the stub. */
  sent: "Скоро тут можна буде отримати лист для відновлення пароля. Поки що зверніться до команди FULLA.",
  /** Buyer: the same answer whether or not the email has an account. */
  buyerSent: "Якщо акаунт з такою поштою існує, код підтвердження вже створено",
  /** Buyer: under the field; a phone-only account has no email for the code. */
  buyerEmailOnly:
    "Код підтвердження створюється для email акаунта. Якщо ви входите лише за номером телефону, зверніться до команди FULLA",
  backToLogin: "Повернутися до входу",
  /** Step 2 (buyer): the code and the new password. */
  demoCode: (code: string) =>
    `DEMO: ваш код — ${code}. Справжній лист поки не надсилається`,
  codeLabel: "Код",
  codeRequired: "Введіть код",
  codeInvalid: "Код складається з 6 цифр",
  newPassword: "Новий пароль",
  confirmNewPassword: "Повторіть пароль",
  confirmSubmit: "Змінити пароль",
  confirmSubmitting: "Змінюємо…",
  requestAgain: "Отримати новий код",
} as const;

/** Brand cabinet home page (/brand) and the «Додати товар» entry it shares with /brand/products. */
export const cabinetHomeTexts = {
  title: "Кабінет бренду",
  /** The profile header at the top of /brand. */
  noName: "Назва не вказана",
  addName: "Додати назву",
  logoAlt: (name: string) => `Логотип ${name}`,
  websiteLabel: (host: string) =>
    `Сайт бренду ${host} (відкриється в новій вкладці)`,
  consentGivenOn: (date: string) => `Згоду надано ${date}`,
  consentMissing: "Згоду не надано",
  /** Notice while there is no consent: publishing is refused (409 CONSENT_REQUIRED). */
  consentNoticeTitle: "Покупці поки не бачать ваших товарів",
  consentNoticeText:
    "Щойно ви підтвердите згоду на показ матеріалів, ви зможете публікувати товари, і вони з'являться в стрічці FULLA.",
  confirmConsent: "Підтвердити згоду",
  /** Notice while there is no name (older accounts). */
  nameNoticeTitle: "Спочатку збережіть назву бренду в профілі",
  nameNoticeText:
    "Без назви не можна створювати товари: покупці бачать її на кожній картці.",
  addProductNeedsName: "Щоб додати товар, спершу збережіть назву бренду",
  emptyProducts:
    "У вас поки немає товарів. Додайте перший — це займе кілька хвилин.",
  addProduct: "Додати товар",
  /** /brand/products: next to «Оновити з сайту». */
  addManually: "Додати вручну",
  fillProfile: "Заповнити профіль бренду",
  editProfile: "Редагувати профіль",
  productsTitle: "Товари",
  total: "Усього",
  published: "Опубліковано",
  drafts: "Чернетки",
  allProducts: "Усі товари",
  loading: "Завантаження…",
  retry: "Спробувати ще раз",
} as const;

/** Publishing a card from the product list /brand/products (US-31, US-22.2). */
export const publishTexts = {
  publish: "Опублікувати у стрічку", // US-31 CL, exact
  // PROVISIONAL: no story gives these texts.
  actions: "Дії",
} as const;

/** The full-screen hedgehog: a long load or an error (shared/HedgehogScreen). */
export const hedgehogScreenTexts = {
  /** The big text while loading, round and round every ~2.5 s. */
  phrases: [
    "Їжачок приміряє ще кілька образів…",
    "Розгладжуємо складочки…",
    "Шукаємо твій розмір серед голочок…",
    "Їжачок біжить на склад, тримайся!",
    "Підбираємо, що пасуватиме саме тобі…",
  ],
  loadingText: "Зачекай секунду, зараз усе буде",
  errorTitle: "Ой, їжачок заплутався в нитках",
  errorText:
    "Щось пішло не так, але він уже розплутує. Спробуй ще раз за мить.",
  offlineTitle: "Їжачок не бачить інтернету",
  offlineText: "Перевір з'єднання — і спробуємо ще раз",
  retry: "Спробувати ще",
} as const;

/** Confirmation dialogs of the brand cabinet (shared/ConfirmDialog). */
export const confirmTexts = {
  cancel: "Скасувати",
  consentQuestion:
    "Після підтвердження згоду не можна буде відкликати самостійно. Підтвердити?",
  consentConfirm: "Підтвердити",
  consentSaving: "Зберігаємо згоду…",
  consentGivenOn: (date: string) => `Згоду надано ${date}`,
  consentNeedsName: "Спочатку збережіть назву бренду, потім надайте згоду",
  logoutQuestion: "Ви точно хочете вийти з профілю?",
  logoutConfirm: "Вийти",
} as const;

/** «Імпорт з сайту» on the cabinet home page (ADR-0017). PROVISIONAL texts. */
export const siteImportTexts = {
  title: "Імпорт з сайту",
  intro:
    "Товари з вашого сайту з'являються як чернетки — ви вирішуєте, що публікувати.",
  addWebsite: "Додайте сайт бренду в профілі",
  loading: "Завантаження…",
  /** Demo mode (profile dev, ADR-0017): no ownership check. A small badge by the title. */
  demoBadge: "Демо",
  demoHint: "Товари імпортуються лише локально і не публікуються для покупців",
  stepVerify: "Крок 1. Підтвердіть, що сайт ваш",
  verifyIntro: (domain: string) =>
    `Оберіть один зі способів для ${domain}, потім натисніть «Перевірити».`,
  methodMeta: "Мета-тег на головній сторінці",
  methodMetaHint:
    "Додайте цей рядок у <head> головної сторінки сайту (у Shopify — Theme → Edit code → theme.liquid, у Horoshop і Prom — поле для коду в налаштуваннях сайту).",
  copy: "Скопіювати мета-тег",
  copied: "Скопійовано",
  copyFailed: "Не вдалося скопіювати — виділіть рядок і скопіюйте вручну",
  methodFile: "Файл fulla-verification.txt",
  methodFileHint: (domain: string) =>
    `Завантажте файл і розмістіть його так, щоб він відкривався за адресою https://${domain}/fulla-verification.txt.`,
  downloadFile: "Завантажити файл fulla-verification.txt",
  methodEmail: "Автоматично через пошту",
  methodEmailHint: (domain: string) =>
    `Якщо ви увійшли з адреси на домені ${domain} (наприклад info@${domain}), нічого додавати не треба — просто натисніть «Перевірити». Gmail, ukr.net, i.ua та інші публічні пошти не підходять.`,
  verify: "Перевірити",
  verifying: "Перевіряємо сайт…",
  verifiedOn: (domain: string, date: string) =>
    `Сайт ${domain} підтверджено ${date}`,
  importFrom: (domain: string) => `Імпортувати товари з ${domain}`,
  importStarting: "Запускаємо імпорт…",
  running:
    "Імпорт триває: читаємо товари з вашого сайту. Сторінкою можна користуватися далі.",
  hidden: (count: number) =>
    `Знято з публікації ${count} (розпродано або зникли з сайту)`,
  /** The honest report (ADR-0017, 2026-12-02): how much of the feed (or the site) is in FULLA. */
  /** The listing the last import read (ImportStatus.method). */
  format: {
    FEED: "Формат: Google Merchant / Facebook (XML)",
    YML: "Формат: YML (Rozetka/Prom)",
    SHOPIFY: "Формат: Shopify-каталог",
    SITEMAP: "Формат: сторінки сайту",
  },
  /** The three numbers of the last import: the listing's total, in FULLA, the rest. */
  statFound: "Знайдено",
  statImported: "Імпортовано",
  statSkipped: "Пропущено",
  /** «+3 нові чернетки, 5 оновлено»; only the parts that are > 0. */
  changes: (created: number, updated: number) =>
    [
      created > 0
        ? `+${created} ${pluralUk(created, ["нова чернетка", "нові чернетки", "нових чернеток"])}`
        : null,
      updated > 0 ? `${updated} оновлено` : null,
    ]
      .filter((part) => part !== null)
      .join(", "),
  skippedTitle: (count: number) =>
    `Чому ${productsCount(count)} не імпортовано?`,
  skippedReasons: {
    notClothing: (n: number) => `не одяг (сумки, взуття, прикраси…) — ${n}`,
    soldOut: (n: number) => `нові товари, яких немає в наявності — ${n}`,
    notUah: (n: number) => `ціна не в гривнях — ${n}`,
    noPhoto: (n: number) => `без фото за посиланням https:// — ${n}`,
    other: (n: number) => `інше (немає назви, ціни чи посилання) — ${n}`,
  },
  failed: "Імпорт не вдався",
  viewDrafts: "Переглянути чернетки",
  /** The tooltip of the «i» by «Оновлено …». */
  autoRefreshLabel: "Як оновлюються товари",
  autoRefresh:
    "Ціни, розміри й наявність оновлюються автоматично. Нові товари з'являються як чернетки, а товари, яких більше немає на сайті, знімаються з публікації.",
  /** «Оновити з сайту зараз» (/brand/products and /brand): the same import, same rate limit. */
  syncNow: "Оновити з сайту",
  syncing: "Оновлюємо…",
  /** /brand/products, a website that is not verified yet (outside demo mode). */
  verifyFirst: "Підтвердіть, що сайт ваш, на головній кабінету",
  syncedAt: (when: string) => `Оновлено: ${when}`,
  /** The meta line of the import card: «Оновлено сьогодні о 13:16». */
  updatedAt: (when: string) => `Оновлено ${when}`,
  neverSynced: "Ще не оновлювалося з сайту",
  syncFailed: "Останнє оновлення не вдалося",
  today: (time: string) => `сьогодні о ${time}`,
  yesterday: (time: string) => `вчора о ${time}`,
  onDate: (date: string, time: string) => `${date} о ${time}`,
  /** Only in the title of the disabled button while the 10-minute limit lasts. */
  syncAgainAt: (time: string) => `Оновити знову можна о ${time}`,
  feedLabel: "Посилання на товарний фід (необов'язково)",
  feedSettings: "Налаштування фіду",
  feedHint: "Посилання має бути на домені вашого сайту",
  /** A verified site (ADR-0017, addendum 2026-12-02 (4)): a feed may be on another host. */
  feedHintVerified:
    "Посилання на домені вашого сайту або експорт платформи, наприклад Prom",
  /** Why a feed on another domain is not accepted yet (no verified site). */
  feedForeignLocked:
    "Посилання з іншого домену (наприклад, експорт Prom) можна додати після підтвердження, що сайт ваш",
  feedInvalidHttps: "Вкажіть посилання, що починається з https://",
  /** 304 Not Modified (ADR-0017, addendum (4)): nothing was read or re-imported. */
  feedUnchanged: (when: string) => `Фід не змінювався з ${when}`,
  feedWhere: "Де взяти посилання на фід?",
  feedSources: [
    "Horoshop — Маркетинг → Експорт",
    "Prom — Налаштування → Експорт товарів",
    "KeyCRM та інші CRM — експорт для Rozetka/Prom (YML)",
    "Shopify — нічого не потрібно, каталог знайдемо самі",
  ],
  feedFormats:
    "Підтримувані формати: Google Merchant / Facebook (XML), YML (Rozetka/Prom), Shopify-каталог.",
  feedInvalid: (domain: string) =>
    `Вкажіть посилання https:// на домені ${domain}`,
  saveFeed: "Зберегти",
  savingFeed: "Зберігаємо…",
  feedSaved: "Посилання на фід збережено",
} as const;

/** The brand cabinet's bar (shared/Layout.tsx). */
export const cabinetHeaderTexts = {
  logoLabel: "FULLA — кабінет бренду",
  nav: "Кабінет бренду",
  home: "Головна",
  profile: "Профіль",
  products: "Товари",
  logout: "Вийти",
} as const;

/** The brand's product list (/brand/products) and the card editor (ADR-0017 additions). */
export const brandProductsTexts = {
  title: "Товари бренду",
  /** document.title of /brand/products. */
  documentTitle: "Товари бренду — FULLA",
  documentTitleOf: (brand: string) => `Товари ${brand} — FULLA`,
  /** Left of the publish buttons: «47 товарів». */
  count: (count: number) =>
    `${count} ${pluralUk(count, ["товар", "товари", "товарів"])}`,
  empty: "У вас поки немає товарів",
  statusDraft: "Чернетка",
  statusPublished: "Опубліковано",
  statusNotOnSite: "Немає на сайті",
  /** A CSV card (ADR-0017 addendum (3)) that the last uploaded file did not list. */
  statusNotInFile: "Немає у файлі",
  /** Next to the disabled publish button and selection circle of a «Немає на сайті» card. */
  notOnSiteHint: "Цього товару більше немає на сайті бренду",
  notInFileHint:
    "Цього товару немає в останньому завантаженому файлі. Додайте його у файл, щоб опублікувати знову",
  removeFromList: "Прибрати зі списку",
  removeFromListOf: (name: string) => `Прибрати «${name}» зі списку`,
  removing: "Прибираємо…",
  /** «Опублікувати вибрані» with «Немає на сайті» cards among them. */
  skippedNotOnSite: (count: number) =>
    `${count} ${pluralUk(count, ["товар", "товари", "товарів"])} пропущено: ${pluralUk(count, ["його", "їх", "їх"])} немає на сайті`,
  selectAll: "Вибрати всі товари на сторінці",
  select: (name: string) => `Вибрати «${name}»`,
  publishSelected: (count: number) => `Опублікувати вибрані (${count})`,
  publishAll: (count: number) => `Опублікувати всі чернетки (${count})`,
  /** The question before «Опублікувати всі чернетки» (2026-12-02). */
  publishAllQuestion: (count: number) =>
    `Опублікувати всі чернетки (${count})? Покупці одразу побачать їх у стрічці й каталозі.`,
  publishAllConfirm: "Опублікувати",
  /** Published → Draft (US-31 CL), one card or the selected ones; both ask first. */
  unpublish: "Зняти з публікації",
  unpublishSelected: (count: number) => `Зняти вибрані з публікації (${count})`,
  unpublishing: "Знімаємо…",
  unpublishQuestion:
    "Зняти товар з публікації? Покупці більше не побачать його в стрічці й каталозі.",
  unpublishConfirm: "Зняти",
  unpublished: (count: number) => `Знято з публікації товарів: ${count}`,
  publishing: "Публікуємо…",
  published: (count: number) => `Опубліковано товарів: ${count}`,
  skipped: (count: number) =>
    `Не опубліковано: ${count} (вже опубліковані або змінилися — оновіть список)`,
  consentLink: "Підтвердити згоду",
  edit: (name: string) => `Редагувати «${name}»`,
  editShort: "Редагувати",
} as const;

/** The card editor (/brand/products/:id). */
export const editProductTexts = {
  title: "Редагування товару",
  notFound: "Товар не знайдено. Можливо, його вже немає у вашому списку.",
  publishedReadOnly:
    "Опубліковану картку не можна редагувати. Спочатку зніміть її з публікації.",
  editedField: "змінено вручну, не оновлюється з сайту",
  importedNote:
    "Цей товар імпортовано з вашого сайту. Поля, які ви зміните тут, більше не оновлюватимуться з сайту; розміри й наявність оновлюються як і раніше.",
  keepPhoto: "Поточне фото залишиться, якщо не вибрати нове",
  /** «Категорія» in the card form (ADR-0019). */
  category: "Категорія",
  categoryHintNew: "Визначається за назвою; виберіть іншу, якщо не підходить",
  categoryHint:
    "Вибрана вами категорія не змінюватиметься під час оновлення з сайту",
  save: "Зберегти зміни",
  saving: "Зберігаємо…",
} as const;

/**
 * «Імпорт з таблиці (CSV)» in the brand cabinet (ADR-0017, addendum 2026-12-02 (3)): for brands
 * without an online shop. PROVISIONAL texts: no story gives them.
 */
export const csvImportTexts = {
  title: "Імпорт з таблиці (CSV)",
  intro:
    "Немає інтернет-магазину? Заповніть таблицю: один рядок — один товар. Нові товари з'являться чернетками, а повторне завантаження оновить їх за артикулом.",
  downloadTemplate: "Завантажити шаблон",
  downloadInstruction: "Інструкція",
  uploadFile: "Завантажити файл",
  uploading: "Завантажуємо й перевіряємо…",
  /** The download names. */
  templateFileName: "fulla-shablon-tovariv.csv",
  instructionFileName: "fulla-instrukciya-importu.txt",
  howTo: "Як заповнити",
  /** The report after an upload. */
  reportTitle: "Результат імпорту",
  created: (count: number) => `Нових чернеток: ${count}`,
  updated: (count: number) => `Оновлено: ${count}`,
  unchanged: (count: number) => `Без змін: ${count}`,
  skipped: (count: number) => `Рядків з помилками пропущено: ${count}`,
  notInFile: (count: number, unpublished: number) =>
    `Немає у файлі: ${count}` +
    (unpublished > 0 ? ` (знято з публікації: ${unpublished})` : "") +
    " — нічого не видалено",
  photosUnchecked: (count: number) =>
    `Фото без перевірки (не вистачило часу): ${count}. Якщо фото не покажеться в картці, замініть посилання`,
  errorsTitle: "Що виправити у файлі",
  /** «рядок 12: немає ціни». */
  rowError: (row: number, text: string) => `рядок ${row}: ${text}`,
  nextStep:
    "Перегляньте чернетки нижче й опублікуйте їх кнопкою «Опублікувати всі чернетки».",
  goToProducts: "Перейти до товарів",
  /** Why a row was not imported (CsvRowCode); {column} is the column's title. */
  rowCodes: {
    MISSING_COLUMN: (column: string) => `немає колонки «${column}»`,
    NO_SKU: () => "немає артикула",
    SKU_TOO_LONG: () => "артикул довший за 100 символів",
    DUPLICATE_SKU: () => "цей артикул уже є вище у файлі",
    NO_NAME: () => "немає назви",
    NAME_TOO_LONG: () => "назва довша за 100 символів",
    NO_CATEGORY: () => "немає категорії",
    UNKNOWN_CATEGORY: () => "невідома категорія",
    NO_PRICE: () => "немає ціни",
    BAD_PRICE: () => "ціна має бути цілою сумою в гривнях від 1 до 1 000 000",
    BAD_OLD_PRICE: () => "стара ціна має бути цілою сумою в гривнях",
    OLD_PRICE_NOT_HIGHER: () => "стара ціна має бути більшою за ціну",
    BAD_SALE_END: () =>
      "дата акції має бути у форматі РРРР-ММ-ДД, і потрібна стара ціна",
    NO_LINK: () => "немає посилання на товар",
    BAD_LINK: () => "посилання на товар має починатися з https://",
    NO_PHOTO: () => "немає «Фото 1»",
    PHOTO_NOT_HTTPS: (column: string) =>
      `«${column}» має бути прямим посиланням https://`,
    PHOTO_NOT_IMAGE: (column: string) =>
      `«${column}»: фото не відкривається як зображення`,
    DESCRIPTION_TOO_LONG: () => "опис довший за 5000 символів",
    NOT_SAVED: () => "рядок не збережено, завантажте файл ще раз",
  } satisfies Record<CsvRowCode, (column: string) => string>,
} as const;

/** The short instruction next to the CSV template (ADR-0017 addendum (3)); also the .txt file. */
export const csvInstructionTexts = {
  title: "Як заповнити шаблон FULLA",
  rules: [
    "Один рядок — один товар. Перший рядок — назви колонок, не змінюйте їх.",
    "Колонки з * обов'язкові: Артикул, Назва, Категорія, Ціна (грн), Посилання, Фото 1.",
    "Артикул — ваш код товару. За ним повторне завантаження оновлює товар; товари, яких немає в новому файлі, знімаються з публікації (не видаляються).",
    "Ціна і Стара ціна — цілі гривні: «1200», «1 200» або «1200,00». Стара ціна необов'язкова й має бути більшою за ціну.",
    "Акція до — необов'язково: останній день акції, «2026-12-31» або «31.12.2026». Потрібна стара ціна.",
    "Розміри в наявності — через кому: «S, M, L». Усі розміри — необов'язково, теж через кому.",
    "Колір — один або кілька через кому.",
    "Посилання — сторінка товару, Instagram або Telegram.",
    "Фото 1…Фото 5 — прямі посилання на зображення (https://…, JPG, PNG або WEBP). Фото 1 показується в картці.",
    "Збережіть як CSV (UTF-8 або Windows-1251, роздільник «,» або «;»), до 1 МБ і до 1000 товарів.",
    "Рядки з помилками пропускаються — звіт покаже номер рядка й що виправити. Нові товари з'являються чернетками.",
  ],
  categoriesTitle: "Категорія — одна з цих (як написано):",
} as const;

/* ---------- Checkout on the platform (ADR-0029), shown only while checkout is on ---------- */

export const cartTexts = {
  addToCart: "В кошик",
  /** The button at the bottom of the card's back. */
  addToCartLong: "Додати в кошик",
  /** ADR-0033: the brand takes neither cards nor COD yet. */
  paymentNotReady: "Бренд ще не налаштував оплату",
  adding: "Додаємо…",
  /** Green, under «Додати в кошик», for ADDED_VISIBLE_MS. */
  added: "Товар додано до кошика",
  goToCart: "Перейти до кошика",
  /** The swipe feed: a double tap on a card. */
  quickAdded: "Додано в кошик ·",
  quickBrandOnly: "Цю річ можна купити лише на сайті бренду",
  quickSoldOut: "Цієї речі зараз немає в наявності",
  size: "Розмір",
  /** The card back's «ОБЕРІТЬ РОЗМІР» and the title of the size window (SizePicker). */
  chooseSize: "Оберіть розмір",
  /** ✕ of the size window. */
  closeSizePicker: "Закрити вибір розміру",
  /** Small, under a size of the size window: a known stock of 3 or less. */
  leftCount: (count: number) => `Залишилось ${count}`,
  oneSize: "Єдиний розмір",
  onOrder: "під замовлення",
  onOrderHint: "Під замовлення: бренд підтвердить наявність",
  soldOut: "немає",
  left: (count: number) => `залишилось ${count}`,
  sizeLabel: (size: string) => `Розмір ${size}`,
  headerLink: "Кошик",
  title: "Кошик",
  emptyTitle: "Кошик порожній",
  emptyText: "Свайпайте, вподобайте й додавайте речі, які хочете купити.",
  startSwiping: "Почати свайпати",
  /** Above the cart, left of «Кошик»: back to the catalogue on the home page. */
  continueShopping: "Продовжити покупки",
  total: "Разом",
  /** /checkout: the delivery in one line. */
  delivery: "Доставка — за тарифами перевізника, оплачує отримувач",
  /** The cart's summary: the same as `delivery`, in two rows and a note. */
  itemsLabel: "Товари",
  deliveryLabel: "Доставка",
  deliveryValue: "за тарифами перевізника",
  deliveryPayer: "Доставку оплачує отримувач",
  checkout: "Оформити замовлення",
  quantity: "Кількість",
  decrease: "Менше",
  increase: "Більше",
  removeLabel: (name: string) => `Видалити з кошика: ${name}`,
  /** The photo and the name of a cart line: they open the product card (ProductModal). */
  openCard: (name: string) => `Відкрити картку: ${name}`,
  /** «−» at quantity 1: it asks to remove the line. */
  removeFromCart: "Видалити з кошика",
  /** ✕ or «−» at 1, first press: in the line's corner; a second press within 4 s removes. */
  removeConfirm: "Точно видалити?",
  /** Under the quantity when the known stock is reached. */
  noMoreInStock: "Більше немає в наявності",
  leftPieces: (count: number) => `Залишилось ${count} шт.`,
  /** A line that can't be ordered now: the pill with its reason (GET /api/cart unavailableReason). */
  unavailable: {
    WITHDRAWN: () => "Знято з продажу",
    BRAND_UNAVAILABLE: () => "Бренд тимчасово не приймає замовлення",
    OUT_OF_STOCK: () => "Немає в наявності",
    COLOR_OUT_OF_STOCK: (line: { color: string }) =>
      line.color
        ? `Кольору «${line.color}» немає в наявності`
        : "Немає в наявності",
    SIZE_OUT_OF_STOCK: (line: { size: string }) =>
      `Розміру ${line.size} немає в наявності`,
    NOT_ENOUGH_QUANTITY: (line: { stock?: number }) =>
      `Лишилось лише ${line.stock ?? 0} — зменш кількість`,
    TAILORING_OFF: () => "Бренд більше не шиє цю річ під мірки",
    MEASUREMENTS_REQUIRED: () => "Бренд просить ще мірки — натисни «Змінити»",
  },
  /** For a screen reader, on the whole line. */
  unavailableDescription: (reason: string) => `Недоступно: ${reason}`,
  chooseOtherSize: "Обрати інший розмір",
  reduceTo: (count: number) => `Зменшити до ${count}`,
  moveToFavorites: "У вподобане",
  moveToFavoritesLabel: (name: string) => `Перенести у Вподобане: ${name}`,
  /** Under a brand whose every line is unavailable. */
  brandUnavailable: "Ці товари зараз недоступні",
  /** Above «Оформити замовлення» while some lines can't be ordered (they stay in the cart). */
  someUnavailable: (count: number) =>
    `${count} ${pluralUk(count, ["товар", "товари", "товарів"])} зараз ${count === 1 ? "недоступний" : "недоступні"} й не ${count === 1 ? "потрапить" : "потраплять"} у замовлення`,
  showUnavailable: "Показати",
  /** Under the disabled «Оформити замовлення» when no line can be ordered. */
  allUnavailable: "Усі товари зараз недоступні",
  itemsCount: (count: number) =>
    `${count} ${pluralUk(count, ["товар", "товари", "товарів"])}`,
  parcelsNote: (count: number) =>
    count > 1
      ? `Кожен бренд надсилає свою посилку: ${count} ${pluralUk(count, ["посилка", "посилки", "посилок"])}`
      : "",
  loading: "Завантаження…",
} as const;

export const checkoutTexts = {
  title: "Оформлення замовлення",
  stepContacts: "Контакти",
  stepDelivery: "Доставка",
  stepPayment: "Оплата",
  stepConfirm: "Підтвердження",
  firstName: "Імʼя",
  lastName: "Прізвище",
  phone: "Телефон",
  email: "Email",
  next: "Далі",
  edit: "Змінити",
  npWarehouse: "У відділення Нової Пошти",
  npPostomat: "У поштомат Нової Пошти",
  npCourier: "Курʼєром Нової Пошти",
  city: "Місто",
  cityPlaceholder: "Почніть вводити назву міста",
  warehouse: "Відділення",
  postomat: "Поштомат",
  warehousePlaceholder: "Номер або адреса",
  address: "Адреса (вулиця, будинок, квартира)",
  deliveryCost:
    "Вартість доставки — за тарифами перевізника, оплачує отримувач при отриманні.",
  mockData: "Тестові дані Нової Пошти (немає ключа API)",
  nothingFound: "Нічого не знайдено",
  /** The city and warehouse lists (comboboxes). */
  popularCities: "Популярні міста",
  searching: "Шукаємо…",
  listFailed: "Не вдалося завантажити список",
  retry: "Спробувати ще раз",
  cityNotChosen: "Оберіть місто зі списку",
  warehouseNotChosen: "Оберіть відділення зі списку",
  postomatNotChosen: "Оберіть поштомат зі списку",
  payCard: "Карткою онлайн",
  payCardHint:
    "Оплата на захищеній сторінці платіжного сервісу. Дані картки FULLA не бачить.",
  /** «QR-кодом через застосунок банку»: the same card payment, shown as a QR code. */
  payQr: "QR-кодом через застосунок банку",
  payQrHint:
    "Скануй QR камерою телефону або в застосунку банку й оплати там — це вікно саме побачить оплату.",
  payCod: "Накладений платіж",
  payCodHint:
    "Оплата при отриманні у Новій Пошті (перевізник бере комісію за переказ).",
  reservationNote: "Товари резервуються на 15 хвилин, поки ви оплачуєте.",
  summary: "Ваше замовлення",
  /** The folded «Ваше замовлення» on a phone and a tablet. */
  summaryShow: "Показати товари замовлення",
  summaryHide: "Сховати товари замовлення",
  terms: "Я погоджуюся з",
  termsLink: "умовами покупки",
  submitCard: "Перейти до оплати",
  submitQr: "Оплатити",
  submitCod: "Підтвердити замовлення",
  submitting: "Оформлюємо…",
  emptyCart: "У кошику немає товарів для оформлення.",
  backToCart: "Повернутися до кошика",
  priceChanged: "Ціни оновлено — перевірте суму й підтвердіть ще раз.",
  /** A closed, filled «Оплата» step. */
  payCardSummary: "Оплата карткою онлайн",
  payQrSummary: "QR-кодом через застосунок банку",
  /** The QR payment window. */
  qrTitle: "Скануй камерою телефону або застосунком банку",
  qrLabel: (amount: string) => `QR-код для оплати ${amount}`,
  qrOrder: (number: string) => `Замовлення ${number}`,
  qrWaiting: "Чекаємо на оплату…",
  qrTimeLeft: "Код дійсний ще",
  qrExpired: "Час вийшов",
  qrNew: "Показати новий QR",
  qrOpenHere: "Відкрити на цьому пристрої",
  qrOtherMethod: "Інший спосіб оплати",
  qrLocalHint:
    "Щоб відкрити з телефону, задай публічну адресу (FULLA_PUBLIC_BASE_URL).",
  qrPreparing: "Готуємо QR-код…",
  payCodSummary: "Накладений платіж",
  /** The header of a step opens and closes it; ✓ = filled in. */
  stepDone: "заповнено",
  /** A logged-in buyer, under the delivery: saves «Дані для доставки» after the order. */
  saveDeliveryProfile: "Зберегти ці дані для наступних замовлень",
  /** ADR-0033: a method some brand of the cart does not accept. */
  payUnavailable: "Недоступно для одного з брендів у кошику",
  noPaymentMethod:
    "Бренди в кошику приймають різні способи оплати. Оформіть їхні товари окремими замовленнями.",
  splitPayments: (count: number) =>
    `${count} окремі оплати — кожен бренд отримує гроші напряму.`,
} as const;

/**
 * «Дані для доставки» on /account (GET / PUT /api/me/delivery-profile): filled once, put into
 * /checkout. The field labels are those of checkoutTexts.
 */
export const deliveryProfileTexts = {
  title: "Дані для доставки",
  empty:
    "Заповніть один раз, і вони підставлятимуться при оформленні замовлення",
  fill: "Заповнити",
  edit: "Редагувати",
  recipientLabel: "Отримувач",
  phoneLabel: "Телефон",
  deliveryLabel: "Доставка",
  carrier: "Нова Пошта",
  /** «курʼєром: вул. Городоцька, 1». */
  courier: (address: string) => `курʼєром: ${address}`,
  save: "Зберегти",
  saving: "Зберігаємо…",
  cancel: "Скасувати",
  saveFailed: "Не вдалося зберегти. Спробуйте ще раз",
  loadFailed: "Не вдалося завантажити дані для доставки",
  /** Asks GET /api/me/delivery-profile again after a network or server error. */
  retry: "Спробувати ще раз",
  retrying: "Завантажуємо…",
} as const;

/** FULLA+ and the virtual try-on (ADR-0030). */
export const plusTexts = {
  name: "FULLA+",
  subscribeCta: "Підписатись на FULLA+",
  /** The header icon of /plus. */
  headerLink: "FULLA+",
  pageTitle: "FULLA+",
  heading: "FULLA+",
  lead: "Більше, ніж каталог: приміряй одяг до того, як купити",
  benefitsLabel: "Переваги FULLA+",
  benefits: [
    {
      title: "Приміряй одяг на себе",
      text: "Завантаж своє фото на повний зріст і дивись, як річ виглядатиме саме на тобі",
    },
    {
      title: "Фото лише для тебе",
      text: "Його бачиш тільки ти, і ти можеш видалити його будь-коли",
    },
    {
      title: "До 220 речей у Вподобаному",
      text: "Зберігай більше улюблених речей, ніж зі звичайним акаунтом",
    },
    {
      title: "Усе, що вже є у FULLA",
      text: "Свайп, Вподобане й каталог українських брендів — як і раніше",
    },
  ],
  demoNote: "Демо: оплата з'явиться згодом",
  /** /plus as a plan card. */
  subtitle: "Приміряй одяг до того, як купити",
  planLabel: "Тариф FULLA+",
  /** «99 ₴» (PLUS_PRICE_UAH in features/plus/PlusPage.tsx). */
  price: (uah: number) => `${uah} ₴`,
  perMonth: "на місяць",
  /** Only what works in the code: the try-on, the private photo, the limits, the cancel. */
  planFeatures: (plusLimit: number, accountLimit: number) => [
    "Примірка одягу на собі",
    "Фото бачиш лише ти, видаляєш будь-коли",
    `До ${plusLimit} речей у Вподобаному (без підписки — ${accountLimit})`,
    "Скасування будь-коли",
  ],
  loginAndSubscribe: "Увійти й підписатися",
  subscribeNow: "Підписатися",
  activeBadge: "Підписка активна",
  manage: "Керувати",
  demoSmall: "Демо-режим: оплата з'явиться згодом",
  manageTitle: "Керування підпискою",
  exampleLabel: "Приклад примірки",
  exampleCaption: "Так виглядатиме твоя примірка",
  exampleAlt: (name: string) => `Фото товару з каталогу: ${name}`,
  faqTitle: "Питання й відповіді",
  faq: (accountLimit: number) => [
    {
      question: "Як працює примірка?",
      answer:
        "Завантаж одне своє фото на повний зріст (JPG, PNG або WEBP), відкрий картку товару й натисни «Приміряти». Сервіс примірки поєднає твоє фото з фото речі й покаже, як вона виглядатиме на тобі. Примірка доступна лише з активною підпискою. Поки FULLA працює в демо-режимі, результат може бути спрощеним — наприклад, твоє фото й фото речі поруч.",
    },
    {
      question: "Хто бачить мої фото?",
      answer:
        "Твоє фото бачиш лише ти. Щоб створити примірку, ми передаємо його сервісу примірки на час створення зображення: фото обробляє сервіс примірки й не показується іншим користувачам. Готові примірки ненадовго зберігаються в пам'яті сервера, щоб не створювати їх двічі, і зникають, коли ти видаляєш або замінюєш фото. Видалити фото можна будь-коли — і після скасування підписки теж.",
    },
    {
      question: "Що буде з Вподобаним, якщо скасувати?",
      answer: `Нічого не зникне: усі збережені речі залишаться у Вподобаному. Але нові можна буде додати лише тоді, коли там буде менше ніж ${accountLimit} речей — це ліміт без підписки.`,
    },
    {
      question: "Як скасувати підписку?",
      answer:
        "На цій сторінці, у блоці «Керування підпискою», натисни «Скасувати підписку» й підтверди. Підписка вимкнеться одразу. Це демо, тож оплати не було й повертати нічого не потрібно.",
    },
  ],
  subscribe: "Підписатись",
  subscribing: "Підписуємо…",
  active: "Підписка FULLA+ активна",
  activeSince: (date: string) => `Активна з ${date}`,
  toPhoto: "Завантажити фото для примірки",
  cancel: "Скасувати підписку",
  canceling: "Скасовуємо…",
  cancelConfirmTitle: "Скасувати підписку FULLA+?",
  cancelConfirm: "Скасувати підписку",
  cancelKeep: "Залишити",
  loginFirst: "Щоб підписатися, увійдіть у свій акаунт",
  login: "Увійти",
  loading: "Завантажуємо…",
  failed: "Не вдалося. Спробуйте ще раз",
  /** /account */
  accountTitle: "FULLA+",
  accountInactive: "Приміряй одяг на себе з підпискою FULLA+",
  accountActive: "Підписка активна (демо)",
  accountManage: "Керувати підпискою",
  /** «Фото для примірки» on /account. */
  photoTitle: "Фото для примірки",
  photoHint:
    "Одне фото на повний зріст: JPG, PNG або WEBP. Велике фото зменшимо автоматично",
  photoConsent:
    "Фото використовується лише для примірки: ми передаємо його сервісу примірки на час створення зображення і не показуємо іншим. Ви можете видалити його будь-коли",
  photoConsentLabel: "Я погоджуюся",
  photoChoose: "Обрати фото",
  photoUpload: "Завантажити",
  photoReplace: "Замінити фото",
  photoUploading: "Завантажуємо…",
  photoDiscard: "Скасувати",
  photoDelete: "Видалити фото",
  photoDeleting: "Видаляємо…",
  photoDeleteConfirmTitle: "Видалити фото для примірки?",
  photoDeleteConfirm: "Видалити",
  photoDeleteKeep: "Залишити",
  photoAlt: "Ваше фото для примірки",
  photoEmpty: "Фото ще не завантажено",
  photoTooBig: "Файл більший за 5 МБ",
  photoWrongType: "Оберіть фото JPG, PNG або WEBP",
  photoNeedsPlus: "Завантажити фото можна з підпискою FULLA+",
  photoLoadFailed: "Не вдалося показати фото",
  /** «Приміряти» on the open card and the «Примірка» window. */
  tryOn: "Приміряти",
  tryOnLabel: (name: string) => `Приміряти: ${name}`,
  /** On a collection of the feed: the whole outfit on the buyer's photo. */
  tryOnOutfit: "Приміряти образ",
  tryOnOutfitLabel: (names: readonly string[]) =>
    `Приміряти образ: ${names.join(", ")}`,
  tryOnTitle: "Приміряй річ на собі",
  tryOnYou: "Ви",
  tryOnStart: "Приміряти",
  tryOnLoading: "Приміряємо… це може зайняти до хвилини",
  /** «3 секрети…»: folded tips before the photo is chosen and in «Примірка». */
  tipsSummary: "✨ 3 секрети ідеальної примірки",
  tips: [
    "Фото на повний зріст — так річ сяде по всій фігурі",
    "Стань прямо, обличчям до камери, руки трохи від тіла",
    "Простий фон і облягаючий одяг — тоді нова річ виглядає найприродніше",
  ],
  /** A hint in «Примірка» for a better picture. */
  tryOnTip:
    "Найкраще працює фото на повний зріст, прямо, на простому фоні, в облягаючому одязі",
  tryOnAgain: "Спробувати ще раз",
  tryOnResultAlt: (name: string) => `Примірка: ${name}`,
  tryOnDemo: "Демо-примірка",
  /** The real service failed or is busy: the demo picture is shown instead (X-Try-On-Mode: fallback). */
  tryOnBusy:
    "Сервіс примірки зараз перевантажений, тому показуємо демо-примірку. Спробуйте ще раз за хвилину",
  close: "Закрити",
  /** «Доповни образ» under the try-on result: things that go with the one tried on. */
  completeLookTitle: "Доповни образ",
  completeLookListLabel: (name: string) => `Що пасує до «${name}»`,
  completeLookTryOn: "Приміряти",
  completeLookTryOnLabel: (name: string) =>
    `Приміряти «${name}» на своєму фото`,
  /** The photo in the row: opens the thing's card. The price is read with the name. */
  completeLookOpenLabel: (name: string, price: string) =>
    `Відкрити картку «${name}», ${price}`,
  completeLookLike: (name: string) => `Сподобалось: «${name}»`,
  /** A thing picked in «Доповни образ» is tried on in the same window. */
  completeLookPicked: "Приміряється",
  /** The two things tried on together, one under the other on the left. */
  lookMainBadge: "1 · основна",
  lookAddOnBadge: "2 · доповнення",
  lookExtraBadge: "3 · доповнення",
  lookRemoveExtra: "Прибрати третю річ",
  /** «×» on the addon: back to the first thing alone. */
  lookRemoveAddOn: "Прибрати доповнення",
  /** Under the picture: the thing's open card over the window, and ♥. */
  openCard: "Відкрити картку",
  openCardLabel: (name: string) => `Відкрити картку «${name}»`,
  resultLike: "Сподобалось",
} as const;

export const paymentTexts = {
  fakeTitle: "Тестова оплата",
  /** /checkout/pay/go: the page a payment QR code opens; it posts the form to LiqPay. */
  handoffTitle: "Відкриваємо сторінку оплати…",
  handoffButton: "Перейти до оплати",
  handoffInvalid: "Посилання на оплату недійсне. Відскануй новий QR-код.",
  fakeNote:
    "Це тестова сторінка для розробки (FakeProvider). Справжні гроші не списуються.",
  fakeAmount: (amount: string, order: string) =>
    `Замовлення ${order}, до сплати ${amount}`,
  fakeSuccess: "Оплата успішна",
  fakeFail: "Оплата не пройшла",
  redirecting: "Переходимо до оплати…",
  checking: "Перевіряємо оплату…",
  successTitle: "Дякуємо! Замовлення прийнято",
  successNumber: (number: string) => `Номер замовлення: ${number}`,
  successPaid:
    "Оплату отримано. Бренди підтвердять замовлення й надішлють ТТН.",
  successCod:
    "Бренди підтвердять наявність і надішлють посилки. Оплата — при отриманні.",
  emailSent: (email: string) => `Підтвердження надіслано на ${email}.`,
  failedTitle: "Оплата не пройшла",
  failedText:
    "Гроші не списано. Можна спробувати ще раз, поки товари в резерві.",
  retry: "Спробувати ще раз",
  myOrders: "Мої замовлення",
  continueShopping: "Продовжити покупки",
  notFound: "Замовлення не знайдено в цьому браузері.",
  /** ADR-0033: each brand's part is paid separately into the brand's own LiqPay. */
  stepTitle: (index: number, count: number, brand: string) =>
    `Оплата ${index} з ${count}: ${brand}`,
  stepsLead:
    "Кожен бренд отримує оплату за свої товари напряму, тому оплат кілька — по одній на бренд.",
  stepPaid: (brand: string) => `${brand}: оплачено`,
  stepFailed: (brand: string) => `${brand}: оплата не пройшла`,
  payNow: (amount: string) => `Оплатити ${amount}`,
  payLater: "Оплатити пізніше",
  payLaterNote:
    "Неоплачені частини можна оплатити пізніше в «Мої замовлення» (у цьому браузері — за посиланням на замовлення). Товари резервуються на 15 хвилин від початку кожної оплати.",
  partsTitle: "Оплата за брендами",
  partStatus: (brand: string, amount: string, status: string) =>
    `${brand} · ${amount} · ${status}`,
  payPart: "Оплатити",
  successPartlyPaid:
    "Частину замовлення ще не оплачено: бренди отримують замовлення після оплати своєї частини.",
} as const;

export const orderStatusTexts = {
  payment: {
    PENDING: "Очікує оплати",
    PAID: "Оплачено",
    FAILED: "Не оплачено",
    REFUNDED: "Кошти повернуто",
    COD: "Накладений платіж",
  },
  brand: {
    NEW: "Очікує підтвердження бренду",
    CONFIRMED: "Підтверджено",
    SHIPPED: "Відправлено",
    DELIVERED: "Доставлено",
    CANCELLED: "Скасовано",
  },
  delivery: {
    NP_WAREHOUSE: "Нова Пошта, відділення",
    NP_POSTOMAT: "Нова Пошта, поштомат",
    NP_COURIER: "Нова Пошта, курʼєр",
  },
} as const;

export const myOrdersTexts = {
  empty: "Ще жодного замовлення",
  toFeed: "До стрічки",
  order: (number: string) => `Замовлення ${number}`,
  from: (date: string) => `від ${date}`,
  items: (count: number) =>
    `${count} ${pluralUk(count, ["товар", "товари", "товарів"])}`,
  total: "Сума",
  payment: "Оплата",
  delivery: "Доставка",
  recipient: "Отримувач",
  ttn: "ТТН",
  track: "Відстежити посилку",
  cancelReason: (reason: string) => `Причина: ${reason}`,
  back: "Усі замовлення",
  loading: "Завантаження…",
} as const;

/** «Повернення і обмін» (/returns, /returns/:id; ADR-0034). */
export const returnsTexts = {
  title: "Повернення і обмін",
  loading: "Завантаження…",
  intro:
    "Повернути або обміняти річ можна протягом 14 днів після того, як ви отримали замовлення.",
  rulesTitle: "Правила",
  rules: [
    "14 днів від дня, коли замовлення отримано у відділенні чи від курʼєра.",
    "Річ без слідів носіння, з бирками й в оригінальному пакуванні.",
    "Обміняти можна на інший розмір або колір того самого товару, якщо він є в наявності. Ціна та сама, без доплат.",
    "Хто оплачує доставку повернення, визначає бренд. Ви побачите це в заявці ще до того, як її надішлете.",
    "Для браку чи не того товару додайте хоча б одне фото.",
    "Гроші повертаються за товар, доставку замовлення не повертаємо.",
  ],
  guestLogin: "Увійти, щоб оформити",
  start: "Оформити повернення або обмін",
  pickTitle: "Оберіть замовлення",
  pickEmpty:
    "Зараз немає замовлень, які можна повернути: заявку можна подати протягом 14 днів після отримання.",
  pickOrder: (number: string) => `Замовлення ${number}`,
  until: (date: string) => `Можна до ${date}`,
  returnable: (count: number) =>
    `${count} ${pluralUk(count, ["річ", "речі", "речей"])} можна повернути`,
  cancelPick: "Не зараз",
  myRequests: "Мої заявки",
  noRequests: "Заявок ще немає.",
  request: (number: string) => `Заявка до замовлення ${number}`,
  itemsCount: (count: number) =>
    `${count} ${pluralUk(count, ["річ", "речі", "речей"])}`,
  from: (date: string) => `від ${date}`,
  // ---------- the form ----------
  formTitle: (number: string, brand: string) =>
    `Замовлення ${number} · ${brand}`,
  otherOrder: "Обрати інше замовлення",
  closed: "Термін повернення для цього замовлення минув.",
  nothingLeft: "Усі речі цього замовлення вже в заявках.",
  itemsLegend: "Що повертаєте",
  quantity: "Кількість",
  inOtherRequest: "Уже в іншій заявці",
  typeLegend: "Що зробити",
  exchangeTo: "Обміняти на",
  exchangeNone: "Іншого розміру чи кольору зараз немає в наявності",
  exchangeLeft: (count: number) => `залишилось ${count}`,
  reasonLegend: "Причина",
  comment: "Коментар",
  commentOptional: "необовʼязково",
  commentCount: (count: number, max: number) => `${count}/${max}`,
  photos: "Фото",
  photosHint: "До 3 фото: PNG, JPG або WEBP, до 5 МБ кожне.",
  photosRequired: "Для браку чи не того товару фото обовʼязкове.",
  addPhoto: "Додати фото",
  removePhoto: (name: string) => `Прибрати фото ${name}`,
  payerLine: (who: string) => `Доставку повернення оплачує: ${who}`,
  payer: { BUYER: "покупець", BRAND: "бренд" },
  payerBySetting: {
    BUYER: "покупець",
    BRAND: "бренд",
    BRAND_IF_DEFECT: "бренд, якщо брак або не той товар; інакше покупець",
  },
  refundLine: (sum: string) => `До повернення за товар: ${sum}`,
  refundNote:
    "Точна сума залежить від знижок замовлення; доставка не повертається.",
  submit: "Надіслати заявку",
  sending: "Надсилаємо…",
  pickItem: "Оберіть хоча б одну річ",
  pickExchange: "Оберіть розмір чи колір для обміну",
  pickReason: "Оберіть причину",
  commentTooLong: "Коментар до 500 символів",
  tooManyPhotos: "Не більше 3 фото",
  // ---------- labels ----------
  types: { RETURN: "Повернути", EXCHANGE: "Обміняти" },
  typeNames: { RETURN: "Повернення", EXCHANGE: "Обмін" },
  reasons: {
    WRONG_SIZE: "Не підійшов розмір",
    DISLIKED: "Не сподобалось",
    DEFECT: "Брак",
    WRONG_ITEM: "Прийшов не той товар",
    OTHER: "Інше",
  },
  statuses: {
    REQUESTED: "Заявку надіслано",
    APPROVED: "Бренд погодив",
    REJECTED: "Бренд відмовив",
    DISPUTE: "Розглядає FULLA",
    CANCELLED: "Скасовано",
    SHIPPED_BACK: "Річ у дорозі до бренду",
    RECEIVED: "Бренд отримав річ",
    REFUND_FAILED: "Повернення коштів затримується",
    REFUNDED: "Гроші повернено",
    EXCHANGE_SHIPPED: "Новий розмір надіслано",
    CLOSED: "Заявку закрито",
  },
  // ---------- one request ----------
  backToList: "Усі заявки",
  requestTitle: (type: string, number: string) =>
    `${type} · замовлення ${number}`,
  timeline: "Етапи заявки",
  stepDone: "пройдено",
  stepNext: "далі",
  nextTitle: "Що зробити далі",
  next: {
    REQUESTED:
      "Бренд розгляне заявку протягом 3 днів. Якщо не відповість, заявку розгляне FULLA.",
    APPROVED:
      "Надішліть річ Новою поштою на адресу бренду нижче і введіть номер ТТН.",
    REJECTED: "Не згодні з відмовою? Оскаржте її, і рішення ухвалить FULLA.",
    DISPUTE: "Заявку розглядає FULLA. Ми повідомимо про рішення тут.",
    CANCELLED: "Заявку скасовано. Нічого робити не потрібно.",
    SHIPPED_BACK: "Посилка в дорозі. Бренд підтвердить, коли отримає річ.",
    RECEIVED: "Бренд отримав річ і зараз оформлює повернення.",
    REFUND_FAILED:
      "Платіжна система не провела повернення з першого разу. Бренд спробує ще раз.",
    REFUNDED:
      "Гроші за товар повернено. На картку вони зазвичай надходять за кілька днів.",
    EXCHANGE_SHIPPED:
      "Бренд надіслав новий розмір. Відстежуйте посилку за ТТН.",
    CLOSED: "Заявку закрито.",
  },
  addressTitle: "Адреса відділення бренду",
  addressMissing:
    "Бренд ще не вказав адресу для повернень. Він надішле її після погодження.",
  recipient: "Отримувач",
  phone: "Телефон",
  city: "Місто",
  warehouse: "Відділення",
  ttnLabel: "Номер ТТН Нової пошти",
  ttnHint: "14 цифр, як у квитанції",
  ttnSubmit: "Надіслати ТТН",
  backTtn: (ttn: string) => `ТТН повернення: ${ttn}`,
  exchangeTtn: (ttn: string) => `ТТН нової посилки: ${ttn}`,
  refundAmount: (sum: string) => `Сума повернення: ${sum}`,
  rejectReason: (reason: string) => `Причина відмови: ${reason}`,
  adminComment: (comment: string) => `Рішення FULLA: ${comment}`,
  disputeLabel: "Чому ви не згодні (необовʼязково)",
  dispute: "Оскаржити",
  cancel: "Скасувати заявку",
  cancelQuestion: "Скасувати заявку на повернення?",
  cancelConfirm: "Скасувати заявку",
  cancelKeep: "Залишити",
  details: "Деталі заявки",
  reason: "Причина",
  yourComment: "Ваш коментар",
  yourPhotos: "Ваші фото",
  photoAlt: (n: number) => `Фото ${n}`,
  exchangeFor: (size: string) => `на ${size}`,
  // «Мої замовлення»
  orderAction: "Повернути або обміняти",
  orderActionOf: (brand: string) => `Повернути або обміняти: ${brand}`,
  menu: "Повернення і обмін",
  infoLink: "Оформити повернення або обмін",
} as const;

/** «Повернення» of the brand cabinet (/brand/returns) and its settings on /brand/profile (ADR-0034). */
export const brandReturnsTexts = {
  title: "Повернення",
  navLabel: (count: number) =>
    count > 0 ? `Повернення (${count} нових)` : "Повернення",
  newCount: (count: number) =>
    `${count} ${pluralUk(count, ["нова", "нові", "нових"])}`,
  loading: "Завантаження…",
  emptyTitle: "Заявок на повернення ще немає",
  emptyText:
    "Вони зʼявляться тут, щойно покупець оформить повернення чи обмін.",
  filterLabel: "Показати",
  filterAll: "Усі",
  card: (number: string) => `Замовлення ${number}`,
  line: (name: string, size: string, qty: number) =>
    `${name} · ${size} × ${qty}`,
  arrow: (size: string) => `→ ${size}`,
  reason: (reason: string) => `Причина: ${reason}`,
  approve: "Схвалити",
  reject: "Відхилити",
  rejectReason: "Причина відмови",
  rejectConfirm: "Відхилити заявку",
  rejectCancel: "Не відхиляти",
  receiveRefund: (sum: string) => `Річ отримано → повернути ${sum}`,
  receive: "Річ отримано",
  markRefunded: (sum: string) => `Кошти повернено (${sum})`,
  shipExchange: "Відправити обмін",
  exchangeTtn: "ТТН нової посилки",
  retry: "Спробувати ще",
  refundFailed:
    "LiqPay не провів повернення. Перевірте кабінет LiqPay: якщо гроші вже повернуто, не повторюйте.",
  more: "Деталі",
  less: "Згорнути",
  comment: (text: string) => `Коментар покупця: ${text}`,
  photos: "Фото покупця",
  photoAlt: (n: number) => `Фото ${n}`,
  backTtn: (ttn: string) => `ТТН повернення: ${ttn}`,
  history: "Історія",
  actors: {
    BUYER: "покупець",
    BRAND: "бренд",
    ADMIN: "FULLA",
    SYSTEM: "автоматично",
  },
  liqpay: (result: string) => `Відповідь LiqPay: ${result}`,
  payer: (who: string) => `Доставку повернення оплачує ${who}`,
  // ---------- settings (/brand/profile) ----------
  settingsTitle: "Повернення",
  settingsIntro:
    "Покупці бачать ці умови ще до того, як надішлють заявку. Змінене правило діє для нових заявок.",
  payerLegend: "Хто платить за доставку повернення",
  payerOptions: {
    BUYER: "Завжди покупець",
    BRAND: "Завжди бренд",
    BRAND_IF_DEFECT: "Бренд, якщо брак або не той товар",
  },
  addressLegend: "Адреса для повернень (відділення Нової пошти)",
  addressHint:
    "Покупець побачить її, коли ви погодите заявку. Заповніть усі поля або залиште всі порожніми.",
  recipient: "Отримувач",
  phone: "Телефон",
  city: "Місто",
  warehouse: "Відділення або поштомат",
  warehousePlaceholder: "Відділення №12, вул. Хрещатик, 1",
  save: "Зберегти",
  saving: "Зберігаємо…",
  saved: "Збережено",
  addressIncomplete: "Заповніть усі поля адреси або очистьте їх",
} as const;

/** The administrator (/admin/login, /admin/returns; ADR-0034). */
export const adminTexts = {
  loginTitle: "Вхід адміністратора",
  email: "Пошта",
  password: "Пароль",
  login: "Увійти",
  loggingIn: "Входимо…",
  logout: "Вийти",
  nav: "Адмінка FULLA",
  returnsTitle: "Повернення",
  tabs: {
    ALL: "Усі",
    DISPUTE: "Спори",
    REFUND_FAILED: "Повернення коштів не вдалося",
  },
  empty: "Заявок немає.",
  card: (number: string, brand: string) => `Замовлення ${number} · ${brand}`,
  open: "Відкрити",
  back: "Усі заявки",
  decisionTitle: "Рішення в спорі",
  decisionComment: "Коментар (побачать покупець і бренд)",
  forBuyer: "На користь покупця",
  forBrand: "На користь бренду",
  forBuyerHint: "Заявку буде погоджено: покупець надішле річ бренду.",
  forBrandHint: "Заявку буде закрито без повернення.",
  disputeComment: (text: string) => `Покупець: ${text}`,
  loading: "Завантаження…",
} as const;

export const brandOrdersTexts = {
  title: "Замовлення",
  navLabel: (count: number) =>
    count > 0 ? `Замовлення (${count} нових)` : "Замовлення",
  empty:
    "Замовлень ще немає. Вони зʼявляться тут, щойно покупець оформить замовлення.",
  emptyTitle: "Замовлень ще немає",
  emptyText: "Вони зʼявляться тут, щойно покупець оформить замовлення.",
  newCount: (count: number) =>
    `${count} ${pluralUk(count, ["нове", "нові", "нових"])}`,
  order: (number: string) => `Замовлення ${number}`,
  buyer: "Покупець",
  contacts: "Контакти",
  delivery: "Доставка",
  items: "Товари",
  sku: (sku: string) => `арт. ${sku}`,
  confirm: "Підтвердити",
  cancel: "Скасувати",
  cancelReason: "Причина скасування",
  cancelConfirm: "Скасувати замовлення",
  ttn: "ТТН Нової Пошти",
  ship: "Відправлено",
  deliver: "Позначити доставленим",
  close: "Закрити",
  reportTitle: "Звіт про продажі",
  reportNote:
    "Розрахунки з FULLA (комісія, виплати) поки відбуваються поза платформою; тут лише сума продажів.",
  from: "З",
  to: "По",
  showReport: "Показати",
  reportLine: (
    orders: number,
    items: number,
    sales: string,
    delivered: string,
  ) =>
    `Замовлень: ${orders}, товарів: ${items}. Продажі: ${sales}, з них доставлено: ${delivered}.`,
  statOrders: "Замовлень",
  statItems: "Товарів",
  statSales: "Продажі",
  statDelivered: "Доставлено",
  loading: "Завантаження…",
} as const;

export const stockTexts = {
  title: "Залишки по розмірах",
  note: "Для продажу на FULLA. Порожній залишок — «під замовлення»: покупець може купити, ви підтвердите наявність вручну.",
  size: "Розмір",
  sku: "Артикул",
  stock: "Залишок",
  addSize: "Додати розмір",
  removeSize: "Прибрати",
  save: "Зберегти залишки",
  saved: "Залишки збережено",
  loading: "Завантаження…",
} as const;

export const termsTexts = {
  title: "Умови покупки",
  draft: "Чернетка. Потребує юридичної перевірки перед запуском продажів.",
} as const;

/** «Твій стиль»: /account/style, the block on /account, the offer and the feed switch. */
export const styleTexts = {
  pageTitle: "Вдягни свою стрічку",
  /** The panel with a summary (/account/style). */
  pageIntroShort:
    "Обери тканину, яка схожа на тебе, і їжачок приміряє цей стиль. Що більше розкажеш нижче, то точнішою буде стрічка.",
  summaryTitle: "Твоя стрічка",
  liftedNumber: (count: number) => `≈ ${count}`,
  liftedLabel: (count: number) =>
    pluralUk(count, [
      "річ підніметься вище у стрічці",
      "речі піднімуться вище у стрічці",
      "речей піднімуться вище у стрічці",
    ]),
  /** The phone's bottom bar. */
  liftedBar: (count: number) =>
    `≈ ${count} ${pluralUk(count, ["річ", "речі", "речей"])}`,
  counting: "Рахуємо…",
  nothingChosen: "Обери хоч щось — і стрічка підлаштується",
  unsaved: "Є незбережені зміни",
  savedMark: "Збережено ✓",
  chosenLabel: "Обране",
  showChosen: "Показати обране",
  hideChosen: "Сховати обране",
  removeChip: (label: string) => `Прибрати: ${label}`,
  likedChip: (label: string) => `люблю ${label}`,
  dislikedChip: (label: string) => `не люблю ${label}`,
  chipTopSize: (size: string) => `верх ${size}`,
  chipBottomSize: (size: string) => `низ ${size}`,
  chipBudget: (min: number | null, max: number | null) =>
    min !== null && max !== null
      ? `${min} – ${max} грн`
      : min !== null
        ? `від ${min} грн`
        : `до ${max ?? 0} грн`,
  colorsHint: "Один дотик: люблю. Другий: не люблю. Третій: скинути.",
  colorAria: (name: string, state: "neutral" | "liked" | "disliked") =>
    `${name}: ${state === "liked" ? "люблю" : state === "disliked" ? "не люблю" : "без вибору"}`,
  pageIntro:
    "Обери, що тобі подобається, — такі речі з'являтимуться в стрічці й «Усіх товарах» раніше. Усе необов'язково, змінити можна будь-коли. Інші бренди теж показуватимуться.",
  accountTitle: "Твій стиль",
  accountHintEmpty:
    "Обери улюблені бренди, кольори й розміри — стрічка покаже спершу те, що тобі пасує.",
  configure: "Налаштувати",
  /** «Твій стиль» on /account: the way to /account/style while nothing is chosen. */
  configureStyle: "Налаштувати стиль",
  accountBrands: "Бренди",
  accountColors: "Кольори",
  accountSizes: "Розміри",
  accountNotChosen: "Не вибрано",
  offerTitle: "Налаштуй стрічку під себе за 30 секунд",
  offerText:
    "Улюблені бренди, кольори, розміри й бюджет — і стрічка покаже спершу твоє.",
  offerSkip: "Пропустити",
  brandsTitle: "Улюблені бренди",
  brandsLoading: "Завантажуємо бренди…",
  colorsTitle: "Твої кольори",
  colorsLike: "Люблю",
  colorsDislike: "Не люблю",
  colorsDislikeHint: "Ці кольори показуватимемо рідше.",
  stylesTitle: "Стиль одягу",
  sizesTitle: "Твій розмір",
  topSizes: "Верх",
  bottomSizes: "Низ",
  budgetTitle: "Бюджет на річ",
  budgetFrom: "від",
  budgetTo: "до",
  budgetAny: "Будь-який",
  budgetRange: (min: number, max: number) => `${min} – ${max} грн`,
  categoriesTitle: "Що шукаєш найчастіше?",
  fitsTitle: "Як має сидіти?",
  occasionsTitle: "Куди вдягаєшся?",
  save: "Зберегти",
  saving: "Зберігаємо…",
  saved: "Збережено. Стрічка вже підлаштувалася.",
  savedGuest:
    "Збережено на цьому пристрої. Увійди — і вподобання перейдуть в акаунт.",
  saveFailed: "Не вдалося зберегти. Спробуй ще раз.",
  reset: "Скинути все",
  back: "До кабінету",
  toFeed: "До стрічки",
  forYou: "Під тебе",
  personalFeed: "Персональна стрічка",
  personalFeedSetup: "Налаштувати",
  /** The round button beside the card (feed). */
  personalButtonLabel: (on: boolean) =>
    on ? "Персональна стрічка: увімкнена" : "Персональна стрічка",
  personalOn: "Увімкнена",
  personalOff: "Вимкнена",
  personalPanelEmpty:
    "Розкажи про свій стиль — і стрічка покаже більше того, що тобі пасує.",
  personalPanelSetup: "Налаштувати стрічку →",
  personalTooltip: "Налаштуй свою персональну стрічку",
  styles: {
    basic: "Базовий",
    classic: "Класика",
    casual: "Кежуал",
    sport: "Спорт",
    street: "Стрітстайл",
    romantic: "Романтичний",
    minimal: "Мінімалізм",
    ethno: "Етно / вишиванка",
    evening: "Вечірній",
  },
  fits: {
    fitted: "Облягаюча",
    straight: "Пряма",
    oversized: "Оверсайз",
  },
  occasions: {
    everyday: "На щодень",
    office: "В офіс",
    date: "На побачення",
    party: "На свято",
    travel: "У подорож",
  },
} as const;

/**
 * The swipe feed's ranking (ADR-0031): why a card is there (п. 9) and the collection cards
 * (п. 8). PROVISIONAL: the texts come from the task, no story gives them yet.
 */
export const feedRankingTexts = {
  reasons: {
    forYou: "Під тебе",
    new: "Новинка",
    popular: "Популярне",
    cold: "Для холодної погоди",
    newBrand: "Новий бренд для тебе",
  },
  /** The hint's accessible name: «Чому ця річ тут: Новинка». */
  reasonLabel: (reason: string) => `Чому ця річ тут: ${reason}`,
  /** The looks (feedRules.ts COLLECTION_THEMES), by key. */
  collections: {
    date: "Образ на побачення",
    beige: "Все в бежевому",
    office: "Офіс без нудьги",
    allBlack: "Total black",
    minimal: "Тихий мінімалізм",
    cityWeekend: "Вихідні в місті",
    denim: "Денім на денім",
    monochrome: "Один колір з голови до ніг",
    everyday: "На кожен день",
    evening: "Вечірній вихід",
    smartCasual: "Smart casual",
    study: "На пари",
    warm: "Тепло й стильно",
    winterWalk: "Зимова прогулянка",
    cozy: "Затишні светри",
    trench: "Сезон тренчів",
    pastel: "Пастель",
    firstWarm: "Перші теплі дні",
    linen: "Льон і легкість",
    vacation: "Відпустка",
    summerNight: "Літній вечір",
    layers: "Шари й текстури",
    autumnTones: "Осінні відтінки",
    rainy: "Дощовий день",
    newYear: "Новорічна вечірка",
    valentine: "14 лютого",
  } as Record<string, string>,
  collectionKicker: "Добірка",
  collectionCount: (n: number) =>
    `${n} ${n === 1 ? "річ" : n >= 2 && n <= 4 ? "речі" : "речей"}, які вдягаються разом`,
  collectionOpen: "Переглянути добірку",
  /** A photo of the collection card: opens that thing's full card. */
  collectionOpenItem: (name: string, brand: string) =>
    `Відкрити картку: ${name}, ${brand}`,
  collectionPrice: (priceUah: number) =>
    `${priceUah.toLocaleString("uk-UA")} грн`,
  collectionRegion: "Добірка в стрічці",
  collectionLikeLabel: "Сподобалось: додати всі речі добірки у «Вподобане»",
  collectionSkipLabel: "Не сьогодні: пропустити добірку",
  collectionClose: "Закрити добірку",
  collectionAdded: (n: number) =>
    `Додано у «Вподобане»: ${n} ${n === 1 ? "річ" : n >= 2 && n <= 4 ? "речі" : "речей"}`,
};

/** The side menu of the buyer header (☰ left of the logo). */
export const sideMenuTexts = {
  open: "Меню",
  close: "Закрити меню",
  label: "Меню FULLA",
  navLabel: "Головне меню",
  logo: "FULLA — на головну",
  catalog: "Каталог",
  plusTitle: "FULLA+",
  plusBadge: "примірка",
  plusText: "Приміряй речі на собі й зберігай до 220 вподобань",
  plusActive: "FULLA+ · Активна",
  plusManage: "Керувати",
  guestText: "Увійди, щоб бачити підбірки «Для тебе», замовлення і бонуси",
  signIn: "Увійти",
  favorites: "Вподобане",
  cart: "Кошик",
  orders: "Мої замовлення",
  tracking: "Відстежити посилку",
  bonuses: "Бонусний рахунок",
  bonusAmount: "0 ₴",
  forYou: "Для тебе",
  withCount: (label: string, count: number) => `${label}: ${count}`,
  city: "Місто",
  changeCity: "Змінити місто",
  sell: "Продавати на FULLA",
  advertise: "Реклама на FULLA",
  infoTitle: "Інформація",
  appTitle: "Завантажуйте наш застосунок",
  appStore: "App Store",
  googlePlay: "Google Play",
  appSoon: "Скоро",
  appSoonLabel: (store: string) => `${store} — скоро`,
} as const;

/** The /info/:slug pages: placeholders until the real texts are written. */
export const INFO_SLUGS = [
  "contacts",
  "guarantees",
  "returns",
  "delivery",
  "bonuses",
  "gift-cards",
  "terms",
  "privacy",
  "tracking",
] as const;

export type InfoSlug = (typeof INFO_SLUGS)[number];

export const infoTexts = {
  inProgress: "Сторінка в розробці",
  contactsEmailLabel: "Пошта",
  contactsEmail: "hello@fulla.example",
  contactsPlace: "Київ, Україна",
  trackingLabel: "Номер ТТН",
  trackingSubmit: "Відстежити",
  trackingSoon: "Скоро тут буде статус посилки",
  bonusBalanceLabel: "Твій бонусний рахунок",
  bonusBalance: "0 ₴",
  pages: {
    contacts: {
      title: "Контакти",
      body: [
        "FULLA — каталог українських брендів одягу, де речі обирають свайпом. Напиши нам, якщо маєш питання, ідею чи хочеш розповісти про свій бренд.",
      ],
    },
    guarantees: {
      title: "Гарантії",
      body: [
        "На FULLA ми показуємо лише ті речі, які зараз є в наявності в магазинах брендів. Якщо річ або розмір закінчилися, вони зникають з каталогу й стрічки, тож ти не закохаєшся в те, чого вже не купиш.",
        "Речі українських брендів ми показуємо такими, якими їх описали самі бренди. Замовлення й оплата відбуваються на FULLA, а гроші надходять одразу бренду.",
        "Тут згодом буде докладно про те, як ми працюємо з брендами і що робити, якщо щось пішло не так.",
      ],
    },
    returns: {
      title: "Обмін і повернення",
      body: [
        "Повернути або обміняти річ, куплену на FULLA, можна протягом 14 днів після того, як ви отримали замовлення. Річ має бути без слідів носіння, з бирками й в оригінальному пакуванні.",
        "Обміняти можна на інший розмір або колір того самого товару, якщо він є в наявності: ціна та сама, без доплат.",
        "Хто оплачує доставку повернення, вирішує бренд, і ви бачите це ще до того, як надішлете заявку. Для браку чи не того товару додайте хоча б одне фото.",
        "Після погодження надішліть річ Новою поштою на адресу бренду й введіть номер ТТН. Коли бренд отримає річ, гроші за товар повернуться на картку; доставку замовлення не повертаємо. Якщо бренд відмовив або не відповідає 3 дні, заявку розгляне FULLA.",
      ],
    },
    delivery: {
      title: "Доставка і оплата",
      body: [
        "Речі надсилають самі бренди. Тут згодом будуть способи доставки, терміни й варіанти оплати.",
      ],
    },
    bonuses: {
      title: "Бонуси",
      body: [
        "Скоро за покупки й активність на FULLA можна буде отримувати бонуси і платити ними за наступні речі.",
      ],
    },
    "gift-cards": {
      title: "Подарункові сертифікати",
      body: [
        "Скоро тут можна буде купити сертифікат FULLA — подарунок, з яким людина сама обере річ від українського бренду.",
      ],
    },
    terms: {
      title: "Умови використання сайту",
      body: [
        "Тут буде текст умов користування FULLA. Поки він готується, звертайся до нас із будь-якими питаннями.",
      ],
    },
    privacy: {
      title: "Політика приватності",
      body: [
        "Тут буде політика приватності FULLA: які дані ми зберігаємо і навіщо. Поки вона готується, звертайся до нас із будь-якими питаннями.",
      ],
    },
    tracking: {
      title: "Відстежити посилку",
      body: ["Введи номер накладної — і скоро тут з'явиться, де твоя посилка."],
    },
  } satisfies Record<InfoSlug, { title: string; body: readonly string[] }>,
};

/** The «Інформація» links of the side menu, in their order (two columns). */
export const INFO_MENU_SLUGS: readonly InfoSlug[] = [
  "contacts",
  "guarantees",
  "returns",
  "delivery",
  "bonuses",
  "gift-cards",
  "terms",
  "privacy",
];

/** «Знижки й акції»: sale prices on cards, /sales, checkout discounts, price drops, bonuses. */
export const discountTexts = {
  /** The red badge in the photo's top left corner. */
  badge: (percent: number) => `−${percent}%`,
  badgeLabel: (percent: number) => `Знижка ${percent}%`,
  oldPriceLabel: "Стара ціна",
  newPriceLabel: "Ціна зі знижкою",
  /** «Акція до 15 грудня». */
  endsOn: (date: string) => `Акція до ${date}`,
  /** Month names in the genitive («15 грудня»), January first. */
  monthsGenitive: [
    "січня",
    "лютого",
    "березня",
    "квітня",
    "травня",
    "червня",
    "липня",
    "серпня",
    "вересня",
    "жовтня",
    "листопада",
    "грудня",
  ],
  /** /search: the sort and the filter. */
  sortDiscount: "Найбільша знижка",
  saleFilter: "Зі знижкою",
  /** /sales and the menus. */
  salesTitle: "Акції",
  salesPageTitle: "Акції — FULLA",
  salesEmpty: "Зараз акцій немає. Загляньте пізніше",
  menuSales: "Акції",
  /** The cart and the checkout summary. */
  itemsSum: "Товари",
  lucky: (percent: number) => `Щасливий свайп −${percent}%`,
  promo: (code: string, percent?: number) =>
    percent === undefined
      ? `Промокод ${code}`
      : `Промокод ${code} −${percent}%`,
  plus: (percent: number) => `FULLA+ −${percent}%`,
  bonus: "Бонуси",
  /** An amount taken off: «−240 грн». */
  minus: (amount: string) => `−${amount}`,
  promoLabel: "Промокод",
  promoApply: "Застосувати",
  promoApplying: "Перевіряємо…",
  promoRemove: (code: string) => `Прибрати промокод ${code}`,
  /** «Сканувати»: a QR code of a promo code or a certificate, by the camera. */
  promoScanLabel: "Сканувати QR-код промокоду або сертифіката",
  scanTitle: "Наведи камеру на QR-код",
  scanHint: "Промокод або сертифікат FULLA",
  scanStarting: "Вмикаємо камеру…",
  scanClose: "Закрити",
  scanInsecure: "Сканер працює лише на захищеному з'єднанні (https).",
  scanNoCamera: "Камеру не знайдено. Введи код вручну.",
  scanDenied:
    "Доступ до камери заборонено. Дозволь його в налаштуваннях браузера або введи код вручну.",
  scanFailed: "Не вдалося увімкнути камеру. Введи код вручну.",
  scanNotCode: "Цей QR-код не схожий на промокод. Спробуй інший.",
  scanCertificate:
    "Сертифікати поки в демо-режимі й не застосовуються до замовлення.",
  useBonuses: (available: number) =>
    `Списати бонуси (доступно ${available} грн)`,
  /** «Вподобане подешевшало»: read out as «Нова ціна 899 грн, була 999 грн». */
  droppedNewLabel: "Нова ціна",
  droppedWasLabel: ", була",
  favoritesDropped: "Вподобане: є речі, що подешевшали",
  /** «Щасливий свайп» over the card in the feed. */
  luckyBanner: (percent: number) =>
    `🍀 Щасливий свайп! Ще −${percent}% лише для тебе`,
  luckyTimerLabel: "Пропозиція діє ще",
  /** FULLA+ (/plus and the side drawer). */
  plusDiscount: "−5% на всі замовлення",
  /** The side drawer's «Бонусний рахунок». */
  bonusBalance: (amount: number) => `${amount} ₴`,
  /** /info/bonuses. */
  bonusesBalance: "На рахунку",
  bonusesHistory: "Історія",
  bonusesHistoryEmpty:
    "Поки що бонусів немає. Вони з'являться після доставки першого замовлення",
  bonusReasons: {
    CASHBACK: "Кешбек",
    SPENT: "Оплата замовлення",
    REFUND: "Повернення",
  },
  bonusOrder: (orderNumber: string) => `Замовлення № ${orderNumber}`,
  bonusAmount: (amount: number, spent: boolean) =>
    `${spent ? "−" : "+"}${amount} ₴`,
  bonusesLoading: "Завантажуємо бонусний рахунок…",
  bonusesError: "Не вдалося завантажити бонусний рахунок. Спробуйте пізніше",
  bonusesRules: [
    "За кожне замовлення на FULLA повертаємо 3% його суми бонусами — після того, як посилку доставлено.",
    "1 бонус = 1 гривня. Бонусами можна оплатити до 30% наступного замовлення.",
  ],
  /** The brand's card form (cabinet). */
  formOldPrice: "Стара ціна в грн (необов'язково)",
  formOldPriceHint: "Для акції: ціна до знижки, більша за ціну",
  formSaleEnds: "Акція до (необов'язково)",
  bonusesSignIn: "Увійти",
  bonusesSignInText: "Увійди, щоб бачити свій бонусний рахунок і історію",
} as const;

/** «Тема сайту» (shared/theme/ThemeSwitcher): the side menu (☰) and /account. */
export const themeTexts = {
  settingsTitle: "Налаштування",
  title: "Тема сайту",
  choices: {
    // "auto" keeps its value in the API and localStorage: always the light theme.
    auto: "Світла",
    dark: "Темна",
    eye: "Для очей",
  },
} as const;

/** Texts that used to be written inline in pages: loading, 404, the start page, the carousel. */
export const commonTexts = {
  loading: "Завантаження…",
  notFoundTitle: "Сторінку не знайдено",
  toHome: "На головну",
  startTitle: "Головна",
  carousel: "карусель",
  slide: "слайд",
  /** A Nova Poshta city's region in the city list: «Київська обл.». */
  region: (area: string) => `${area} обл.`,
} as const;

/** The brand cabinet's forms and lists: product form, product list, profile, logo, login. */
export const brandCabinetTexts = {
  photoUnavailable: "Фото недоступне",
  photoColumn: "Фото",
  productColumn: "Товар",
  profileTitle: "Профіль бренду",
  brandName: "Назва бренду",
  website: "Сайт бренду",
  saving: "Зберігаємо…",
  saveProfile: "Зберегти профіль",
  profileSaved: "Профіль збережено",
  logo: "Логотип",
  logoAlt: "Логотип бренду",
  logoNone: "Немає",
  logoUpload: "Завантажити",
  logoReplace: "Замінити",
  removeLogo: "Прибрати логотип",
  logoHint:
    "PNG, JPG або WEBP до 5 МБ. Показується на плитці бренду в каталозі.",
  newProduct: "Новий товар",
  saveDraft: "Зберегти чернетку",
  backToList: "До списку товарів",
  productName: "Назва товару",
  price: "Ціна в грн",
  photo: "Фотографія товару",
  photoFileHint: "Файл PNG, JPG або WEBP до 5 МБ",
  photoUrlHint: "або URL зображення, що починається з https://",
  productUrl: "Посилання на товар на сайті бренду (URL)",
  checkLink: "Перевірити посилання",
  fillProfile: "Заповнити профіль бренду",
  password: "Пароль",
  login: "Увійти",
  loggingIn: "Входимо…",
} as const;

/** «Оплата» of the brand cabinet (ADR-0033): the brand's own LiqPay keys, sandbox and COD. */
export const paymentSettingsTexts = {
  navLabel: "Оплата",
  title: "Оплата",
  lead: "Гроші за ваші замовлення на FULLA надходять напряму на ваш рахунок LiqPay. FULLA не тримає ваші кошти й поки не бере комісії.",
  notReady:
    "Поки оплату не налаштовано, ваші товари не можна купити на FULLA: покупці бачать «Бренд ще не налаштував оплату».",
  publicKey: "Публічний ключ (public_key)",
  privateKey: "Приватний ключ (private_key)",
  privateKeyHint:
    "Зберігається лише в зашифрованому вигляді й більше ніколи не показується повністю.",
  privateKeySaved: (mask: string) =>
    `Збережено: ${mask}. Залиште поле порожнім, щоб не змінювати ключ.`,
  showKey: "Показати",
  hideKey: "Сховати",
  sandbox: "Тестовий режим (sandbox)",
  sandboxHint:
    "Оплати тестовими картками LiqPay, гроші не списуються. Вимкніть, коли будете готові приймати справжні оплати.",
  cod: "Приймати накладений платіж",
  codHint:
    "Покупець платить при отриманні у Новій Пошті; гроші вам переказує перевізник.",
  save: "Зберегти",
  saving: "Зберігаємо…",
  saved: "Налаштування збережено",
  verify: "Перевірити ключі",
  verifying: "Перевіряємо…",
  verifyFirst: "Спершу збережіть ключі",
  statusLabel: "Статус",
  status: {
    NOT_CONFIGURED: "Не налаштовано",
    NOT_VERIFIED: "Ключі не перевірено",
    VERIFIED: "Перевірено",
    ERROR: "Помилка: LiqPay не прийняв ключі",
  },
  verifiedAt: (date: string) => `Перевірено ${date}`,
  methodsTitle: "Що зараз можуть обрати покупці",
  methodCard: "Оплата карткою",
  methodCod: "Накладений платіж",
  methodOn: "так",
  methodOff: "ні",
  devFake:
    "Локальна розробка: працює тестова оплата FULLA, тож картки приймаються і без ключів.",
  howTitle: "Де взяти ключі LiqPay",
  howSteps: [
    "Увійдіть у кабінет LiqPay (liqpay.ua) і відкрийте свій магазин.",
    "Відкрийте налаштування магазину, розділ «API» (ключі доступу).",
    "Скопіюйте публічний і приватний ключі. Для перевірки без справжніх грошей візьміть тестові ключі (починаються з «sandbox_») і ввімкніть «Тестовий режим».",
    "Вставте ключі сюди, натисніть «Зберегти», потім «Перевірити ключі».",
  ],
  howNote:
    "Не передавайте приватний ключ нікому. FULLA використовує його лише для підпису ваших оплат і перевірки відповідей LiqPay.",
  refundsNote:
    "Повернення коштів покупцю ви робите у своєму кабінеті LiqPay; FULLA побачить його й поверне товар на склад.",
  loading: "Завантаження…",
} as const;

/** «Статистика» of the brand cabinet (ADR-0033): per month; the commission is a placeholder. */
export const brandStatsTexts = {
  navLabel: "Статистика",
  title: "Статистика",
  lead: "Замовлення, оплати й інтерес покупців до вашого бренду на FULLA за останні 12 місяців.",
  month: "Місяць",
  orders: "Замовлень",
  paid: "Оплачено",
  delivered: "Доставлено",
  paidSum: "Сума оплат",
  clicks: "Переходи",
  likes: "Лайки",
  total: "Разом",
  empty:
    "Даних ще немає. Вони зʼявляться після перших замовлень, переходів і лайків.",
  note: "Оплачено — оплата карткою або накладений платіж після доставки. Переходи — натискання на ваш бренд і «Перейти на сайт бренду». Лайки — свайпи праворуч і «Подобається».",
  commissionTitle: "Комісія FULLA",
  commissionFree:
    "Зараз розміщення й продажі на FULLA безкоштовні: комісія не нараховується.",
  commissionFreeUntil: (date: string) => `Безкоштовно до ${date}.`,
  commissionRate: (rate: string) =>
    `Запланована ставка після безкоштовного періоду: ${rate}%.`,
  commissionNotice: "Про зміну умов повідомимо щонайменше за 30 днів.",
  commissionCharged: "Нараховано комісії",
  loading: "Завантаження…",
} as const;

/** /terms, the part for brands (ADR-0033): a draft. */
export const brandTermsTexts = {
  title: "Умови для брендів",
  free: (date: string | null) =>
    date === null
      ? "Розміщення і продажі на FULLA зараз безкоштовні."
      : `Розміщення і продажі на FULLA безкоштовні до ${date}.`,
  notice: "Про зміну умов повідомимо щонайменше за 30 днів.",
  money:
    "Оплата за ваші замовлення надходить напряму на ваш рахунок LiqPay; FULLA не тримає ваші кошти. Повернення коштів покупцям ви робите у своєму кабінеті LiqPay.",
  discounts:
    "Знижки за рахунок FULLA (промокоди, бонуси, «Щасливий свайп», знижка FULLA+) зараз не діють. Ваші власні знижки на товари працюють.",
} as const;

/** /terms: the sections of the purchase terms (a template that needs a lawyer). */
export const termsPageTexts = {
  sections: [
    {
      title: "1. Хто продає",
      body: "Продавцем кожного товару є бренд, зазначений у картці товару. FULLA — платформа, що приймає замовлення й передає їх брендам; оплата карткою надходить напряму бренду-продавцю. [Реквізити оператора платформи (юридична особа / ФОП, код, адреса) — заповнити після реєстрації.]",
    },
    {
      title: "2. Замовлення",
      body: "Замовлення може містити товари кількох брендів; кожен бренд підтверджує й надсилає свою частину окремою посилкою. Товари «під замовлення» бренд підтверджує вручну; якщо товару немає, бренд скасовує свою частину, а оплачені кошти повертаються.",
    },
    {
      title: "3. Оплата",
      body: "Карткою онлайн через платіжний сервіс бренду LiqPay (дані картки FULLA не отримує й не зберігає) або накладеним платежем при отриманні, якщо бренд його приймає. Товари кількох брендів оплачуються окремо — кожен бренд отримує оплату за свою частину. Під час онлайн-оплати товари резервуються на 15 хвилин. [Фіскальні чеки (ПРРО) — визначити з бухгалтером.]",
    },
    {
      title: "4. Доставка",
      body: "Новою Поштою у відділення, поштомат або курʼєром. Вартість доставки — за тарифами перевізника, сплачує отримувач.",
    },
    {
      title: "5. Повернення й обмін",
      body: "[Умови повернення відповідно до Закону України «Про захист прав споживачів» — 14 днів, порядок і хто сплачує доставку — узгодити з брендами й юристом.]",
    },
    {
      title: "6. Персональні дані",
      body: "Імʼя, телефон, email і адреса доставки потрібні, щоб виконати замовлення, і передаються лише бренду-продавцю та перевізнику. [Політика конфіденційності — окремий документ.]",
    },
  ],
} as const;

/** Product reviews on the card's back, «Усі відгуки» and the review form (shared/reviews). */
export const reviewTexts = {
  sectionTitle: (count: number) => `Відгуки · ${count}`,
  /** «★ 4.6 · 12» on the card's front, read out in full. */
  badgeLabel: (average: string, count: number) =>
    `Оцінка ${average} з 5, ${count} ${pluralUk(count, ["відгук", "відгуки", "відгуків"])}`,
  /** Stars of an average (5 stars, the last one partly filled), read out: «Оцінка 4,3 з 5». */
  averageStarsLabel: (average: number) =>
    `Оцінка ${average.toFixed(1).replace(".", ",")} з 5`,
  starsLabel: (rating: number) => `${rating} з 5`,
  fits: {
    TRUE_TO_SIZE: "В розмір",
    RUNS_SMALL: "Маломірить",
    RUNS_LARGE: "Великомірить",
  },
  fitChip: (label: string, count: number) => `${label} · ${count}`,
  fitSummaryLabel: "Як сідає розмір",
  size: (label: string) => `Розмір: ${label}`,
  /** A review tied to a received order line (an olive tick before it). */
  verified: "Покупка підтверджена",
  anonymous: "Покупець",
  readMore: "Читати далі",
  readLess: "Згорнути",
  brandReply: (brand: string) => `${brand}:`,
  brandFallback: "Бренд",
  all: "Усі відгуки →",
  write: "Залишити відгук",
  editMine: "Редагувати мій відгук",
  empty: "Поки що немає відгуків. Відгук можуть залишити ті, хто купив цю річ.",
  loading: "Завантажуємо відгуки…",
  loadError: "Не вдалося завантажити відгуки",
  retry: "Спробувати ще раз",
  allTitle: "Відгуки",
  sortLabel: "Сортування",
  sorts: { new: "Нові", best: "Спершу кращі", worst: "Спершу гірші" },
  more: "Показати ще",
  close: "Закрити",
  formTitle: "Ваш відгук",
  editTitle: "Мій відгук",
  ratingLabel: "Оцінка",
  /** A star of the form's radiogroup «Оцінка»: «3 з 5». */
  ratingStar: (rating: number) => `${rating} з 5`,
  sizeLabel: "Розмір",
  sizeNone: "Не вказувати",
  fitLabel: "Розмір підійшов?",
  optional: "необов'язково",
  /** The form's answers to «Розмір підійшов?», in this order. */
  fitAnswers: {
    RUNS_SMALL: "Маломірить",
    TRUE_TO_SIZE: "Точно",
    RUNS_LARGE: "Великомірить",
  },
  /** The purchased size in the form (read-only). */
  purchasedSize: (label: string) => `Ви купили розмір ${label}`,
  /* «Мої замовлення»: the received lines and their reviews. */
  orderReviewsLabel: "Відгуки на отримані речі",
  leave: "Залишити відгук",
  yours: "Ваш відгук",
  change: "Змінити",
  changeOf: (name: string) => `Змінити відгук на «${name}»`,
  leaveFor: (name: string) => `Залишити відгук на «${name}»`,
  promptText: "Оціни нещодавні покупки — це допоможе іншим з розміром",
  promptCount: (count: number) =>
    `${count} ${pluralUk(count, ["річ чекає", "речі чекають", "речей чекають"])} на оцінку`,
  promptLink: "Оцінити",
  textLabel: "Відгук",
  textPlaceholder: "Що сподобалось, як сидить, якість тканини…",
  counter: (length: number, max: number) => `${length}/${max}`,
  submit: "Надіслати",
  sending: "Надсилаємо…",
  delete: "Видалити",
  deleteConfirm: "Точно видалити?",
  deleting: "Видаляємо…",
  thanks: "Дякуємо за відгук!",
  deleted: "Відгук видалено",
  ratingRequired: "Оберіть оцінку від 1 до 5",
  textRequired: "Напишіть кілька слів про річ",
  textTooLong: (max: number) => `Не більше ${max} символів`,
  tooMany: "Забагато відгуків за годину. Спробуйте трохи пізніше",
} as const;

/** «Відгуки» of the brand cabinet (/brand/reviews) and the rating on a product's page. */
export const cabinetReviewTexts = {
  nav: "Відгуки",
  navNew: (count: number) =>
    `${count} ${pluralUk(count, ["новий", "нові", "нових"])}`,
  title: "Відгуки",
  tileAverage: "Середня оцінка",
  tileNew: "Нових",
  tileUnanswered: "Без відповіді",
  noAverage: "—",
  filtersLabel: "Фільтр відгуків",
  filters: {
    all: "Усі",
    new: "Нові",
    unanswered: "Без відповіді",
    low: "1–3 ★",
  },
  productLabel: "Товар",
  allProducts: "Усі товари",
  newBadge: "нове",
  replyLabel: "Відповідь бренду",
  replyPlaceholder: "Відповісти…",
  send: "Надіслати",
  sending: "Надсилаємо…",
  yourReply: "Ваша відповідь",
  edit: "Редагувати",
  remove: "Прибрати",
  cancel: "Скасувати",
  actions: "Дії з відгуком",
  report: "Поскаржитися",
  reportTitle: "Поскаржитися на відгук?",
  reportText: "Відгук зникне з картки товару для всіх покупців.",
  reportConfirm: "Поскаржитися",
  reported: "Відгук приховано",
  empty: "Тут з'являтимуться відгуки покупців про ваші товари.",
  emptyFilter: "Немає відгуків за цим фільтром.",
  insightsTitle: "Підказки",
  insight: (name: string, fit: "RUNS_SMALL" | "RUNS_LARGE", percent: number) =>
    fit === "RUNS_SMALL"
      ? `${name}: ${percent}% покупців кажуть «маломірить» — варто додати в опис «беріть на розмір більше»`
      : `${name}: ${percent}% покупців кажуть «великомірить» — варто додати в опис «беріть на розмір менше»`,
  more: "Показати ще",
  loading: "Завантажуємо відгуки…",
  loadError: "Не вдалося завантажити відгуки",
  justNow: "щойно",
  minutesAgo: (n: number) => `${n} хв тому`,
  hoursAgo: (n: number) => `${n} год тому`,
  daysAgo: (n: number) => `${n} ${pluralUk(n, ["день", "дні", "днів"])} тому`,
  productRating: (average: string, count: number) =>
    `★ ${average} · ${count} ${pluralUk(count, ["відгук", "відгуки", "відгуків"])}`,
  productNoReviews: "Відгуків ще немає",
} as const;

/** «Пошук голосом» (🎤) in the header search. */
export const voiceSearchTexts = {
  start: "Пошук голосом",
  stop: "Зупинити запис",
  listeningPlaceholder: "Говоріть…",
  notAllowed: "Дозволь доступ до мікрофона в браузері",
  noSpeech: "Нічого не почули, спробуй ще раз",
  failed: "Не вдалося розпізнати голос",
} as const;

/** The row of filter chips over a page's content (shared/FiltersBar). */
export const filtersBarTexts = {
  /** The row's name for screen readers. */
  label: "Швидкі фільтри",
  filters: "Фільтри",
  /** «Фільтри · 3»: the number of active filters (no number while there are none). */
  filtersCount: (count: number) => `Фільтри · ${count}`,
  activeFilters: (count: number) => `активних фільтрів: ${count}`,
} as const;

/* ---------- «Запитати бренд» (ADR-0035) ---------- */

export const questionTexts = {
  /** The link on the open card's back, beside the sizes (questions are private: buyer ↔ brand). */
  ask: "Написати бренду",
  /** The guest's dialog: asking needs an account, browsing doesn't (BR-03). */
  loginTitle: "Увійдіть, щоб запитати",
  loginText:
    "Питання бачить лише бренд, а відповідь прийде в «Мої питання». Дивитися й купувати можна без входу.",
  loginCta: "Увійти",
  registerCta: "Зареєструватися",
  cancel: "Скасувати",
  close: "Закрити",
  chatTitle: "Чат з брендом",
  /** The card's chat before the first message. */
  chatEmpty: "Напишіть бренду — відповідь з'явиться тут і в «Мої питання»",
  chatClosedNote:
    "Бренд закрив це питання. Щоб поставити нове, відкрийте чат ще раз.",
  topicLabel: "Тема питання",
  topics: {
    SIZE: "Розмір і заміри",
    MATERIAL: "Склад і догляд",
    STOCK: "Наявність",
    DELIVERY: "Доставка",
    OTHER: "Інше",
  },
  textRequired: "Напишіть питання — до 1000 символів.",
  tooMany: "Забагато питань за годину. Спробуйте трохи пізніше.",
  buyer: "Покупець",
  brandAnswer: "Відповідь бренду",
  /** «Мої питання». */
  myTitle: "Мої питання",
  menu: "Мої питання",
  newAnswers: (count: number) =>
    `${count} ${pluralUk(count, ["нова відповідь", "нові відповіді", "нових відповідей"])}`,
  empty:
    "Питань ще немає. Запитайте бренд на картці товару — відповідь з'явиться тут.",
  toCatalog: "До каталогу",
  statuses: {
    OPEN: "Чекаємо на відповідь бренду",
    ANSWERED: "Є відповідь",
    CLOSED: "Закрито",
  },
  newAnswer: "Нова відповідь",
  back: "Усі питання",
  threadLabel: "Листування з брендом",
  write: "Написати…",
  writeLabel: "Повідомлення",
  sendMessage: "Надіслати",
  closedNote:
    "Бренд закрив це питання. Нове питання можна поставити на картці товару.",
  hiddenMessage: "Повідомлення приховано модератором",
  report: "Поскаржитися",
  reportConfirm: "Надіслати скаргу?",
  reported: "Скаргу надіслано",
  you: "Ви",
  notFound: "Питання не знайдено.",
  loading: "Завантаження…",
} as const;

export const brandQuestionTexts = {
  nav: "Питання покупців",
  navNew: (count: number) =>
    `${count} ${pluralUk(count, ["питання без відповіді", "питання без відповіді", "питань без відповіді"])}`,
  title: "Питання покупців",
  tabsLabel: "Питання за станом",
  tabs: { NEW: "Без відповіді", ANSWERED: "Відповіли", CLOSED: "Закриті" },
  tabCount: (label: string, count: number) => `${label} · ${count}`,
  empty: {
    NEW: "Питань без відповіді немає.",
    ANSWERED: "Тут будуть питання, на які ви відповіли.",
    CLOSED: "Закритих питань немає.",
  },
  overdue: "Понад 24 год без відповіді",
  overdueSummary: (count: number) =>
    `${count} ${pluralUk(count, ["питання чекає", "питання чекають", "питань чекають"])} відповіді понад 24 години`,
  /** The mark of a thread the brand has answered (the list and the thread). */
  answered: "Відповіли",
  /** The chat's send button in the cabinet. */
  reply: "Відповісти",
  /** Questions are private: only the buyer who asked sees the answer. */
  privateNote:
    "Питання бачите лише ви й покупець — на сторінці товару їх немає.",
  close: "Закрити",
  closeHint: "Покупець більше не зможе дописати в це питання.",
  write: "Написати відповідь…",
  choose: "Оберіть питання зі списку.",
  closed: "Питання закрито.",
  back: "До списку",
} as const;

export const adminQuestionTexts = {
  nav: "Скарги на питання",
  title: "Скарги на питання",
  tabs: { OPEN: "Нові", RESOLVED: "Розглянуті" },
  empty: "Скарг немає.",
  reporter: { BUYER: "Скаржиться покупець", BRAND: "Скаржиться бренд" },
  author: { BUYER: "Повідомлення покупця", BRAND: "Повідомлення бренду" },
  reason: (reason: string) => `Причина: ${reason}`,
  count: (count: number) => `Скарг на це повідомлення: ${count}`,
  product: (name: string, brand: string) => `${name} · ${brand}`,
  hide: "Приховати повідомлення",
  dismiss: "Відхилити скаргу",
  resolutions: {
    DISMISSED: "Скаргу відхилено",
    HIDDEN: "Повідомлення приховано",
  },
  hiddenNote:
    "Приховано — покупець і бренд бачать «Повідомлення приховано модератором».",
} as const;

/** «Новинки» (ADR-0036): the page of ?new=true, the swipe feed's hint and the cabinet badge. */
export const newArrivalsTexts = {
  title: "Новинки",
  /** Under the title: the server's window (14 days, or 30 while fewer than 12 are new). */
  subtitle: (days: number) =>
    days >= 30
      ? "Речі, що з'явились на FULLA за останній місяць · оновлюється щодня"
      : `Речі, що з'явились на FULLA за останні ${days} ${pluralUk(days, ["день", "дні", "днів"])} · оновлюється щодня`,
  groups: {
    thisWeek: "Цього тижня",
    lastWeek: "Минулого тижня",
    earlier: "Раніше цього місяця",
  },
  empty: "Поки що нових речей немає. Зазирни трохи згодом.",
  emptyLink: "Перейти в каталог",
  listLabel: "Новинки",
  /** The brand cabinet, next to a card that is new: «Новинка до 24.01». */
  badgeUntil: (date: string) => `Новинка до ${date}`,
  badgeHint: (days: number) =>
    `Річ показується в «Новинках» ${days} ${pluralUk(days, ["день", "дні", "днів"])} від першої публікації. Повторна публікація цього не змінює.`,
} as const;

/** «Образи» (/looks, ADR-0031 п. 8): every look of these 3 days, in the rotation's order. */
/** «Одяг на подію» (/events, /events/:event); what goes into an event: features/events/eventRules.ts. */
export const eventsTexts = {
  menu: "Одяг на подію",
  title: "Куди збираєшся?",
  subtitle: "Обери подію, а речі від українських брендів ми вже зібрали.",
  summary: (items: number, price: string) =>
    `${items} ${pluralUk(items, ["річ", "речі", "речей"])}, від ${price}`,
  open: "Обрати вбрання",
  openLabel: (name: string) => `${name}: обрати вбрання`,
  all: "Усі події",
  switchLabel: "Події",
  sectionsLabel: "Для кого",
  sections: { all: "Усе", women: "Жіноче", men: "Чоловіче" },
  events: {
    wedding: {
      name: "Весілля",
      lead: "Вбрання для гостей: сукні, костюми й чоловічий одяг.",
      tip: "Білих суконь тут немає: цей колір залишаємо нареченій.",
    },
    newYear: {
      name: "Новий рік",
      lead: "Блиск, оксамит і сукні, у яких хочеться зустріти північ.",
      tip: "Обери одну яскраву річ, а решту залиш спокійною.",
    },
    birthday: {
      name: "День народження",
      lead: "Для свого свята і для чужого.",
      tip: "Ідеш у гості? Запитай про дрес-код наперед.",
    },
    travel: {
      name: "Подорож",
      lead: "Зручні шари для дороги, міста й мінливої погоди.",
      tip: "Бери речі схожих відтінків: з них легше скласти кілька образів.",
    },
    vacation: {
      name: "Відпустка",
      lead: "Легкі сукні, шорти й льон для моря та спеки.",
      tip: "Льон мнеться, зате в ньому не спекотно.",
    },
    graduation: {
      name: "Випускний",
      lead: "Вечірні сукні й костюми для головного вечора.",
      tip: "Замовляй завчасно, щоб устигнути підігнати по фігурі.",
    },
    interview: {
      name: "Співбесіда",
      lead: "Жакети, сорочки й прямі штани без зайвого.",
      tip: "Приміряй усе разом напередодні й перевір, чи зручно сидіти.",
    },
  },
  groups: {
    dresses: "Сукні",
    suits: "Костюми",
    shirts: "Сорочки й блузи",
    jackets: "Жакети й жилети",
    shine: "Блиск і оксамит",
    tops: "Топи й футболки",
    skirts: "Спідниці",
    cozy: "Светри й худі",
    trousers: "Штани",
    outer: "Верхній одяг",
    linen: "Льон і пляж",
    shorts: "Шорти",
    menJackets: "Чоловічі піджаки",
    menShirts: "Чоловічі сорочки й вишиванки",
    menTrousers: "Чоловічі штани",
  },
  /** «Що шукаєш» and «Кольорова гама» (EventFilters; the shades: eventShades.ts). */
  filtersLabel: "Підібрати вбрання",
  whatTitle: "Що шукаєш?",
  paletteTitle: "Кольорова гама",
  paletteHint: "Є дрес-код за кольором? Обери гаму, а потім свій відтінок.",
  shadesLabel: "Відтінки",
  allShades: "Усі відтінки",
  removeShade: "Прибрати відтінок",
  addShade: "Повернути відтінок",
  families: {
    light: "Білий і молочний",
    pink: "Пудра й рожевий",
    wine: "Вино й червоний",
    caramel: "Беж і шоколад",
    sun: "Сонце й теракота",
    green: "Зелень",
    sea: "Небо й море",
    violet: "Лаванда",
    night: "Сірий і чорний",
  },
  shades: {
    white: "Білий",
    milky: "Молочний",
    powder: "Пудровий",
    dustyRose: "Пильна троянда",
    pink: "Рожевий",
    fuchsia: "Фуксія",
    red: "Червоний",
    marsala: "Марсала",
    burgundy: "Бордовий",
    beige: "Бежевий",
    camel: "Кемел",
    mocha: "Мокко",
    brown: "Коричневий",
    chocolate: "Шоколадний",
    butter: "Вершкове масло",
    yellow: "Жовтий",
    mustard: "Гірчичний",
    peach: "Персик і помаранч",
    terracotta: "Теракотовий",
    mint: "М'ятний",
    olive: "Оливковий",
    khaki: "Хакі",
    green: "Зелений",
    emerald: "Смарагдовий",
    lightBlue: "Блакитний",
    turquoise: "Бірюзовий",
    blue: "Синій",
    electric: "Електрик",
    navy: "Темно-синій",
    lavender: "Лавандовий",
    purple: "Фіолетовий",
    plum: "Сливовий",
    metallic: "Срібло й золото",
    gray: "Сірий",
    graphite: "Графітовий",
    black: "Чорний",
  },
  emptyFilter: "У цій гамі зараз нічого немає.",
  reset: "Скинути вибір",
  outfit: "Готовий образ:",
  nextOutfit: "Інший образ",
  thingLabel: (name: string, price: string) => `${name}, ${price}`,
  more: "Показати ще",
  moreLabel: (group: string) => `${group}: показати ще`,
  loading: "Збираємо речі…",
  error: "Не вдалося завантажити речі",
  retry: "Спробувати ще раз",
  empty: "Зараз для цього замало речей у каталозі.",
  emptyLink: "Перейти в каталог",
} as const;

export const looksTexts = {
  title: "Образи",
  subtitle: "Добірки речей, які вдягаються разом · оновлюються кожні 3 дні",
  count: (items: number, brands: number) =>
    `${items} ${pluralUk(items, ["річ", "речі", "речей"])} від ${brands} ${pluralUk(brands, ["бренду", "брендів", "брендів"])}`,
  swipe: "Свайпати образ",
  swipeLabel: (title: string) => `${title}: свайпати образ`,
  empty: "Зараз образів немає: у каталозі замало речей для них.",
  emptyLink: "Перейти в каталог",
  loading: "Збираємо образи…",
  error: "Не вдалося завантажити образи",
  retry: "Спробувати ще раз",
} as const;

/**
 * Brand rewards (ADR-0037): «Бренд тижня», the badges and the levels — on the home page, the
 * brand pages and tiles, the product cards, the brand cabinet («Нагороди», «Як це працює») and
 * the administrator's «Нагороди». The numbers in the rules are RewardRules' (the server's).
 */
export const rewardsTexts = {
  brandOfWeek: "Бренд тижня",
  brandOfWeekHint:
    "Бренд із найбільшою кількістю виконаних замовлень за минулий тиждень",
  viewBrand: "Дивитись бренд",
  brandOfWeekLogo: (name: string) => `Логотип ${name}`,
  badges: {
    BUYERS_FAVORITE: "Улюблений бренд покупців",
    FAST_SHIPPING: "Швидка відправка",
    FAST_REPLIES: "Швидко відповідає",
    FEW_RETURNS: "Мало повернень",
  },
  /** Short labels for the small chips (product cards). */
  badgesShort: {
    BUYERS_FAVORITE: "Улюблений",
    FAST_SHIPPING: "Швидка відправка",
    FAST_REPLIES: "Швидко відповідає",
    FEW_RETURNS: "Мало повернень",
  },
  badgeHints: {
    BUYERS_FAVORITE:
      "Щонайменше 10 відгуків від тих, хто справді купив, і середня оцінка від 4,5",
    FAST_SHIPPING:
      "Щонайменше 90 % замовлень за останні 30 днів відправлено протягом 2 днів",
    FAST_REPLIES:
      "На питання покупців відповідає в середньому швидше, ніж за добу",
    FEW_RETURNS: "Повертають менше ніж 5 % речей, проданих за останні 90 днів",
  },
  tiers: { NEW: "Новий", SILVER: "Срібний", GOLD: "Золотий" },
  tierBadge: { SILVER: "Срібний бренд", GOLD: "Золотий бренд" },
  tierHints: {
    SILVER: "20+ виконаних замовлень за останні 90 днів",
    GOLD: "100+ виконаних замовлень за 90 днів і середня оцінка від 4,3",
  },
  /** The «?» of a chip: its name, and what it is for. */
  infoLabel: (name: string) => `${name}: за що відзнака`,
  brandBadgesLabel: "Відзнаки бренду",

  // ---- the brand cabinet: /brand/rewards ----
  nav: "Нагороди",
  title: "Нагороди",
  intro:
    "Продавайте через FULLA, відправляйте швидко й відповідайте покупцям — і бренд отримує відзнаки та більше показів у стрічці.",
  howLink: "Як це працює",
  loading: "Завантаження…",
  level: "Ваш рівень",
  boost: (boost: string) => `Покази у стрічці ×${boost}`,
  newBrandUntil: (date: string) =>
    `Новий бренд: додаткові покази у стрічці до ${date}`,
  nextLevel: (tier: string) => `До рівня «${tier}»`,
  topLevel: "Найвищий рівень — так тримати!",
  ratingNeeded: (rating: string) => `і середня оцінка від ${rating}`,
  currentRating: (rating: string) => `зараз ${rating}`,
  noRating: "ще немає відгуків",
  badgesTitle: "Відзнаки",
  earned: "Отримано",
  revoked: (date: string) => `Знято адміністратором до ${date}`,
  weekTitle: "Бренд тижня",
  weekCurrent: "Цього тижня ви — Бренд тижня! Ваш бренд перший на головній.",
  weekNotEligible:
    "Цього тижня бренд не бере участі: Бренд тижня не може перемогти двічі поспіль.",
  weekLead: "Зараз ви лідер тижня",
  weekEnds: (date: string) => `Тиждень закінчується ${date}`,
  weekProgress: (orders: number, items: number) =>
    `Цього тижня: ${orders} ${pluralUk(orders, ["замовлення", "замовлення", "замовлень"])}, ${items} ${pluralUk(items, ["річ", "речі", "речей"])}`,
  historyTitle: "Історія",
  historyEmpty: "Бренд ще не був Брендом тижня.",
  historyItem: (range: string) => `Бренд тижня ${range}`,
  historyRevoked: "знято",
  soon: "Знижка на комісію для Золотих брендів — скоро.",
  /** «ще 4 продажі», «ще 3 відгуки» … */
  more: {
    orders: (n: number) =>
      `ще ${n} ${pluralUk(n, ["продаж", "продажі", "продажів"])}`,
    reviews: (n: number) =>
      `ще ${n} ${pluralUk(n, ["відгук", "відгуки", "відгуків"])}`,
    fiveStarReviews: (n: number) =>
      `ще ${n} ${pluralUk(n, ["відгук", "відгуки", "відгуків"])} на 5 зірок`,
    fastOrders: (n: number) =>
      `ще ${n} ${pluralUk(n, ["замовлення", "замовлення", "замовлень"])}, відправлених за 2 дні`,
    questions: (n: number) =>
      `ще ${n} ${pluralUk(n, ["питання", "питання", "питань"])} від покупців`,
    items: (n: number) =>
      `ще ${n} ${pluralUk(n, ["річ", "речі", "речей"])} без повернення`,
    weekOrders: (n: number) =>
      `ще ${n} ${pluralUk(n, ["продаж", "продажі", "продажів"])}, щоб обійти лідера`,
    weekItems: (n: number) =>
      `ще ${n} ${pluralUk(n, ["річ", "речі", "речей"])} у замовленнях (мінімум 5)`,
    replyFaster: "відповідайте швидше: медіана має бути менше доби",
  },
  progressLabel: (name: string, value: number, target: number) =>
    `${name}: ${value} з ${target}`,

  // ---- /brand/rewards/how ----
  howTitle: "Як це працює",
  backToRewards: "← До нагород",
  howIntro:
    "Усе рахується автоматично з даних FULLA, раз на добу. Правила однакові для всіх брендів.",
  howCountsTitle: "Що рахується",
  howCounts: [
    "Виконане замовлення — доставлене й оплачене (карткою або при отриманні), без повернення.",
    "Скасовані, неоплачені й повернуті замовлення не рахуються; обмін рахується.",
    "Замовлення бренду в самого себе не рахуються.",
    "Підтверджений відгук — від покупця, який справді купив цей товар.",
  ],
  howWeekTitle: "Бренд тижня",
  howWeek: [
    "Щопонеділка о 00:00 (Київ) перемагає бренд із найбільшою кількістю виконаних замовлень за минулий тиждень — щонайменше 5 речей.",
    "За рівності — більша сума, потім більше підтверджених відгуків.",
    "5 днів бренд — перший слайд головної сторінки.",
    "Двічі поспіль перемогти не можна.",
  ],
  howBadgesTitle: "Відзнаки",
  howLevelsTitle: "Рівні",
  howLevels: [
    "Новий — від початку.",
    "Срібний — 20+ виконаних замовлень за 90 днів; покази у стрічці ×1,1.",
    "Золотий — 100+ виконаних замовлень за 90 днів і середня оцінка від 4,3; покази ×1,2.",
    "Новий бренд перші 14 днів після першої публікації отримує ще ×1,3.",
  ],
  howFeed:
    "Підняття у стрічці м'яке: воно лише трохи частіше показує ваші товари і ніколи не переважує вподобання покупця.",
  howRemovalTitle: "Зняття відзнак",
  howRemoval:
    "Адміністратор може зняти відзнаку, рівень або Бренд тижня з поясненням причини — на 30 днів.",

  // ---- the administrator: /admin/rewards ----
  adminNav: "Нагороди",
  adminTitle: "Нагороди брендів",
  adminWeek: "Поточний Бренд тижня",
  adminNoWeek: "Цього тижня Бренда тижня немає.",
  adminWeekNumbers: (orders: number, items: number, amount: string) =>
    `${orders} ${pluralUk(orders, ["замовлення", "замовлення", "замовлень"])}, ${items} ${pluralUk(items, ["річ", "речі", "речей"])}, ${amount}`,
  adminBrands: "Бренди",
  adminEmpty: "Ще немає жодного підрахунку.",
  adminNumbers: (orders: number, reviews: number) =>
    `${orders} ${pluralUk(orders, ["замовлення", "замовлення", "замовлень"])} за 90 днів · ${reviews} ${pluralUk(reviews, ["відгук", "відгуки", "відгуків"])}`,
  adminNoBadges: "Без відзнак",
  adminRevoke: "Зняти",
  adminRevokeTitle: (brand: string) => `Зняти нагороду: ${brand}`,
  adminReward: "Що зняти",
  adminReason: "Причина",
  adminReasonHint: "Від 1 до 500 символів, бренд побачить її в кабінеті.",
  adminConfirm: "Зняти на 30 днів",
  adminCancel: "Скасувати",
  adminRevokedUntil: (date: string) => `знято до ${date}`,
  adminKinds: {
    BUYERS_FAVORITE: "Улюблений бренд покупців",
    FAST_SHIPPING: "Швидка відправка",
    FAST_REPLIES: "Швидко відповідає",
    FEW_RETURNS: "Мало повернень",
    TIER: "Рівень (повернути до «Новий»)",
    BRAND_OF_WEEK: "Бренд тижня",
  },
} as const;

/** «5 000 ₴»: thousands split by a no-break space (the gift certificate's sums). */
function uah(amount: number): string {
  return `${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0")}\u00a0₴`;
}

/** «Сертифікат FULLA» (/certificate): a demo showcase, no payment and no sending yet. */
export const certificateTexts = {
  /** The side menu's row. */
  menu: "Сертифікат FULLA",
  pageTitle: "Сертифікат FULLA",
  heading: "Сертифікат FULLA",
  subtitle: (brands: number) =>
    `Подаруй вибір: ${brands} ${pluralUk(brands, ["український бренд", "українські бренди", "українських брендів"])} в одному сертифікаті`,
  /** While the brands are loading (or failed): no number. */
  subtitleNoCount: "Подаруй вибір: українські бренди в одному сертифікаті",
  amount: uah,
  cardBrand: "FULLA",
  cardKind: "Подарунковий сертифікат",
  cardFor: "на будь-яку річ будь-якого бренду",
  cardLabel: (amount: number) =>
    `Подарунковий сертифікат FULLA на ${uah(amount)}`,
  amountsLabel: "Номінал",
  benefitsLabel: "Переваги сертифіката",
  benefits: [
    "Будь-яка річ будь-якого бренду на FULLA",
    "Можна витрачати частинами",
    "Приходить на пошту одразу, з твоїм привітанням",
  ],
  to: "Кому",
  toPlaceholder: "Ім'я",
  email: "Email отримувача",
  from: "Від кого",
  fromPlaceholder: "Твоє ім'я",
  greeting: "Привітання",
  greetingPlaceholder: "Кілька теплих слів",
  optional: "необов'язково",
  greetingCount: (length: number, max: number) => `${length} / ${max}`,
  emailRequired: "Вкажи email отримувача",
  emailFormat: "Перевір формат email",
  greetingTooLong: (max: number) => `Привітання — до ${max} символів`,
  buy: (amount: number) => `Купити сертифікат · ${uah(amount)}`,
  demoSmall: "Демо-режим: оплата й надсилання сертифіката з'являться згодом",
  confirmTitle: "Сертифікат FULLA",
  confirmTo: "Кому",
  confirmGreeting: "Привітання",
  confirmDemo:
    "Це демо: сертифікат поки не надсилається й оплата не списується",
  confirmOk: "Зрозуміло",
} as const;

/**
 * /feed, the third round button beside ✦ and «?»: «Як працює свайп-стрічка» and its window
 * (features/feed/SwipeGuideDialog.tsx). Every line is checked against the real ranking
 * (ADR-0031, brandAffinity.ts, swipeMemory.ts, smartDeck.ts) and promises nothing more.
 */
export const swipeGuideTexts = {
  /** The button's aria-label and tooltip. */
  open: "Як працює свайп-стрічка",
  // чернетка, текст напише Настя
  title: "Як працює свайп-стрічка",
  // чернетка, текст напише Настя
  lineSwipe:
    "Свайпай праворуч — подобається, ліворуч — ні. Кожен свайп підказує нам твій смак.",
  // чернетка, текст напише Настя (likes / skips learn only the brand; after «Не сьогодні»
  // things of the same brand, category and colour come less often for a while)
  lineLearns:
    "Стрічка вчиться на твоїх свайпах: бренди, які ти лайкаєш, з'являються частіше, а після «Не сьогодні» схожі речі — того ж бренду, категорії й кольору — якийсь час показуються рідше.",
  // чернетка, текст напише Настя (✦ opens a small panel; its «Налаштувати стрічку →» leads to
  // /account/style with brands, colours and styles)
  lineSettings:
    "Щоб стрічка підлаштувалась ще точніше, відкрий ✦ → «Налаштувати стрічку» і обери улюблені бренди, кольори й стиль.",
  // чернетка, текст напише Настя (new arrivals, season, weather and «Популярне» get a small
  // boost; exploration adds brands the buyer has not seen yet)
  lineMix:
    "Новинки, речі за сезоном і погодою та те, що зараз подобається іншим, з'являються трохи частіше. А ще ми підмішуємо бренди, нові для тебе.",
  // чернетка, текст напише Настя
  lineFavorites:
    "Усе, що сподобалось, чекає у Вподобаному — повертайся й купуй, коли зручно.",
  // чернетка, текст напише Настя
  start: "Почати свайпати",
  close: "Закрити",
} as const;

/** «Пошиття під мірки покупця» (api.md §2.8): the card, the cart, checkout, «Мої мірки», the cabinet. */
export const tailoringTexts = {
  /** The measurements: name, and a hint how to take each one. */
  labels: {
    height: "Зріст",
    chest: "Обхват грудей",
    waist: "Талія",
    hips: "Стегна",
    sleeve: "Довжина рукава",
    inseam: "Довжина по внутрішньому шву",
    shoulders: "Ширина плечей",
  },
  /** Short names for one line in the cart («Груди 88 · Талія 68»). */
  short: {
    height: "Зріст",
    chest: "Груди",
    waist: "Талія",
    hips: "Стегна",
    sleeve: "Рукав",
    inseam: "Шов",
    shoulders: "Плечі",
  },
  tips: {
    height: "Стань рівно біля стіни без взуття, від маківки до підлоги.",
    chest: "По найвиступнішим точкам грудей, стрічка паралельно підлозі.",
    waist: "По найвужчому місцю талії, не втягуючи живіт.",
    hips: "По найвиступнішим точкам сідниць, ноги разом.",
    sleeve: "Від плечової точки до зап'ястя по злегка зігнутій руці.",
    inseam: "Від паху до підлоги по внутрішньому боку ноги.",
    shoulders: "Від однієї плечової точки до іншої по спині.",
  },
  cm: "см",
  range: (min: number, max: number) => `${min}–${max} см`,
  outOfRange: (min: number, max: number) => `Вкажи від ${min} до ${max} см`,
  required: "Заповни цю мірку",
  halfStep: "Можна з точністю до 0,5 см",
  /** The card: the tile in «ОБЕРІТЬ РОЗМІР». */
  tile: "Під мої мірки",
  tileLabel: "Пошити під мої мірки",
  panelTitle: (surcharge: string, min: number, max: number) =>
    `Пошиття під твої мірки · ${surcharge} · ${min}–${max} днів`,
  surcharge: (amount: string) => `+${amount}`,
  howToMeasure: "Як правильно виміряти",
  guideTitle: "Як правильно виміряти",
  guideIntro:
    "Міряй м'якою сантиметровою стрічкою поверх білизни, стрічка щільно, але не тисне. Краще, щоб допоміг хтось інший.",
  guideFigure: "Схема силуету з лініями мірок",
  guideClose: "Зрозуміло",
  comment: "Коментар для бренду",
  commentHint: "Необов'язково, до 500 символів",
  commentTooLong: "Не більше 500 символів",
  prefilled: "Підставили твої збережені мірки",
  saveToProfile: "Зберегти мірки в профілі для наступних замовлень",
  add: "Додати в кошик",
  adding: "Додаємо…",
  save: "Зберегти мірки",
  saving: "Зберігаємо…",
  close: "Закрити",
  /** The cart. */
  cartSize: "Під мірки",
  change: "Змінити",
  changeLabel: (name: string) => `Змінити мірки: ${name}`,
  changeTitle: "Твої мірки",
  leadTime: (min: number, max: number) => `Пошиття ${min}–${max} днів`,
  /** Checkout. */
  noReturnWarning:
    "Речі, пошиті під твої мірки, зазвичай не підлягають поверненню. Умови визначає бренд.",
  understand: "Я розумію",
  understandRequired: "Підтверди, що розумієш умови для речей під мірки",
  parcelLeadTime: (min: number, max: number) =>
    `Пошиття ${min}–${max} днів, потім доставка`,
  /** «Мої мірки» (the buyer's cabinet). */
  myTitle: "Мої мірки",
  myLead:
    "Ми підставимо їх, коли замовлятимеш річ під мірки. Їх бачиш лише ти та бренд, у якого ти замовиш пошиття.",
  myEmpty: "Збережених мірок поки немає.",
  myUpdated: (date: string) => `Оновлено ${date}`,
  mySaved: "Мірки збережено",
  myDelete: "Видалити мірки",
  myDeleteConfirm: "Видалити збережені мірки?",
  myDeleted: "Мірки видалено",
  myEdit: "Змінити",
  myAdd: "Додати мірки",
  myCancel: "Скасувати",
  myAtLeastOne: "Заповни хоча б одну мірку",
  /** The brand cabinet: the product's «Пошиття під мірки». */
  cabinetTitle: "Пошиття під мірки",
  cabinetEnabled: "Можна пошити під мірки покупця",
  cabinetSurcharge: "Доплата, ₴",
  cabinetLeadTime: "Термін пошиття, днів",
  cabinetFrom: "від",
  cabinetTo: "до",
  cabinetMeasurements: "Потрібні мірки",
  cabinetHint:
    "Для штанів зазвичай талія, стегна й довжина по шву; для сукні — груди, талія, стегна й зріст.",
  cabinetSave: "Зберегти",
  cabinetSaving: "Зберігаємо…",
  cabinetSaved: "Збережено",
  cabinetLeadInvalid: "Вкажи термін від 1 до 365 днів, «від» не більше «до»",
  cabinetSurchargeInvalid: "Доплата від 0 до 1 000 000 ₴",
  cabinetMeasurementsInvalid: "Обери хоча б одну мірку",
  cabinetCheckoutOff:
    "Пошиття під мірки доступне, коли на FULLA увімкнено оформлення замовлень.",
  /** The brand's order. */
  orderTitle: "Пошиття під мірки",
  orderComment: "Коментар покупця",
  orderLeadTime: (min: number, max: number) =>
    `Термін пошиття: ${min}–${max} днів`,
} as const;

/** /sell: «Продавати на FULLA», the page for brands. No invented numbers of buyers or orders. */
export const sellTexts = {
  pageTitle: "Продавати на FULLA — для українських брендів",
  metaDescription:
    "Стань брендом FULLA: покупці знаходять твої речі у свайп-стрічці, а оплата надходить одразу на твій рахунок LiqPay. Перші місяці — без комісії.",
  title: "Твій бренд у\u00a0стрічці, яку свайпають",
  lead: "Додай речі один раз. FULLA покаже їх покупцям, яким підходять стиль, сезон і розмір.",
  cta: "Зареєструвати бренд",
  howLink: "Як це працює",
  /** The gold band under the hero. */
  facts: [
    "Реєстрація безкоштовна",
    "Перші місяці без комісії",
    "Оплата одразу на твій LiqPay",
  ],
  howTitle: "Від реєстрації до продажу",
  steps: [
    {
      title: "Створи кабінет",
      text: "Заповни профіль бренду, підтверди сайт і підключи свій LiqPay.",
    },
    {
      title: "Додай речі",
      text: "Імпортуй каталог зі свого сайту, завантаж CSV або заповни картки вручну.",
    },
    {
      title: "Відправляй замовлення",
      text: "Замовлення приходить у кабінет, гроші — на твій рахунок. Ти пакуєш і відправляєш.",
    },
  ],
  /** The decorative pictures of the steps (aria-hidden). */
  demo: {
    productName: "Твоя річ",
    profile: [
      { label: "Назва", value: "Твій бренд" },
      { label: "Сайт", value: "підтверджено" },
      { label: "LiqPay", value: "підключено" },
    ],
    order: "Нове замовлення",
    paid: "оплачено",
  },
  dutiesTitle: "Хто за що відповідає",
  duties: {
    fulla: {
      title: "FULLA",
      items: [
        "Показує твої речі у стрічці, каталозі й пошуку",
        "Дає покупцям примірку FULLA+ до замовлення",
        "Збирає замовлення, питання й повернення в одному кабінеті",
        "Розглядає спори, якщо домовитися не вдалося",
      ],
    },
    brand: {
      title: "Твій бренд",
      items: [
        "Має ФОП або ТОВ і є продавцем для покупця",
        "Тримає в каталозі лише те, що є в наявності",
        "Відправляє замовлення й додає номер відстеження",
        "Відповідає на питання й заявки на повернення",
      ],
    },
  },
  faqTitle: "Часті питання",
  faq: [
    {
      question: "Скільки це коштує?",
      answer:
        "Реєстрація безкоштовна, а перші місяці ми не беремо комісії. Далі комісія буде лише з виконаних замовлень; її розмір оголосимо заздалегідь.",
    },
    {
      question: "Як мої речі потрапляють у стрічку?",
      answer:
        "Опублікуй картку товару в кабінеті — і вона з'явиться у свайп-стрічці, каталозі та пошуку. Стрічка враховує стиль покупця й сезон і дає місце кожному бренду.",
    },
    {
      question: "Хто відповідає за доставку?",
      answer:
        "Твій бренд: ти відправляєш замовлення покупцеві й додаєш номер відстеження в кабінеті.",
    },
    {
      question: "Що з поверненнями?",
      answer:
        "Покупець подає заявку на FULLA, а ти відповідаєш на неї в кабінеті. Там же обираєш, хто платить за зворотну доставку. Якщо домовитися не вдалося, спір розгляне FULLA.",
    },
    {
      question: "Як швидко я отримаю гроші?",
      answer:
        "Оплата карткою надходить одразу на твій рахунок LiqPay: FULLA не тримає твоїх коштів. Коли гроші будуть на картці чи рахунку в банку, залежить від умов LiqPay.",
    },
  ],
  finalTitle: "Місце у\u00a0стрічці вже чекає",
} as const;

/** /advertise: «Реклама на FULLA», its request form and the administrator's «Заявки на рекламу». */
export const advertiseTexts = {
  pageTitle: "Реклама на FULLA",
  metaDescription:
    "Реклама на FULLA: банер на головній, підняття в стрічці свайпів, образи тижня, меню каталогу, Instagram і розсилка. Залиш заявку — ми напишемо.",
  title: "Розкажи про свій бренд тим, хто шукає саме тебе",
  lead: "Реклама на FULLA — серед людей, які вже свайпають український одяг",
  cta: "Залишити заявку",
  formatsTitle: "Формати",
  price: "Ціна — за запитом",
  formats: {
    HOME_BANNER: {
      title: "Банер на головній",
      text: "Перший слайд каруселі, який видно одразу після входу на сайт.",
    },
    FEED_BOOST: {
      title: "Підняття в стрічці свайпів",
      text: "Твої товари частіше на перших місцях для потрібної статі й сезону.",
    },
    WEEKLY_LOOK: {
      title: "Місце в образах тижня",
      text: "Твоя річ у готовому образі поруч з іншими українськими брендами.",
    },
    MENU_SELECTION: {
      title: "Добірка в меню каталогу",
      text: "Окрема добірка твоїх речей у меню, з якого покупці починають пошук.",
    },
    INSTAGRAM: {
      title: "Згадка в Instagram і розсилці FULLA",
      text: "Розповідь про твій бренд або подію в наших каналах.",
    },
  },
  audienceTitle: "Для кого",
  audience: [
    {
      title: "Бренди на FULLA",
      text: "Для брендів із бейджами FULLA — знижка на рекламу.",
    },
    {
      title: "І не лише",
      text: "Українські магазини, події та колаборації.",
    },
  ],
  termsTitle: "Умови",
  terms: [
    {
      title: "Позначка «Реклама» обов'язкова",
      text: "Кожне рекламне місце на FULLA має позначку «Реклама», щоб покупець бачив, що це реклама.",
    },
    {
      title: "Ціна — за запитом",
      text: "Вартість і дати погоджуємо з тобою до запуску.",
    },
  ],
  formTitle: "Залишити заявку",
  form: {
    brandName: "Назва бренду",
    contactName: "Контактна особа",
    email: "Email",
    phone: "Телефон (необов'язково)",
    formats: "Що тебе цікавить",
    message: "Повідомлення",
    /** The checkbox: `privacyStart` + the link `privacyLink`. */
    privacyStart: "Погоджуюся з",
    privacyLink: "політикою приватності",
    submit: "Надіслати заявку",
    submitting: "Надсилаємо…",
    thanks: "Дякуємо! Ми напишемо протягом 2 робочих днів",
    phoneInvalid: "Перевір номер телефону: наприклад, +380 67 123 45 67",
    formatsRequired: "Обери хоча б один формат",
    messageRequired: "Напиши кілька слів про рекламу",
    messageTooLong: "Повідомлення має бути до 1000 символів",
    privacyRequired: "Щоб надіслати заявку, потрібна твоя згода",
  },
  admin: {
    nav: "Заявки на рекламу",
    title: "Заявки на рекламу",
    empty: "Заявок немає.",
    loading: "Завантаження…",
  },
} as const;
