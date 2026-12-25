# FULLA — API Contract Sketch (MVP)

**Audience:** frontend and backend developers. This is the contract both sides code against.
**Sources:** endpoint list in ADR-0005, auth in ADR-0006, images in ADR-0007, consistency rules in ADR-0009, favourites in ADR-0012; error texts from the Gherkin scenarios of the stories.
**Status:** draft. Per ADR-0003 the living contract is `docs/contracts/api.md`; this file becomes it in week 1 (Q-02 in [`overview.md`](overview.md#9-open-questions)).
**Domain rules** behind each check: [`domain-model.md`](domain-model.md).

---

## 1. Conventions

- Base path `/api`, JSON in UTF-8, IDs are UUID strings, timestamps ISO-8601 UTC.
- **Session:** one cookie `FULLA_SESSION` (`HttpOnly`, `SameSite=Lax`, 30 days). The principal is a brand **or** a buyer, never both (ADR-0006).
- **CSRF:** every `POST`/`PUT` sends the header `X-XSRF-TOKEN` with the value of the `XSRF-TOKEN` cookie. Missing or wrong → `403 FORBIDDEN`.
- **Access levels** used in the table:
  - **Public** — no session needed.
  - **Brand** — session with `ROLE_BRAND`; data is filtered by the session's brand ID (INV-07).
  - **Buyer** — session with `ROLE_BUYER`.
- No session on a Brand/Buyer endpoint → `401 UNAUTHENTICATED`. Session of the other type → `403 FORBIDDEN`.
- A resource that does not exist **or belongs to another brand** → `404 NOT_FOUND` (Q-04).
- The backend is the authority on validation; the frontend repeats the rules only for instant feedback (ADR-0005).
- Price is an integer of UAH; the client formats it as `2400 грн` (US-08.2).
- Product URLs are returned exactly as the brand entered them (or, for imported cards, exactly as the source gave them). **The client** adds `utm_source=fulla` with `withUtm()` (ADR-0008).
- **Demo import (ADR-0014, Proposed, profile `dev` only):** the server fetches three configured sources and creates cards owned by account-less *source brands* (`data-model.md` §5). This adds **no endpoint**: there is no API to start, configure or view an import. Imported cards reach the client as `PublicCard`s; in `GET /api/feed` they also carry the optional details `sizes`, `colors`, `material`, `description` (`FeedCard`, §2.2). No other endpoint returns the details. Brand endpoints never return imported demo cards (they have no `brand_id`).
- **Brand site import (ADR-0017, every profile):** cards a brand imports from its own verified site are ordinary brand cards (Draft until the brand publishes them) and, like demo cards, may carry `sizes`, `colors`, `material`, `description` in `GET /api/feed`.

## 2. Endpoints

Endpoints marked ✚ are not in ADR-0005's list. They are proposed here, with the reason in the Open questions of `overview.md`.

### 2.1. Brand cabinet

| Method & path | Story | Access | Success | Errors |
|---|---|---|---|---|
| `POST /api/brand/register` | US-21 | Public | `201` brand session started; body `{ brandId, email, profileState: "ACTIVE" }` (the name is saved at registration) | 400 `VALIDATION_FAILED` (`fields.contactName`: missing, blank or > 50), 400 `PROFILE_INVALID` (`fields.name` / `fields.websiteUrl`), 400 `EMAIL_TAKEN_OR_INVALID` (format), 400 `PASSWORD_TOO_SHORT`, 409 `EMAIL_TAKEN_OR_INVALID` (taken), 429 |
| `POST /api/brand/login` | US-21.1 | Public | `200` `{ brandId, email, profileState }`; body `{ brandName, email, password }` (2026-12-02) | 401 `EMAIL_NOT_FOUND` (`fields.email`), 401 `WRONG_PASSWORD` (`fields.password`), 401 `BRAND_NAME_MISMATCH` (`fields.brandName`) — the first that fails, in this order (ADR-0018), 429 |
| `POST /api/brand/logout` | US-21.1 | Brand | `204` | 401 |
| `GET /api/brand/profile` | US-22.1, US-22.2, US-21.1 | Brand | `200` profile | 401, 403 |
| `PUT /api/brand/profile` | US-22.1, US-22.2, ADR-0032 | Brand | `200` profile | 400 `VALIDATION_FAILED` (`fields.contactName`: blank or > 50), 400 `PROFILE_INVALID` (also `fields.heroMode` / `heroPhotoUrl` / `heroPhotoUrl2`, see «Hero banner»), 404 (foreign/unknown `logoImageId`), 409 `CONSENT_LOCKED`, 401, 403 |
| `GET /api/brand/products` | US-21.1 S1, US-25.1, US-31, ADR-0017 | Brand | `200` list of own cards, newest first; «Немає на сайті» cards (`notOnSiteSince`) at the end; cards removed from the list or missing for more than 30 days are left out | 401, 403 |
| `POST /api/brand/products` | US-25.1, US-26 | Brand | `201` card with `status: "DRAFT"` | 400 `CARD_INVALID_NAME`, 400 `VALIDATION_FAILED` (`fields.category`: not a key of the list, ADR-0019), 400 `CARD_INVALID_PRICE_OR_PHOTO`, 400 `CARD_INVALID_URL`, 404 (foreign/unknown `photoImageId`), 409 `PROFILE_INCOMPLETE`, 401, 403 |
| ✚ `GET /api/brand/products/{id}` | US-25.2, US-26 | Brand | `200` card | 404, 401, 403 |
| `PUT /api/brand/products/{id}` | US-26 S1, US-25.1 | Brand | `200` card | 400 (same as create), 404, 409 `CARD_NOT_EDITABLE`, 401, 403 |
| `POST /api/brand/products/{id}/publish` | US-31, US-22.2 | Brand | `200` card with `status: "PUBLISHED"`, `publishedAt` | 404, 409 `CONSENT_REQUIRED`, 409 `PRODUCT_NOT_ON_SITE` (ADR-0017), 409 `PUBLISH_FIELDS_MISSING`, 409 `INVALID_STATE` (already published), 401, 403 |
| `POST /api/brand/products/{id}/unpublish` | US-31 | Brand | `200` card with `status: "DRAFT"` | 404, 409 `INVALID_STATE` (already draft), 401, 403 |
| `POST /api/brand/products/unpublish` | US-31 CL | Brand | `200` `{ unpublishedIds, skippedIds }` (2026-12-02): body `{ ids }` (1…500); the brand's own Published cards go back to Draft in one statement (T-4); unknown, another brand's and Draft cards land in `skippedIds` (no 404, nothing about other brands is revealed). The cabinet asks first («Зняти товар з публікації? …») for one card and for «Зняти вибрані з публікації» | 400 `VALIDATION_FAILED` (no `ids`, empty or > 500), 401, 403 |
| `POST /api/brand/products/publish` | US-31, ADR-0017 | Brand | `200` `{ publishedIds, skippedIds }` (`skippedIds` also holds «Немає на сайті» cards) | 400 `VALIDATION_FAILED` (no `ids`, empty or > 500), 409 `CONSENT_REQUIRED` (nothing published and no consent), 401, 403 |
| `POST /api/brand/products/{id}/remove-from-list` | ADR-0017 | Brand | `204`; the «Немає на сайті» card leaves the cabinet list (the row stays); repeating it is `204` too | 404 (unknown or another brand's card), 409 `INVALID_STATE` (the site still lists the card), 401, 403 |
| `POST /api/brand/site/verify` | ADR-0017 | Brand | `200` `{ siteDomain, siteVerifiedAt, method: "META_TAG" \| "FILE" \| "EMAIL_DOMAIN" }` | 409 `SITE_NOT_SET`, 409 `SITE_VERIFICATION_FAILED`, 502 `SITE_UNREACHABLE`, 429 `TOO_MANY_REQUESTS` (one site check per 30 s), 401, 403 |
| `POST /api/brand/import` | ADR-0017 | Brand | `202` `ImportStatus` with `status: "RUNNING"`; the import runs in the background | 409 `PROFILE_INCOMPLETE`, 403 `SITE_NOT_VERIFIED` (site not verified and not in demo mode), 409 `SITE_NOT_SET` (demo mode, no website), 429 `IMPORT_TOO_FREQUENT` (< 10 min since the last start, or still running), 401, 403 |
| `GET /api/brand/import/status` | ADR-0017 | Brand | `200` `ImportStatus` (`IDLE` before the first import) | 401, 403 |
| `POST /api/brand/import/csv` | ADR-0017 addendum (3) (2026-12-02) | Brand (CSRF) | `200` `CsvImportReport` (below); multipart field `file`, ≤ 1 MB, ≤ 1000 product rows; synchronous | 400 `CSV_INVALID`, 409 `PROFILE_INCOMPLETE`, 429 `TOO_MANY_REQUESTS` (> 10 uploads per IP and minute), 401, 403 |
| `POST /api/images` | US-22.1, US-25.1 | **Brand** (Q-03; ADR-0006 currently implies Public) | `201` `{ id, url: "/api/images/{id}" }` | 400 `IMAGE_INVALID` (type by magic bytes, or > 5 MB), 401, 403 |

Shapes:
- **Register** request `{ contactName, name, websiteUrl, email, password }` (2026-11-26; `contactName` since 2026-11-30), fields in form order, so the top-level code is the first wrong one (§3.1). `contactName` is the brand's contact person («Ваше імʼя», the first field): **required**, 1–50 characters after trimming (also non-breaking spaces), not only spaces, no control characters — the same rule as the buyer's `name` (`@DisplayName`); missing, blank or longer → `400 VALIDATION_FAILED` with `fields.contactName` (the top-level code, as it is the first field). It is stored trimmed in the profile, in the same transaction as the account (T-9). `name` has the profile rule (2–50 characters after trimming, no control characters); `websiteUrl` is **required**: lowercase `https://`, a domain host (`name.tld`, not `localhost` or an IP), ≤ 2048 characters, surrounding spaces trimmed. Both wrong → `400 PROFILE_INVALID` with `fields.name` / `fields.websiteUrl` (the same code as in the profile, no new codes). Name and website are written to the profile in the same transaction as the account (T-9), so the profile starts `ACTIVE` (domain-model.md §4.1). The server **never** requests the website (A-15): no reachability check.
- **Store cities** (2026-11-30, `data-model.md` §2.7): the profile request takes `storeCities: string[]` — keys of the city directory, repeats dropped, ≤ 30; `null` or a missing field **keeps** the stored set (the consent and feed saves do not send it), `[]` = online only. A key that is not a city of the directory (also a region key or wrong case) or more than 30 → `400 VALIDATION_FAILED` with `fields.storeCities`, nothing saved. The response always has `storeCities` in directory order.
- **Hero banner** (2026-12-14, ADR-0032 «Банер бренду: три режими»): the profile request also takes `heroMode: "AUTO" | "WIDE" | "PAIR" | null`, `heroPhotoUrl` and `heroPhotoUrl2` (each `string | null`); the response always has `heroMode`, `heroPhotoUrl`, `heroPhotoUrl2`. `null` or a missing field **keeps** the stored value (the consent, feed and profile-form saves don't send them); `""` clears a photo. A photo is an `https://` URL or `/api/images/{id}` of an image **this** brand uploaded (`POST /api/images`), ≤ 2048 characters; anything else, another brand's or an unknown image → `400 PROFILE_INVALID` with `fields.heroPhotoUrl` / `fields.heroPhotoUrl2`. After the save the mode must have its photos: `WIDE` needs `heroPhotoUrl`, `PAIR` both (else `400 PROFILE_INVALID` on the missing ones); `AUTO` needs none and clears none. An unknown mode → `400 PROFILE_INVALID`, `fields.heroMode`. Nothing is saved when a check fails. The server never fetches the photos; their size (WIDE ≥ 1800×1200 landscape, PAIR ≥ 900×1200 portrait) is checked in the browser only.
- **Profile** request `{ contactName | null, name, websiteUrl | null, feedUrl | null, logoImageId | null, logoUrl | null, consentGiven }`; response returns `contactName` (`null` for brands registered before 2026-11-30) and adds `logoDisplayUrl`, `consentGivenAt`, `consentText`, `state: "INCOMPLETE" | "ACTIVE" | "CONSENTED"` and returns `websiteUrl`; since ADR-0017 also `feedUrl`, `siteDomain` and `siteVerifiedAt` (both `null` while the site is not verified for the current `websiteUrl`) and `verificationToken` (32 lowercase hex characters, for the meta tag or the file). `feedUrl` (optional, ADR-0017): `https://`, ≤ 2048, on the domain of `websiteUrl` or a subdomain — or, since 2026-12-02 (ADR-0017 addendum (4)), on **any** host (a Prom export such as `https://my.prom.ua/cabinet/export_products/xml/<id>?hash_tag=…`, a platform's CDN) once the site is verified and `websiteUrl` stays on the verified domain — else `400 PROFILE_INVALID` with `fields.feedUrl`; PUT replaces it like `websiteUrl`. A `websiteUrl` on another domain clears the site verification. In the profile `websiteUrl` is optional (same rule when given); PUT replaces it, so `null` or a missing field clears it. `consentGiven: true` from Active records consent; `false` after it was given → `CONSENT_LOCKED`. `contactName` («Контактна особа», 2026-11-30): unlike the other fields, `null` or a missing field **keeps** the stored value (the consent and feed saves do not edit it, and it can never be cleared); a given value has the registration rule, and a blank or too long one → `400 VALIDATION_FAILED` with `fields.contactName`, nothing saved.
- **Card request** (POST and PUT, §4.1) `{ name, category?, priceUah, photoImageId, photoUrl, productUrl }`. `category` (ADR-0019, 2026-11-29) is optional: a key of the category list (`data-model.md` §2.3), exactly in lower case; anything else → `400 VALIDATION_FAILED` with `fields.category`. POST without it → the category the name gives (`CategoryClassifier`); POST with it → stored as the brand's choice. PUT without it keeps the stored category; PUT with a different one stores it as the brand's choice. A category chosen by the brand is never changed by the brand site import (ADR-0017); otherwise every import may update it. The cabinet form always sends it (required field «Категорія»).
- **Brand card** = `PublicCard` (so it includes `category`) + `{ photoImageId, status: "DRAFT" | "PUBLISHED", publishedAt, isNew, createdAt }` + optional `{ firstPublishedAt, newUntil }` (ADR-0036, 2026-12-18: as on `FeedCard`; the cabinet shows «Новинка до ДД.ММ» while a Published card `isNew`) (example in §4.1), plus `sourceUrl` and `editedFields` **only** for a card imported from the brand's site (ADR-0017; both keys are left out for hand-made cards). `editedFields` lists the fields the brand changed by hand, which imports no longer update: any of `"name"`, `"priceUah"`, `"photo"`, `"productUrl"` (empty array when none). `notOnSiteSince` (ISO-8601, 2026-12-01) is present **only** while a complete sync no longer finds the imported card on the brand's site («Немає на сайті»): such a card has `status: "DRAFT"`, is not in the feed, and publishing it → `409 PRODUCT_NOT_ON_SITE` (in a bulk publish it lands in `skippedIds`). The UI shows three statuses: «Чернетка» (`DRAFT`), «Опубліковано» (`PUBLISHED`), «Немає на сайті» (`DRAFT` + `notOnSiteSince`); it is not a third `status` value. When the site lists the card again, the key disappears and it is an ordinary Draft (never published automatically). `importSource` (2026-12-02, ADR-0017 addendum (3)): `"SITE"` or `"CSV"` for an imported card, left out for a hand-made one; on a `"CSV"` card `notOnSiteSince` means «Немає у файлі» (the last uploaded file did not list its «Артикул»; same rules, same `409 PRODUCT_NOT_ON_SITE`), and it has no `sourceUrl` / `editedFields` (the file wins).
- **Edit** `PUT /api/brand/products/{id}`: the create body (§4.1); only a Draft (T-3). For an imported card, every field whose value changes (`name`, `priceUah`, photo, `productUrl`) is marked as edited by hand, and later imports keep the brand's value.
- **Bulk publish** request `{ ids: uuid[] }` (1…500). One conditional `UPDATE` with the consent gate (T-1): the brand's own Drafts are published; unknown, foreign or already published IDs come back in `skippedIds` (no 404). Nothing published and no consent → `409 CONSENT_REQUIRED`.
- **Site verification** (ADR-0017): the website of the profile is verified by its email domain (not for public mail services, no request), else by `<meta name="fulla-verification" content="<verificationToken>">` on the home page, else by `https://<host>/fulla-verification.txt` containing the token. The server fetches only the profile's own website, through the hardened fetcher (`integrations.md` §8).
- **CsvImportReport** (ADR-0017 addendum (3)) = `{ rows, created, updated, unchanged, skipped, notInFile, unpublished, photosUnchecked, errors: [{ row, column | null, code }] }`. `rows` = product rows in the file (blank rows not counted); `created` = new Drafts; `updated` / `unchanged` = existing CSV cards of the same «Артикул» whose data changed / did not; `skipped` = rows with problems (not imported); `notInFile` = the brand's CSV cards the file left out, now «Немає у файлі» (`notOnSiteSince` set), of them `unpublished` were Published; `photosUnchecked` = photos accepted without the check because the 60 s budget ran out. `errors` sorted by `row` (the spreadsheet row, header = 1); `column` is the template's column title («Ціна (грн)», «Фото 1»), `null` for the whole row. `code` (not an `ErrorCode`; the UI has a text for each): `MISSING_COLUMN` (row 1, nothing imported), `NO_SKU`, `SKU_TOO_LONG` (> 100), `DUPLICATE_SKU` (the first row wins), `NO_NAME`, `NAME_TOO_LONG` (> 100), `NO_CATEGORY`, `UNKNOWN_CATEGORY`, `NO_PRICE`, `BAD_PRICE` (not whole hryvnias 1…1 000 000), `BAD_OLD_PRICE`, `OLD_PRICE_NOT_HIGHER`, `NO_LINK`, `BAD_LINK`, `NO_PHOTO`, `PHOTO_NOT_HTTPS`, `PHOTO_NOT_IMAGE`, `DESCRIPTION_TOO_LONG` (> 5000), `NOT_SAVED`. Example: `{ "rows": 3, "created": 2, "updated": 0, "unchanged": 0, "skipped": 1, "notInFile": 0, "unpublished": 0, "photosUnchecked": 0, "errors": [{ "row": 3, "column": "Ціна (грн)", "code": "NO_PRICE" }] }`. Rules of the file and the rows: ADR-0017 addendum (3).
- **ImportStatus** = `{ status: "IDLE" | "RUNNING" | "DONE" | "FAILED", method: "FEED" | "YML" | "SHOPIFY" | "SITEMAP" | null, startedAt, finishedAt, lastSuccessAt, lastSyncedAt, nextAllowedAt, found, created, updated, skipped, hidden, total, imported, skippedBy: { notClothing, soldOut, notUah, noPhoto, other }, errorCode | null, verificationRequired, demoMode, feedNotModified, feedUnchangedSince }`. `feedNotModified` / `feedUnchangedSince` (2026-12-02, ADR-0017 addendum (4)): the sync asks the brand's feed with `If-None-Match` / `If-Modified-Since` (the `ETag` / `Last-Modified` of the last full import of the same URL); on `304` nothing is downloaded or re-imported, the run is `DONE` with `feedNotModified: true`, `lastSyncedAt` moves, `method` and the counts stay those of the last import, and `feedUnchangedSince` = when the feed was last downloaded («Фід не змінювався з …»); otherwise `false` / `null`. A server without these headers is read in full every time. Since 2026-12-02 (ADR-0017 addendum): `total` = products the listing names (for a feed: every product group of the feed, clothing or not), `imported` = of them, in FULLA now (new + changed + unchanged cards), `skippedBy` = why the others were not imported (for Shopify/sitemap listings only `soldOut` is told apart, the rest is `other`). A brand feed is imported whole (no 50-product cap). `method` `"YML"` (2026-12-02, ADR-0017 addendum (2)): the brand's feed was a Rozetka / Prom YML (`<yml_catalog>`), detected by its XML root; `"FEED"` = Google Merchant / Facebook. `verificationRequired` is `false` only in demo mode (profile `dev`, `fulla.brand-import.require-site-verification=false`; never with `prod`/`ops`); `demoMode` = `!verificationRequired`. In demo mode the client shows no verification step and the import reads the domain of `websiteUrl`. `found` = products read (clothing and not), `created` = new Drafts, `updated` = existing cards whose data changed, `skipped` = not imported (not clothing, not UAH, invalid, new but sold out), `hidden` = Published imported cards unpublished (sold out, or «Немає на сайті» after a complete listing). `lastSyncedAt` (2026-12-01) = when the last successful sync finished, for «Оновлено: сьогодні о 14:32» (the same moment as `lastSuccessAt`; `null` before the first one). `errorCode` on `FAILED`: `SITE_UNREACHABLE`, `SITE_ROBOTS_DISALLOWED`, `NO_PRODUCTS_FOUND`, `FEED_FORMAT_UNSUPPORTED`, `SITE_NOT_VERIFIED`, `IMPORT_FAILED`. The import never publishes; an automatic sync runs the same import for brands with a verified site (any website in demo mode) and imported cards every `fulla.brand-import.sync-interval` (24 h by default, 1 h in `dev`, never below 1 h). «Оновити з сайту зараз» in the cabinet is `POST /api/brand/import` with the same 10-minute limit. Each sync: new items → Drafts; changed price, photo, sizes, availability, texts → updated (hand-edited fields kept); items missing from a **complete** listing → «Немає на сайті» (Published ones unpublished in the same statement); an incomplete run marks nothing.
- **Login** request `{ brandName, email, password }` (2026-12-02). Success only when the email and password are right **and** `brandName` matches the profile's name, compared after Unicode NFKC, trimming (non-breaking spaces too), collapsing runs of spaces to one and lower-casing: «  LILEYA » = «Lileya». Since ADR-0018 (2026-12-02) the answer says what is wrong, checked in this order, the first failure wins: unknown email (also one that can never be an account, e.g. no «@») → `401 EMAIL_NOT_FOUND` with `fields.email`; wrong or missing password → `401 WRONG_PASSWORD` with `fields.password`; only then a wrong or missing `brandName` → `401 BRAND_NAME_MISMATCH` with `fields.brandName` (the name is never checked without the right password). This deliberately reveals whether an email is registered; every attempt still counts in the attempt limit (`429 TOO_MANY_REQUESTS`). The request is not Bean-validated. A brand without a saved name (registered before names were asked, state `INCOMPLETE`) logs in by email + password: `brandName` is not checked and **not** saved (TODO in `BrandAuthService`). UI: every error under its field with the focus there — before sending «Введіть назву бренду», «Введіть email», «Перевірте формат email», «Введіть пароль»; from the server «Акаунт з такою поштою не знайдено» (+ «Зареєструватися»), «Неправильний пароль» (next to «Забули пароль?»), «Назва бренду не збігається з вказаною при реєстрації»; 429 → «Забагато спроб. Спробуйте за кілька хвилин» once for the form.
- `profileState` in login/register responses tells the SPA where to go: `INCOMPLETE` → `/brand/profile`, otherwise `/brand/products` (US-21 CL, US-21.1 CL).

### 2.2. Public catalogue

| Method & path | Story | Access | Success | Errors |
|---|---|---|---|---|
| `GET /api/feed?limit=&cursor=&brand=` | US-01.2, US-08.1, US-08.2, US-09, US-10 | Public | `200` `{ items: FeedCard[], nextCursor: string \| null, total }` — one page of the Published cards, brands and import sources mixed (see «Feed order» and «Feed pages» below); empty list is valid (US-08.1 CL). Optional `brand` (2026-12-04, hero carousel «Свайпати <бренд>» → `/feed?brand=<key>`): only that brand's cards, in the same order; the value is a brand `key` of `GET /api/brands` (or a brand name: it is compared by the same `brandKey` rules); `total` counts only that brand; an unknown brand gives an empty page, not an error | 400 `VALIDATION_FAILED` (`limit` not 1…1000, or a `cursor` this server didn't give); 503 |
| `GET /api/products?ids=a,b,…` | US-16, US-19, US-32 | Public | `200` `{ items: PublicCard & { available } [] }`; unknown IDs omitted; unpublished cards included with `available: false` | 400 `VALIDATION_FAILED` (> 500 IDs or a non-UUID) |
| `GET /api/products/{id}/complete-the-look` | ADR-0030 (FULLA+ try-on, 2026-12-10) | Public | `200` `{ items: FeedCard[] }`, up to 6, best first; `[]` when nothing goes with it | 400 `VALIDATION_FAILED` (not a UUID); 404 `NOT_FOUND` (unknown or unpublished card) |
| `GET /api/search?q=&page=&pageSize=&sort=&category=&brand=&size=&color=&minPrice=&maxPrice=&new=` | ADR-0025, ADR-0036 | Public | `200` `{ items: FeedCard[], page, pageSize, totalItems, totalPages, facets, newWindowDays? }` — one numbered page of the Published cards matching `q` (see «Search» below); `totalItems` counts the matches that pass the filters | 400 `VALIDATION_FAILED` (`fields.q` for a `q` missing, with fewer than 2 letters/digits or over 100 characters; also `page` not 1…10000, `pageSize` not 1…60 or an unknown `sort`); 429 `TOO_MANY_REQUESTS`; 503 |
| `GET /api/search/suggest?q=` | ADR-0025 | Public | `200` `{ brands: [{ key, name, collection \| null, productCount }] (≤ 3), categories: [{ key, count }] (≤ 3), products: FeedCard[] (≤ 5) }` | 400 `VALIDATION_FAILED` (`fields.q`, same rule); 429 `TOO_MANY_REQUESTS`; 503 |
| `GET /api/brands` | US-08.2, ADR-0015 | Public | `200` `BrandSummary[]` sorted by name: every brand (account brand or source brand) that has Published cards; brands whose names give the same key are one entry (a registered «BEVZA (demo)» and a demo-import «Bevza (Demo)» are one); `productCount` counts Published cards only, so a brand appears with its first published card and disappears with its last. `logoUrl` (2026-12-02): an account brand with consent → its profile logo, else (only with `fulla.brands.source-logos`, i.e. `dev`) the logo of its own site found by the brand site import (`brand_imports.site_logo_url`), else `null` (the client draws the monogram); a source brand → the source site's logo (dev, single-brand source) or `null`. A marketplace source (ADR-0020, Всі. Свої) is **one** entry under its own name: `productCount` adds up the Published cards of all its collections, `logoUrl` is the source site's logo (dev only, like a single-brand source); its collections are never entries; empty list is valid | 503 |
| `POST /api/brands/clicks` | ADR-0015 (2026-12-02) | Public (CSRF token) | `204` (no body): one click on a brand, for the order of the «Бренди» tiles. Body `{ key }`: the brand's key or name (normalised by the `key` rules, so «Gunia Project» = «gunia project»); the client sends it on a tap on a brand tile and on «Перейти на сайт бренду» (button, «O» key on the feed, the product modal). It adds 1 to today's (UTC) counter of the brand (`data-model.md` §2.8); a repeated click also gets `204` and is counted: the server keeps nothing about the buyer (NFR-19), the browser sends one click per brand and day per tab session. At most 30 requests per minute per IP address (`fulla.brands.max-clicks-per-minute`) | 400 `VALIDATION_FAILED` (`fields.key`: missing, blank, > 100 characters); 403 (no CSRF token); 404 `NOT_FOUND` (no brand with this key has Published cards; nothing is stored); 429 `TOO_MANY_REQUESTS`; 503 |
| `GET /api/images/{id}` | US-08.2, US-16, US-22.1, US-25.2 | Public | `200` bytes, stored `Content-Type`, `nosniff`, `Cache-Control: immutable` | 404 (client shows the placeholder) |
| ✚ `GET /api/session` | US-16 CL, US-21.1 CL | Public | `200` `{ accountType: "BRAND" \| "BUYER" \| null, email \| null }`; sets `XSRF-TOKEN` | — |

**Search** (ADR-0025, 2026-12-01; *needs the team lead's confirmation*): `q` is normalised (lower case, apostrophes ’ ' ʼ and Latin accents dropped) and matched against the card's name (weight A), its category's names (B), colours and material (C) and description (D), and against brand and collection names. Every word must match, as a prefix, its synonyms (a small dictionary in the backend) or its Latin transliteration («гепур» → Gepur, «гуня» ↔ Gunia); a misspelt query still matches by trigram similarity. Filters use the catalogue's URL values: `category` (keys, repeatable), `brand` (brand keys), `size` (size keys of sizes **in stock**), `color` (2026-12-04: keys of FULLA's fixed colour list — `white`, `black`, `gray`, `beige`, `brown`, `blue`, `green`, `red`, `pink`, `milky`, `cream`, `sand`, `light-blue`, `navy`, `olive`, `khaki`, `mint`, `burgundy`, `powder`, `yellow`, `mustard`, `orange`, `terracotta`, `purple`, `lavender`, `multicolor`, `metallic`; a colour name is also accepted and goes through the dictionary; unknown values are ignored. A card's free-text colour names are mapped to one key each by the normalisation dictionary (backend `ColorFamily`, frontend `shared/colors.ts`, shared examples `frontend/src/shared/colors.examples.json`); a name it does not know never matches a colour. A base colour includes its shades: `white` → `milky`, `cream`; `blue` → `light-blue`, `navy`; `green` → `olive`, `khaki`, `mint`; `red` → `burgundy`; `pink` → `powder`; `beige` → `sand`; a shade matches only itself), `minPrice` / `maxPrice` (UAH, inclusive); OR within one parameter, AND between them. `sort` = `relevance` (default) \| `price_asc` \| `price_desc` \| `newest` (by `publishedAt`: only an order, not «Новинки»). **«Новинки» (2026-12-18, ADR-0036):** `new=true` (or `1`) keeps only the cards first published within the window and makes `q` optional; without another `sort` they come by `firstPublishedAt` descending, then `id`. The window is 14 days, or 30 days while fewer than 12 cards pass the other filters in 14; the response then has `newWindowDays` (14 or 30), left out without `new=true`. Numbered pages (2026-12-04, replacing the cursor of infinite scroll): `page` from 1 (default 1), `pageSize` 1…60 (default 36; not `size`, which is the clothing-size filter); `totalItems` = the matches that pass the filters, `totalPages` = ⌈`totalItems` / `pageSize`⌉ (0 when nothing matches); a `page` past the last one answers `200` with no `items` and the same totals. An offset: a card published meanwhile may shift the pages. `facets` describe **every match of `q` before the filters**, so the panel keeps offering the other options — except `colors` (2026-12-04): keys of the fixed list in its order, counted over the matches that pass the **other** filters (all but `color`), a base colour counting its shades, only colours with at least one card: `{ brands: [{ key, label, count }], categories: [{ key, count }], sizes: [{ key, count }], colors: [{ key, count }], price: { min, max } \| null }`. At most 5 000 best matches are ranked per query. Both endpoints together: at most 120 requests per minute per IP address (`fulla.search.max-requests-per-minute`), else `429 TOO_MANY_REQUESTS`.

**Feed pages** (2026-12-01, with the whole-catalogue demo import of ADR-0014, addendum 2026-12-01; *needs the team lead's confirmation*): the feed may hold thousands of cards, so it comes in pages. `limit` = cards per page, 1…1000, default 300. `cursor` = the `nextCursor` of the previous page (an opaque string; absent = the first page). `nextCursor` is `null` on the last page. `total` = the number of Published cards when the page was read, so «N товарів» is right before every page has arrived. Pages follow the feed order with a keyset cursor (round, brand hash, id), not an offset: a card published meanwhile goes to the end of its brand and comes on a later page; a card of a brand hidden meanwhile moves that brand's later cards one round up, so one of them may be missed or come twice until the next read from the start (the client merges by `id`). The client reads the first page, shows it, and reads the rest in the background, one page at a time; it merges pages by `id`. Responses are gzip-compressed when the client accepts it (`server.compression`).

**Feed order** (team lead decision for the demo, 17.11.2026; ADR-0014): imported cards are shown mixed across import sources and brands, not in blocks of one source. The server orders the Published cards round by round: each brand (account brand or source brand) gives its next card per round, its own cards in `publishedAt, id` order; inside a round the brands are ordered by a hash of the brand ID. The collections of a marketplace brand (ADR-0020) take turns as separate source brands, so one collection never fills the feed. The order is deterministic. The swipe feed (`/feed`) shuffles the cards once when it receives them (2026-11-30: a new order on every visit; brands keep alternating, one card per brand per round) and keeps that order while the page is open; it shows the first card whose ID is not in the viewed IDs it keeps in localStorage. The catalogue (`/`) keeps the server order.

`PublicCard` = `{ id, name, brandName, priceUah, photoUrl, productUrl, category }`. `category` (ADR-0019, 2026-11-29) is always present: one key of the fixed list `"tops" | "shirts" | "knitwear" | "dresses" | "skirts" | "trousers" | "shorts" | "jackets" | "outerwear" | "suits" | "jumpsuits" | "home" | "other"` (lower case: it is also the value of the client's `?category=` filter parameter; the Ukrainian names live only in the frontend). The «Категорія одягу» filter runs on the client over `GET /api/feed`, like size and brand: OR between categories, AND with the other filters; there is no server-side filter parameter. `photoUrl` is either `/api/images/{id}` or the brand's `https://` URL (imported cards always use the source's `https://` URL; images are never copied, ADR-0014). `brandName` comes from the brand profile or, for imported cards, from the source brand — or, for a marketplace source (ADR-0020), the marketplace's name («Всі. Свої»). The brand logo is **never** included in a card (US-08.2 CL); since ADR-0015 it is served only by `GET /api/brands`, and only with the brand's consent.

`BrandSummary` = `{ key, name, logoUrl | null, productCount, storeCities, logoBackground, clicks30d, firstSeenAt, heroMode, heroPhotoUrls, heroPhotoUrl | null }` (ADR-0015; `heroMode` / `heroPhotoUrls` since 2026-12-14, ADR-0032: `"WIDE"` with its one photo or `"PAIR"` with its two photos in the brand's order — only for a registered brand in state `CONSENTED` whose mode has all its photos; every other brand `"AUTO"` with `[]`; `heroPhotoUrl` is kept for older clients = the first of `heroPhotoUrls` or `null`; `storeCities` since 2026-11-30: the brand's store cities in directory order, `[]` for online-only and imported brands; `logoBackground` since 2026-11-30, see below). `key` is the catalogue's brand key (the same rules as `brandKey` on the client: apostrophes unified, NFKC, spaces collapsed, Ukrainian lower case); the client matches it with the brands of `GET /api/feed`. `productCount` counts Published cards. `logoUrl` is the profile's `logoDisplayUrl` (`/api/images/{id}` or the brand's `https://` URL) **only** for a brand in state `CONSENTED`, otherwise `null`. For an imported brand (ADR-0014) it is the `https://` logo URL found on the source site, only for a single-brand source or a marketplace (which is one brand itself, ADR-0020) and only in profile `dev` (`fulla.brands.source-logos`); `null` in every other profile. Logos are hot-linked, never copied. The client shows the monogram when `logoUrl` is `null` or the image fails to load. `logoBackground` (2026-11-30): `"light" | "dark" | "#rrggbb"`, the background of the tile's whole logo area; the browser can't measure a hot-linked logo (cross-origin), so it comes from the optional `logo-background: light | dark | "#RRGGBB"` of the source's entry in `fulla.import.sources` (`application-dev.yml`, default `light`; checked at start, an invalid value stops it; a colour is returned in lower case), stored in `catalog_sources.logo_background` (ADR-0015, addendum 2026-11-30). `"light"` = white (`--color-surface`); `"dark"` = for a white logo (Всі. Свої, Andre Tan); a colour = the logo's own solid background (Gepur `#ffcfd6`, Mamakazala `#020106`). Not `"light"` only for a source brand whose source logo is shown; account brands and entries without a logo are always `"light"`. The client treats a missing field, or a value that is not one of these, as `"light"`; the tile's text colour never changes.

`clicks30d` (2026-12-02): clicks on the brand (`POST /api/brands/clicks`) in the last 30 days, today (UTC) included; `0` without clicks. `firstSeenAt` (2026-12-02): when the brand appeared in FULLA, ISO-8601 UTC — the account's registration for a registered brand, the first import of its source brand for an imported one (of its source for a marketplace); for owners with the same `key`, the earliest. The list stays sorted by name; the **client** orders the «Бренди» tiles from these two fields (`features/catalog/brandOrder.ts`): weight = 1 + ln(1 + `clicks30d`) × K_POP + a newcomer bonus K_NEW × (1 − days / 7) in the first 7 days, a weighted random shuffle (Efraimidis–Spirakis) with a seed per tab session, and one place of the first row for a brand of the lower half by weight. While `GET /api/brands` loads or after its error the tiles are alphabetical. The «Бренд» filter list stays alphabetical.

`FeedCard` = `PublicCard` + `brandStoreCities` + `isNew` + optional `{ collectionName, sizes, colors, material, description, publishedAt, firstPublishedAt, newUntil }`. **«Новинки» (2026-12-18, ADR-0036):** `firstPublishedAt` = the card's first publication (ISO-8601 UTC, never reset by a republish or a re-import; left out for a card never published); `isNew` (always present) = first published within the last 14 days (`GET /api/config` `newArrivalDays`); `newUntil` = `firstPublishedAt` + 14 days (left out without `firstPublishedAt`). `publishedAt` (2026-12-01): when the card was (last) published, ISO-8601 UTC; every card of `GET /api/feed` has it (left out only for an unpublished card of `GET /api/products?ids=`). The catalogue sorts by it on the client for «Спочатку нові» (`?sort=newest`; also `price_asc`, `price_desc` by `priceUah`), over the whole feed — the same `?sort=` values and labels as the search (`relevance` = «Вибір FULLA», the default: the catalogue's own order). `collectionName` (ADR-0020, 2026-12-05): only on cards of a marketplace source (Всі. Свої), the name of its source brand («SIL'», «Tim Faden»…), shown under `brandName`; left out (never `null`) for every other card and when the source brand is the marketplace's own fallback name. The client filters a brand page by it (`?brand=<key>&collection=<key>`, keys by the `brandKey` rules), with no server parameter. `brandStoreCities` (2026-11-30) is always present: the store cities of the card's brand as city-directory keys in directory order (`data-model.md` §2.7), `[]` for an online-only brand and for imported demo cards. The client uses it for the buyer's chosen place (kept in the browser only): cards of brands with a shop there come first, get «Магазин у Львові», and `?nearby=1` («Лише бренди з магазином у моєму місті») keeps only them — all on the client, no server parameter. Only imported cards (ADR-0014 demo cards and ADR-0017 brand-site cards) have them; a key is **left out** when the card has no value (brand-made cards never have them), never sent as `null` or `[]`.

**«Доповни образ» (2026-12-10).** `GET /api/products/{id}/complete-the-look` gives the cards shown under the try-on picture. Rules: type by the try-on's map of categories — a bottom (`trousers`, `skirts`, `shorts`) gets tops (`tops`, `shirts`, `knitwear`, `jackets`, `outerwear`), a top gets bottoms, a dress or jumpsuit gets `jackets`, `outerwear` and cardigans (`knitwear` named «кардиган»); `suits`, `home`, `other` get `[]`. Only Published cards with a size in stock (or without sizes), of the same section (a `WOMEN` card: women's and unisex; `MEN`: men's and unisex; otherwise any). Colour by the colour family of the first colour: neutral = black, white, milky/cream, beige/sand, gray, navy, brown; a bright card gets only neutral cards, a neutral one (or one of unknown colour) neutral ones and at most 2 others (a card without a known colour counts as one of those). Priority: the same brand (a marketplace's collection) first, then a price within ±50%, then the rest; within each, a fixed order per card (a hash of both IDs). At most 2 cards of one brand, one colour per model, never a colour of the card's own model.

**Colour switching (2026-12-10).** A `FeedCard` that is one colour of a model also has `modelKey` (opaque text, the same on every colour of the model) and `modelColors: ModelColor[]`, both left out (never `null`) for any other card. `ModelColor` = `{ colorKey, label, hex, productId, photoUrl, available }` (+ `{ name, priceUah, productUrl, sizes }` only for a colour whose card is not in the feed): `colorKey` is the colour name in lower case (unique within the model), `label` the name as stored, `hex` as in `colors` (`null` for an unknown name); `productId` / `photoUrl` the card of that colour, `null` for a colour without a card of its own (the brand has no photo of it: shown, not clickable); `available` = the card is Published and has a size in stock (or no sizes). A colour of an imported product whose card is a Draft because nothing of it can be ordered (synced in the last 3 days) comes with `available: false` and its `name`, `priceUah`, `productUrl`, `sizes`, so the open card can show it as «Немає в наявності». Order: the colours with a card by `published_at, id`, then the colours without one. A model = two or more cards of one owner (brand or source brand) with the same `products.model_key` and different first colours, at least one Published; otherwise no card gets the fields. `GET /api/feed` still lists every colour's card (Вподобане and the cart look cards up in it); the catalogue grid («Усі товари», categories) and the swipe queue show one card per `modelKey` on the client. `GET /api/search` lists colours as separate results.

| Field | Type | Meaning |
|---|---|---|
| `sizes` | `[{ "label": string, "available": boolean, "quantity"?: integer }]` | Sizes in the source's order; `available: false` = out of stock. `quantity` (optional, 2026-11-26) = the exact number of items left in that size, **only** when the source states it (One By One's «N од.»; since 2026-12-02, ADR-0014 addendum (3): Всі. Свої's product pages «Залишилось N шт», YML `stock_quantity` / `quantity_in_stock`, a Facebook feed's `quantity_to_sell_on_facebook` / `inventory`); left out when unknown, never `null`. Unknown is never turned into 0; `quantity: 0` always comes with `available: false`. A size written twice on a source page gets no `quantity` (counts are never added up); a composite size such as `XS/S` is one size with its own count. Every successful import replaces the whole list, so a count the source no longer states disappears — except a count read from the product page of Всі. Свої, whose feed never states one: it stays while the size is in stock, until the next check of that page. The client shows a small badge «1» / «2» on a size with 1–2 left (hint «Залишилось 1 шт.») and «Залишилось мало: XS, S — по 1 шт.» on the back of the card; 3 or more and unknown look as before. Clients that ignore the key keep working |
| `colors` | `[{ "name": string, "hex": string \| null }]` | Colour name as the source gives it; `hex` is `#RRGGBB` from the importer's fixed table, `null` for an unknown name |
| `material` | string | Plain text, ≤ 500 chars, e.g. «Матеріал верху: Поліестер 95%, Еластан 5%» |
| `description` | string | Plain text (HTML removed on import), ≤ 5000 chars, lines separated by `\n` |

```json
{
  "items": [
    {
      "id": "6f1c…",
      "name": "Футболка сіра з принтом",
      "brandName": "Barricade",
      "priceUah": 750,
      "photoUrl": "https://media2.vsisvoi.ua/uploads/…/a.jpg",
      "productUrl": "https://vsisvoi.ua/store/futbolka-sira-p-211-316-0001",
      "category": "tops",
      "brandStoreCities": [],
      "sizes": [{ "label": "M", "available": true, "quantity": 2 }, { "label": "L", "available": false }],
      "colors": [{ "name": "сірий", "hex": "#9E9E9E" }],
      "material": "100% Бавовна",
      "description": "Фасон: оверсайз\nКолір: сірий"
    },
    {
      "id": "0b7e…",
      "name": "Лляна сукня",
      "brandName": "Lileya",
      "priceUah": 2400,
      "photoUrl": "/api/images/1d2e…",
      "productUrl": "https://brand-site.ua/dress",
      "category": "dresses",
      "brandStoreCities": ["kyiv", "lviv"]
    }
  ]
}
```

### 2.3. Buyer account

| Method & path | Story | Access | Success | Errors |
|---|---|---|---|---|
| `POST /api/buyer/register` | US-02 | Public | `201` buyer session started; `{ email \| null, phone \| null, name }` | 400 `VALIDATION_FAILED` (`fields.name`: missing, blank or > 50), 400 `LOGIN_INVALID` (`fields.login`), 400 `PASSWORD_TOO_SHORT`, 409 `EMAIL_TAKEN_OR_INVALID` (email or phone taken, `fields.login`), 429 |
| `POST /api/buyer/login` | US-03 | Public | `200` buyer session started; `{ email \| null, phone \| null, name }` (like register); body `{ name, login, password }` (2026-11-30) | 401 `EMAIL_NOT_FOUND` (`fields.login`), 401 `WRONG_PASSWORD` (`fields.password`), 401 `NAME_MISMATCH` (`fields.name`), in this order (ADR-0018), 429 |
| `POST /api/buyer/logout` | US-03 | Buyer | `204`; the session ends, the favourites stay on the server | 401, 403 (brand session) |
| ✚ `GET /api/buyer/me` | US-03 | Buyer | `200` `{ id, name, email \| null, phone \| null, birthDate \| null, createdAt, favoritesLimit }` — the buyer of the session (the profile page `/account`) | 401 (no session), 403 (brand session) |
| `PATCH /api/me/profile` | US-03 (2026-11-30) | Buyer | `200` = `GET /api/buyer/me` with the saved data; body `{ name, email \| null, phone \| null, birthDate \| null, currentPassword \| null }` | 400 `VALIDATION_FAILED` (`fields.name`; `fields.email` + `fields.phone` when both are empty; `fields.birthDate` not a real `YYYY-MM-DD` date from 1900-01-01 to today; `fields.currentPassword` missing while the email or phone changes), 400 `EMAIL_TAKEN_OR_INVALID` (`fields.email`, format), 400 `LOGIN_INVALID` (`fields.phone`, format), 401 `WRONG_PASSWORD` (`fields.currentPassword`), 409 `EMAIL_TAKEN_OR_INVALID` (`fields.email` or `fields.phone`: taken), 401, 403, 429 |
| `POST /api/buyer/password-reset/request` | US-03 (2026-12-02, **DEMO: no email is sent**) | Public | `200 { "demoCode": "123456" \| null }` always. If the email has a buyer account, a new 6-digit code is created (15 min, one use, 5 wrong tries; the older open code ends) and "sent" (`DemoPasswordResetMailer`: the backend log, `[DEMO]`); with `fulla.password-reset.demo-code-in-response` (profile `dev`) the code also comes back as `demoCode`. Unknown email → the same `200 { "demoCode": null }`. Body `{ email }` | 400 `EMAIL_TAKEN_OR_INVALID` (`fields.email`, format), 403 (CSRF), 429 |
| `POST /api/buyer/password-reset/confirm` | US-03 (2026-12-02, DEMO) | Public | `204`; body `{ email, code, newPassword }`; the password is changed and **every** session of the buyer ends; the code is used up | 400 `RESET_CODE_INVALID` (wrong, expired, used or replaced code, 5 wrong tries, or no account for the email), 400 `PASSWORD_TOO_SHORT` (`fields.newPassword`), 400 `VALIDATION_FAILED` (`fields.code` blank) / `EMAIL_TAKEN_OR_INVALID` (`fields.email`), 403 (CSRF), 429 |
| `POST /api/me/password` | US-03 (2026-11-30) | Buyer | `204`; body `{ currentPassword, newPassword }`; every other session of this buyer ends, this one stays | 400 `VALIDATION_FAILED` (`fields.currentPassword` empty), 400 `PASSWORD_TOO_SHORT` (`fields.newPassword`), 401 `WRONG_PASSWORD` (`fields.currentPassword`), 401, 403, 429 |
| `GET /api/me/favorites` | US-03, US-16 | Buyer | `200` `{ productIds: uuid[] }`, oldest like first | 401, 403 |
| `POST /api/me/favorites` | US-02, US-03, US-09 | Buyer | `200` `{ productIds, skippedIds }` = the full set after union (≤ the buyer's limit: 120, 220 with FULLA+) and the new IDs that did not fit | 400 `VALIDATION_FAILED` (> 500 IDs), 409 `FAVORITES_LIMIT_REACHED` (new IDs, none fitted), 401, 403 |
| `DELETE /api/me/favorites/{productId}` | US-16 (2026-12-02) | Buyer | `204`; removes one product from the buyer's list; idempotent (`204` also when it was not saved) | 400 `VALIDATION_FAILED` (not a UUID), 401, 403 |
| `GET /api/me/avatar` | US-03 | Buyer | `200` `{ itemIds: string[] }` — the items the avatar wears, in drawing order (ADR-0023) | 401, 403 |
| `PUT /api/me/avatar` | US-03 | Buyer | body `{ itemIds }`; replaces the whole set; `200` `{ itemIds }` as saved | 400 `VALIDATION_FAILED` (`fields.itemIds`: unknown ID, two items in one slot, > 10 IDs, no list), 401, 403 |

**Buyer login body (2026-11-30, built; replaces the planned `{ name, email, password }` of 2026-12-02):** `{ name, login, password }`. `login` is «Email або номер телефону» as typed and is parsed exactly like at registration (email: trimmed, lower-cased; phone: normalized to E.164). Checked in this order, the first failure answers `401` with its own code and field (ADR-0018): an unknown email or phone — also one that is neither — → `EMAIL_NOT_FOUND` with `fields.login`; a wrong password → `WRONG_PASSWORD` with `fields.password`; then `name` («Ваше імʼя») is compared with the account's `display_name` like the brand name at brand login (NFKC, trimmed, spaces collapsed, any case) → `NAME_MISMATCH` with `fields.name`. The name is checked only after login and password are right; an account without a name logs in by login + password. Every attempt counts toward the same per-IP limit as brand login (`429 TOO_MANY_REQUESTS`). Login replaces any earlier session in the browser (also a brand's); roles never mix (ADR-0006). After login or registration the client merges the guest «Вподобане» with `POST /api/me/favorites`, reads the account's list with `GET /api/me/favorites` and opens `/account`; after logout it empties the local «Вподобане» (it comes back from the server at the next login).

**Own data (2026-11-30, /account/profile):** `PATCH /api/me/profile` always carries all three data fields, in form order: `name` (the registration rule, `@DisplayName(required)`), `email` and `phone` (each optional: `null` or blank = none, otherwise the registration rules — strict email, trimmed and lower-cased; phone as in `login`, stored in E.164). One of email / phone must stay (ADR-0016): both empty → `400 VALIDATION_FAILED` on both fields. A changed email or phone (compared after normalization) needs `currentPassword`: missing → `400 VALIDATION_FAILED`, wrong → `401 WRONG_PASSWORD`, both on `fields.currentPassword`; the name changes without it. A taken email or phone → `409 EMAIL_TAKEN_OR_INVALID` on **that** field: unlike registration the buyer is logged in, so the answer may say which one (the UNIQUE indexes decide, no check before the update). The session continues and carries the new login (`GET /api/session` → `email`). `POST /api/me/password`: `newPassword` has the registration rule (`@PasswordLength`); the repeat is checked only by the client. After a change every other session of the buyer is ended (an in-memory index of the open sessions per account in `ua.fulla.common.AccountSessions`; no table, ADR-0006 unchanged), the current one stays. Both endpoints count toward the login attempt limit when a password is sent (`429`). `WRONG_PASSWORD` here is a 401 like at login; the client sends the buyer to /login only for `UNAUTHENTICATED`, so the form keeps the session and shows «Неправильний поточний пароль». Sizes and other preferences are **not** part of this endpoint. **Date of birth (ADR-0027, 2026-12-02; replaces the birth year of ADR-0024):** `birthDate` is optional — a real calendar date `"YYYY-MM-DD"` (as `<input type="date">` sends it) from `1900-01-01` to today (Kyiv time; `@BirthDate`, the same examples as the zod schema), or `null` / `""` to clear it; anything else → `400 VALIDATION_FAILED` on `fields.birthDate`; it needs no `currentPassword`. `GET /api/buyer/me` returns it (`null` = not given); the client shows it as an age from the full date («24 роки»: one year less until this year's birthday). Years saved before became 1 January of that year (migration `V20261216_1400`).

**Password reset by code (2026-12-02, buyers only; DEMO — the email is not sent; replaces the reset link of ADR-0026):** `/forgot-password?for=buyer[&email=…]` sends `POST /api/buyer/password-reset/request` and always says «Якщо акаунт з такою поштою існує, код підтвердження вже створено». In DEMO mode (`fulla.password-reset.demo-code-in-response: true`, profile `dev`; default `false`) the answer carries the code and the page shows it in a gold block «DEMO: ваш код — 123456. Справжній лист поки не надсилається»; **this reveals that the account exists**, acceptable only for the local demo. Step 2 on the same page («Код», «Новий пароль», «Повторіть пароль») sends `POST /api/buyer/password-reset/confirm`. Only the BCrypt hash of the code is stored (`buyer_password_reset_codes`, data-model §2.9); the buyer's open code is read `FOR UPDATE`, a wrong code adds to `failed_attempts` (after 5 the code is dead), the right one is marked used, the new password (registration rule) is stored and every session of the buyer ends; the client opens `/login?reset=done` («Пароль змінено. Увійдіть з новим паролем»). Both endpoints count toward the login attempt limit of the IP (`429`). The "mail" is the `PasswordResetMailer` interface; its only implementation `DemoPasswordResetMailer` logs the code with `[DEMO]` — real mail is a second implementation. `/reset-password` no longer exists. Brand password reset stays a stub without a request.

**`GET /api/buyer/me` (✚, 2026-11-30):** the profile page needs the name and the login, which `GET /api/session` does not carry. `createdAt` is ISO-8601 UTC. `favoritesLimit` (2026-12-10, ADR-0012): how many products «Вподобане» may hold now — 120, or 220 with an active FULLA+; the client reads it again after subscribing or cancelling. The client asks it only when `GET /api/session` says `accountType: "BUYER"`, so a guest never gets a 401 from it.

**Buyer register body (2026-11-27, ADR-0016; name required since 2026-11-28):** `{ name, login, password }`, in form order. `login` is «Email або номер телефону» as typed, one field: with «@» it is an email (strict email rule, trimmed, lower-cased), otherwise a phone — digits, spaces, brackets, hyphens and a leading «+»; Ukrainian `0XXXXXXXXX`, `380XXXXXXXXX`, `+380XXXXXXXXX` → `+380XXXXXXXXX`; other countries only with «+» and 8–15 digits; stored in E.164. Neither → `400 LOGIN_INVALID`. A taken email **or** phone → the same neutral `409 EMAIL_TAKEN_OR_INVALID` with `fields.login` (it never says which). `name` is **required**: 1–50 characters after trimming, not only spaces, no control characters; missing, blank or longer → `400 VALIDATION_FAILED` with `fields.name` (the name is the first field, so its code is the top-level one). The phone is not verified. The session principal carries the login, so `GET /api/session` returns the phone in `email` for a phone account.

**`GET/PUT /api/me/avatar` (2026-11-30, ADR-0023):** «Гардероб їжачка». Item IDs come from the static catalogue (2026-12-02: `beanie-hat`, `bow`, `crown`, `mushroom-hat`, `wizard-hat` in slot `head`; `sunglasses`, `heart-glasses` in slot `eyes`; `hoodie-fulla` in slot `body`). One item per slot; different slots always combine. `GET` leaves out stored IDs that are no longer in the catalogue (`scarf`, `hoodie-bear`, `hoodie-frog`); the next `PUT` drops them. The client asks it only for a logged-in buyer and shows the same set on every avatar (header, `/account`, `/account/hedgehog`). Example: `PUT { "itemIds": ["sunglasses", "crown"] }` → `200 { "itemIds": ["sunglasses", "crown"] }`; `PUT { "itemIds": ["crown", "bow"] }` → `400 { "error": { "code": "VALIDATION_FAILED", "message": "two items in the slot head", "fields": { "itemIds": "VALIDATION_FAILED" } } }`.

`POST /api/me/favorites` is the **only** add for favourites: the same call does the merge after register/login (US-02 S1, US-03 S1), a single like (US-09) and a retry. It is idempotent; unknown product IDs are ignored (ADR-0012).

**Keeping «Вподобане» of a logged-in buyer (2026-12-02, bug fix):** the server's list is the truth; the browser keeps a copy (`frontend/src/shared/favoritesSync.ts`). After login / registration and on every visit with a `BUYER` session the client sends its queued changes, then reads `GET /api/me/favorites` and shows that list. The server keeps only IDs: the cards (name, brand, price, photo, link) come from `GET /api/feed`, which holds every Published card, so no extra endpoint is used; an ID that is not in the feed (an unpublished product) is not shown and stays on the server. While logged in, every like is sent at once with `POST /api/me/favorites` and every removal (the heart, «Прибрати з Вподобаного», the undo of a like) with `DELETE /api/me/favorites/{productId}`; a request that fails stays in a queue in `localStorage` and is sent at the next sync. `DELETE` touches only the session buyer's row; a removed product can be liked again (it goes to the end of the list). Note: ADR-0012 and `CLAUDE.md` describe favourites as append-only (US-17 Out of Scope); this endpoint was added on request on 02.12.2026, because the removal already exists in the UI.

**Limits (2026-11-26, ADR-0012; revised 2026-12-10):** a registered buyer keeps at most **120** products, **220** with an active FULLA+ (ADR-0030; `GET /api/buyer/me` → `favoritesLimit` gives the buyer's own), a guest at most **50** in the browser (the client checks it; nothing is stored on the server for guests). The server adds the IDs that are new (known products not saved yet) **in request order** until the buyer has their limit; the new IDs that did not fit come back in `skippedIds` (unknown or already saved IDs are not "skipped", they are ignored). If there were new IDs but none fitted → `409 FAVORITES_LIMIT_REACHED` and nothing changes. Already saved IDs never hit the limit (a retry at the limit is `200`). The buyer's account row is locked for the write (`SELECT … FOR UPDATE`), so parallel writes cannot pass the limit together (ADR-0009). After FULLA+ is cancelled with more than 120 saved, nothing is removed and new IDs are refused until fewer than 120 remain.

**Checkout on the platform (2026-12-04, ADR-0029, Proposed, behind the flag `fulla.checkout.enabled`, off by default):** `GET /api/config` → `{ "checkoutEnabled": boolean }` is always on. The cart, variants, delivery, checkout, payment, buyer-order and brand-order endpoints are listed in [ADR-0029 «API»](../adr/0029-platform-checkout.md#api-all-404-while-the-flag-is-off); while the flag is off each of them answers `404 NOT_FOUND` before the body is read. Their error codes are in the ADR and in `ErrorCode.java` / `frontend/src/api/types.ts`.

**Payments to each brand's own LiqPay (2026-12-15, ADR-0033, Proposed, same flag):** changes the payment part of ADR-0029.

| Endpoint | Access | Notes |
|---|---|---|
| `GET /api/config` | public | adds `platformFundedDiscounts: boolean` (FULLA's own discounts, default `false`) and `freeUntil: "YYYY-MM-DD" \| null` (/terms for brands); 2026-12-18 (ADR-0036): `newArrivalDays: 14`; 2026-12-21: `publicBaseUrl: string` (`FULLA_PUBLIC_BASE_URL` without a trailing `/`): the QR code «QR-кодом через застосунок банку» points to the payment page under it, so a phone can open it. That method is the same `CARD` payment shown as a QR code on the client: no new `paymentMethod` value |
| `GET /api/brand/payment-settings` | brand | `{ provider: "LIQPAY", publicKey, privateKeyMask: "••••v9fw", sandbox, codEnabled, status: "NOT_CONFIGURED" \| "NOT_VERIFIED" \| "VERIFIED" \| "ERROR", verifiedAt, updatedAt, cardPayments }`. The private key is never returned |
| `PUT /api/brand/payment-settings` | brand | `{ publicKey, privateKey, sandbox, codEnabled }`; `privateKey: ""` keeps the stored key, both keys `""` remove them. New keys clear the check. `400 PAYMENT_SETTINGS_INVALID` (`fields.publicKey` / `fields.privateKey`) |
| `POST /api/brand/payment-settings/verify` | brand | a test request to LiqPay with the stored keys → the settings with `VERIFIED`; `409 PAYMENT_KEYS_INVALID` (saved as `ERROR`), `409 PAYMENT_SETTINGS_INVALID` without keys, `503 SERVICE_UNAVAILABLE` when LiqPay does not answer |
| `GET /api/brand/stats` | brand (always on) | `{ months: [{ month: "YYYY-MM", orders, paid, delivered, paidUah, clicks, likes }], commission: { enabled, ratePercent, freeUntil?, chargedUah } }`, the last 12 Kyiv months, newest first |
| `GET /api/products/{id}/variants` | public | adds `paymentReady: boolean`: false = the brand takes neither cards nor COD; `POST /api/cart/items` for it → `409 PAYMENT_NOT_CONFIGURED` |
| `POST /api/checkout/quote`, `/promo` | public | add `paymentMethods: ("CARD" \| "COD")[]` (accepted by every brand of the cart). While `platformFundedDiscounts` is false: no discounts but the brand's sale price; a promo code → `404 PROMO_NOT_FOUND` |
| `POST /api/checkout/orders` | public | `409 PAYMENT_METHOD_UNAVAILABLE` (`fields.paymentMethod`); the answer adds `brandPayments: [{ brandOrderId, brandName, amountUah, paymentStatus }]`, and `payment` is the first brand's redirect |
| `POST /api/checkout/orders/{number}/pay` | public | optional body `{ brandOrderId }` (none = the next unpaid part) → that brand's `PaymentRedirect`; `409 INVALID_STATE` when nothing is left to pay |
| `GET /api/checkout/orders/{number}`, `GET /api/me/orders/{number}` | buyer / guest cookie | each `brandOrders[]` adds `paymentStatus`, `amountUah`, `reservedUntil?`; the order's `paymentStatus` is their summary |
| `GET /api/me/orders` | buyer | each `brands[]` adds `paymentStatus` |
| `POST /api/payments/liqpay/callback/{brandOrderId}` | LiqPay (form, signed with that brand's key) | replaces `POST /api/payments/liqpay/callback`. `400 PAYMENT_SIGNATURE_INVALID` for another brand's key or another brand order's payment |

New error codes: `PAYMENT_NOT_CONFIGURED`, `PAYMENT_METHOD_UNAVAILABLE`, `PAYMENT_SETTINGS_INVALID`, `PAYMENT_KEYS_INVALID` (like the ADR-0029 codes, listed in the ADR, `ErrorCode.java` and `frontend/src/api/types.ts`).

**Unavailable cart lines (2026-12-19, same flag):** every cart line says whether it goes into the order, and why not. Replaces the line's `problem`.

| Endpoint | Access | Notes |
|---|---|---|
| `GET /api/cart` and the answer of every cart change | public (guest cookie) or buyer | each `items[]` has `available: boolean` and, when false, `unavailableReason` (below); `stock` (when known) says how many are left. `subtotalUah`, `totalUah` and `itemCount` count the available lines only. `readyForCheckout` = at least one available line |
| `POST /api/checkout/orders` | public | orders the available lines only; the unavailable ones stay in the cart. No available line → `409 CART_EMPTY`. A line that turned unavailable after the quote changes the total → `409 PRICE_CHANGED` as before |

`unavailableReason` (not an `ErrorCode`; the first that applies wins, in this order), decided from the data the catalogue keeps:

| Value | When |
|---|---|
| `WITHDRAWN` | the card is not Published any more, or it is gone from the brand's site (`missing_since`) |
| `BRAND_UNAVAILABLE` | the brand takes no orders now: no consent, or no way to be paid (ADR-0033) |
| `OUT_OF_STOCK` | no active variant of the card has stock |
| `COLOR_OUT_OF_STOCK` | this variant is sold out or inactive and no variant of its colour has stock (other colours do) |
| `SIZE_OUT_OF_STOCK` | this variant (size) is sold out or inactive; other sizes have stock |
| `NOT_ENOUGH_QUANTITY` | fewer left than the line's quantity; `stock` = how many |

Example line: `{ "variantId": "…", "size": "L", "quantity": 2, "stock": 1, "available": false, "unavailableReason": "NOT_ENOUGH_QUANTITY", … }`.

### 2.6. Returns and exchanges, the administrator (ADR-0034, Proposed)

Behind `fulla.checkout.enabled` like the rest of checkout: off → every endpoint below answers `404 NOT_FOUND` (except the admin login). JSON enums: `type` `RETURN | EXCHANGE`; `reason` `WRONG_SIZE | DISLIKED | DEFECT | WRONG_ITEM | OTHER`; `status` `REQUESTED | APPROVED | REJECTED | DISPUTE | CANCELLED | SHIPPED_BACK | RECEIVED | REFUND_FAILED | REFUNDED | EXCHANGE_SHIPPED | CLOSED`; `shippingPayer` `BUYER | BRAND`; `returnShippingPayer` `BUYER | BRAND | BRAND_IF_DEFECT`; history `actor` `BUYER | BRAND | ADMIN | SYSTEM`. Another account's request or brand order is `404 NOT_FOUND`; a step from the wrong state is `409 INVALID_STATE`.

`ReturnDetails` = `{ id, status, type, reason, comment?, shippingPayer, paymentMethod: "CARD"|"COD", refundAmountUah, orderNumber, brandOrderId, brandName, deliveredAt, rejectReason?, disputeComment?, adminComment?, backTtn?, exchangeTtn?, returnAddress? (the brand's current `returnAddress`, from `APPROVED` on, while there is something to send: `APPROVED`…`EXCHANGE_SHIPPED`), items: [{ orderItemId, productName, size, color, photoUrl?, unitPriceUah, quantity, exchangeVariantId?, exchangeSize?, exchangeColor? }], photos: string[] (URLs of this side's photo endpoint), history: [{ from?, to, actor, note?, at }], refunds: [{ amountUah, result: "SUCCESS"|"FAILED"|"UNKNOWN", response? (brand and admin only), at }], createdAt, updatedAt }`. `ReturnSummary` = `{ id, status, type, reason, orderNumber, brandName, itemsCount, refundAmountUah, paymentMethod, items: [{ productName, size, color, quantity, exchangeSize?, exchangeColor? }], createdAt, updatedAt }`.

Letters (ADR-0034, the DEMO mail of ADR-0029: the backend log, `[DEMO MAIL]`, after the commit): the brand about a new request, the buyer about every status, with the brand's reason of a rejection.

| Endpoint | Access | Contract |
|---|---|---|
| `GET /api/returns/options?brandOrderId=` | buyer | `{ brandOrderId, orderNumber, brandName, deliveredAt, deadline, open, paymentMethod, returnShippingPayer, shippingPayerByReason: {REASON: "BUYER"\|"BRAND"}, photoRequiredFor: ["DEFECT","WRONG_ITEM"], items: [{ orderItemId, productName, size, color, photoUrl?, unitPriceUah, quantity, returnableQuantity, exchangeOptions: [{ variantId, size, color, stock? }] }] }` — who pays the shipping **before** the request is sent |
| `POST /api/returns` | buyer | `multipart/form-data`: part `request` (JSON `{ brandOrderId, type, reason, comment?, items: [{ orderItemId, quantity, exchangeVariantId? }] }`) + up to 3 parts `photos`; or the same JSON as `application/json` without photos → `201 ReturnDetails`. `400 RETURN_INVALID` (`fields.brandOrderId/type/reason/items/comment/photos`), `400 RETURN_PHOTO_REQUIRED` (`DEFECT`, `WRONG_ITEM` without a photo), `400 IMAGE_INVALID`, `409 RETURN_WINDOW_CLOSED` (not delivered, or 14 days after delivery are over), `409 RETURN_QUANTITY_EXCEEDED`, `409 EXCHANGE_VARIANT_UNAVAILABLE`, `429 TOO_MANY_REQUESTS` (> 3 a minute per buyer) |
| `GET /api/returns/eligible` | buyer | `[{ brandOrderId, orderNumber, brandName, deliveredAt, deadline, returnableQuantity }]`: the buyer's brand orders delivered ≤ 14 days ago with an item not yet in a request, newest delivery first |
| `GET /api/returns` | buyer | `ReturnSummary[]`, newest first |
| `GET /api/returns/{id}` | buyer | `ReturnDetails` |
| `POST /api/returns/{id}/cancel` | buyer | `REQUESTED`/`APPROVED` → `CANCELLED` (an approved exchange gives its stock back) |
| `POST /api/returns/{id}/ship-back` | buyer | `{ ttn }` (14 digits, spaces ignored) `APPROVED` → `SHIPPED_BACK`; `400 TTN_INVALID` |
| `POST /api/returns/{id}/dispute` | buyer | `{ comment? }` (≤ 500) `REJECTED` → `DISPUTE` |
| `POST /api/returns/{id}/close` | buyer | `REFUNDED`/`EXCHANGE_SHIPPED` → `CLOSED` |
| `GET /api/returns/{id}/photos/{imageId}` | buyer | the photo (private, `Cache-Control: no-store, private`); never served by `GET /api/images/{id}` (404) |
| `GET /api/cabinet/returns?status=` | brand | `ReturnSummary[]` of its own orders |
| `GET`/`PUT /api/cabinet/returns/settings` | brand | `{ returnShippingPayer, shippingPayerByReason, returnAddress? }`; `PUT { returnShippingPayer, returnAddress? }` where `returnAddress` = `{ recipient (≤ 100), phone (+380…, saved as +380XXXXXXXXX), city (≤ 200), warehouse (≤ 300) }`, all four or none (none removes it); `400 RETURN_INVALID` (`fields.returnShippingPayer`, `fields["returnAddress.recipient"]` …). No row = `BRAND_IF_DEFECT`, no address. A request keeps the payer it was made with |
| `GET /api/cabinet/returns/{id}` | brand | `ReturnDetails` |
| `POST /api/cabinet/returns/{id}/approve` | brand | `REQUESTED` → `APPROVED`; an exchange takes its stock, `409 OUT_OF_STOCK` when gone |
| `POST /api/cabinet/returns/{id}/reject` | brand | `{ reason }` (1–500) `REQUESTED` → `REJECTED`; `400 RETURN_INVALID` (`fields.reason`) |
| `POST /api/cabinet/returns/{id}/receive` | brand | «Річ отримано»: `SHIPPED_BACK` → `RECEIVED`; a card `RETURN` is then refunded through the brand's LiqPay (`action=refund`, the brand's keys) → `REFUNDED` or `REFUND_FAILED` (still `200`) |
| `POST /api/cabinet/returns/{id}/retry-refund` | brand | «Спробувати ще»: `REFUND_FAILED` → a new refund attempt |
| `POST /api/cabinet/returns/{id}/mark-refunded` | brand | «Кошти повернено», cash on delivery only: `RECEIVED` → `REFUNDED` |
| `POST /api/cabinet/returns/{id}/ship-exchange` | brand | `{ ttn }` `RECEIVED` (exchange) → `EXCHANGE_SHIPPED` |
| `GET /api/cabinet/returns/{id}/photos/{imageId}` | brand | as for the buyer |
| `POST /api/admin/login` | public | `{ email, password }` → `{ email }`, session of `ROLE_ADMIN`; `401 INVALID_CREDENTIALS` for any wrong field; the login limiter. No registration endpoint (`npm run admin:create`) |
| `POST /api/admin/logout` | admin | `204` |
| `GET /api/admin/returns?status=` | admin | `ReturnSummary[]` of every brand and buyer |
| `GET /api/admin/returns/{id}`, `…/photos/{imageId}` | admin | as above |
| `POST /api/admin/returns/{id}/resolve` | admin | `{ decision: "APPROVE"\|"REJECT", comment? }` `DISPUTE` → `APPROVED` / `CLOSED`; `400 RETURN_INVALID` (`fields.decision`) |

`GET /api/session` may now answer `accountType: "ADMIN"`. The deadlines job: `REQUESTED` 3 days → `DISPUTE` (actor `SYSTEM`); `REJECTED`, `REFUNDED`, `EXCHANGE_SHIPPED` 14 days → `CLOSED`.

New error codes: `RETURN_INVALID`, `RETURN_PHOTO_REQUIRED`, `RETURN_WINDOW_CLOSED`, `RETURN_QUANTITY_EXCEEDED`, `EXCHANGE_VARIANT_UNAVAILABLE`.

### 2.7. «Запитати бренд» — questions about a product (ADR-0035, Proposed)

Not behind a flag. JSON enums: `topic` `SIZE | MATERIAL | STOCK | DELIVERY | OTHER`; `status` `OPEN | ANSWERED | CLOSED`; `author` / `reporterType` `BUYER | BRAND`. Another account's thread or message is `404 NOT_FOUND`; a write to a closed thread is `409 INVALID_STATE`. Text: 1–1000 characters after trimming, plain text (no HTML; links and phones kept); `400 VALIDATION_FAILED` with `fields.text`. No new error codes.

`ProductRef` = `{ id, name, photoUrl?, priceUah, brandName }`. `QuestionMessage` = `{ id, author, text? (null when hidden), hidden, mine, reportedByMe, createdAt }`. `QuestionThread` = `{ id, product: ProductRef, topic, status, askedBy?, overdue, canReply, messages: QuestionMessage[], createdAt, updatedAt }`. `QuestionSummary` = `{ id, product, topic, status, askedBy?, lastMessage? (≤ 140 characters, null when hidden), lastAuthor, unread, overdue, messagesCount, createdAt, updatedAt }`. `askedBy` = «Олена К.» (first name + initial of the last), the first name alone, or `null` («Покупець»).

> **Private since 2026-12-21** (`V20270111_1200__questions_private.sql`): questions are seen only by their buyer, the product's brand and the administrator (reports). `GET /api/products/{id}/qa` and `PUT /api/cabinet/questions/{id}/public` are removed (no route: `404`); `isPublic` is gone from the JSON; existing threads were kept and made private.

| Endpoint | Access | Contract |
|---|---|---|
| `POST /api/questions` | buyer | `{ productId, topic?, text }` (no `topic` = `OTHER`) → `201 QuestionThread` (`OPEN`). `404` unknown or unpublished product; `400 VALIDATION_FAILED` (`fields.productId/topic/text`); `429 TOO_MANY_REQUESTS` (> 5 new questions an hour per buyer). The brand gets a demo mail |
| `GET /api/questions` | buyer | `QuestionSummary[]`, newest activity first; `unread` = a brand answer not opened yet |
| `GET /api/questions/unread-count` | buyer | `{ count }` — the badge of «Мої питання» |
| `GET /api/questions/{id}` | buyer | `QuestionThread`; opening it clears `unread` |
| `POST /api/questions/{id}/messages` | buyer | `{ text }` → `QuestionThread`; `ANSWERED` → `OPEN`; `409` when `CLOSED`; `429` (> 30 follow-ups an hour) |
| `POST /api/questions/messages/{messageId}/report` | buyer | `{ reason? ≤ 500 }` → `204`; only the brand's message in an own thread (own message → `400`); repeated = one report |
| `GET /api/cabinet/questions?filter=` | brand | `filter` `NEW` (default, `OPEN`) \| `ANSWERED` \| `CLOSED` → `QuestionSummary[]` of its own products; `NEW` lists the overdue ones first. `unread` = `OPEN`, `overdue` = `OPEN` and waiting > 24 h |
| `GET /api/cabinet/questions/counts` | brand | `{ open, answered, closed, overdue }` — the tabs and the menu badge (`open`) |
| `GET /api/cabinet/questions/{id}` | brand | `QuestionThread` |
| `POST /api/cabinet/questions/{id}/messages` | brand | `{ text }` → `QuestionThread` (`ANSWERED`); `409` when `CLOSED`. The buyer gets a demo mail (if it has an e-mail) |
| `POST /api/cabinet/questions/{id}/close` | brand | `OPEN`/`ANSWERED` → `CLOSED` |
| `POST /api/cabinet/questions/messages/{messageId}/report` | brand | as for the buyer, about the buyer's message |
| `GET /api/admin/question-reports?status=` | admin | `status` `OPEN` \| `RESOLVED` \| none → `[{ id, status, resolution? ("DISMISSED"\|"HIDDEN"), reporterType, reason?, createdAt, resolvedAt?, message: { id, author, text, hiddenAt?, createdAt }, questionId, topic, productId, productName, brandName, reportsCount }]`, open ones first |
| `POST /api/admin/question-reports/{id}/resolve` | admin | `{ action: "DISMISS"\|"HIDE" }` → `204`; `HIDE` hides the message for everyone and resolves every open report of it; `409 INVALID_STATE` when already resolved |

### 2.8. «Пошиття під мірки покупця» (2027-01-12, behind `fulla.checkout.enabled`)

A brand may sew a card to the buyer's own measurements, for a surcharge and in some days. The measurements are one fixed list, in centimetres (whole or half), each with its range (`ua.fulla.common.Measurements` = `frontend/src/shared/tailoring/measurements.ts`): `height` 120–220, `chest` 60–160, `waist` 50–150, `hips` 60–170, `sleeve` 40–80, `inseam` 50–100, `shoulders` 30–60; plus an optional comment for the brand (≤ 500 characters). A card's «Під мірки» line is one more variant of the card (`managed_by = 'tailor'`, size «Під мірки», no stock), so the cart, the order and the reservation treat it like a size; it is never in a list of sizes.

| Endpoint | Access | Notes |
|---|---|---|
| `GET /api/brand/products/{id}/tailoring` | brand (own card; another brand's → 404) | `TailoringSettings = { enabled, surchargeUah, leadTimeMinDays \| null, leadTimeMaxDays \| null, requiredMeasurements: string[] }` (keys in the list's order) |
| `PUT /api/brand/products/{id}/tailoring` | brand (own card, any status) | body = `TailoringSettings` → the stored settings. `enabled: true` needs `leadTimeMinDays` 1–365 ≤ `leadTimeMaxDays` ≤ 365 and at least one known measurement; `surchargeUah` 0–1 000 000. `400 TAILORING_INVALID` with `fields.surchargeUah / leadTimeMinDays / leadTimeMaxDays / requiredMeasurements`. Turning it off makes cart lines «під мірки» unavailable (`TAILORING_OFF`) |
| `GET /api/products/{id}/variants` | public | adds `tailoring?: { variantId, surchargeUah, leadTimeMinDays, leadTimeMaxDays, requiredMeasurements }` while the brand sews this card (left out otherwise); `variants` never lists the «Під мірки» line |
| `POST /api/cart/items` | public | for `tailoring.variantId` also `measurements: { <key>: number }` (every required key, in range) and `measurementComment?`; they replace what the line had (one line «під мірки» per card). `400 MEASUREMENTS_INVALID` with `fields["measurements.<key>"]` per missing / out-of-range / unknown key and `fields.measurementComment`; measurements on an ordinary size → `400 MEASUREMENTS_INVALID` (`fields.measurements`) |
| `PATCH /api/cart/items/{variantId}` | public | `{ quantity, measurements?, measurementComment? }`: «Змінити» of a line «під мірки» (same checks) |
| `GET /api/cart` | public | each `CartLine` adds `tailored: boolean`; a line «під мірки» also `measurements`, `measurementComment?`, `leadTimeMinDays`, `leadTimeMaxDays`, `requiredMeasurements`; its `priceUah` = the card's price + `surchargeUah` (also `oldPriceUah` during a sale). New `unavailableReason` values `TAILORING_OFF` (the brand stopped sewing it) and `MEASUREMENTS_REQUIRED` (the brand now asks a measurement the line lacks: «Змінити») |
| `POST /api/checkout/orders` | public | a line «під мірки» is ordered with its measurements, comment and the sewing days of that moment; lines with `TAILORING_OFF` / `MEASUREMENTS_REQUIRED` stay in the cart |
| `GET /api/me/orders/{number}`, `GET /api/checkout/orders/{number}`, `GET /api/brand/orders/{id}` | buyer / guest cookie / brand (own brand order only) | each item adds `tailored: boolean`; an item «під мірки» also `measurements`, `measurementComment?`, `leadTimeMinDays`, `leadTimeMaxDays`, and `size: "Під мірки"`. Nobody but the buyer and that brand reads them |
| `GET /api/me/measurements` | buyer | «Мої мірки»: `{ measurements: { <key>: number }, updatedAt? }`; `{}` and no `updatedAt` while none are saved |
| `PUT /api/me/measurements` | buyer | `{ measurements }`: any keys of the list, in range, at least one → the saved set (it replaces the old one). `400 MEASUREMENTS_INVALID` (`fields["measurements.<key>"]`). The card saves them when «Зберегти мірки в профілі» is ticked |
| `DELETE /api/me/measurements` | buyer | `204`; removes the saved set |

New error codes: `MEASUREMENTS_INVALID`, `TAILORING_INVALID`.

### 2.9. Product reviews — only from a received purchase (2026-12-21)

A review is written only by a buyer who **bought and received** the product: an order line of that product whose brand order is `DELIVERED` (`brand_orders.status = 'delivered'`). The review is tied to that order line (`product_reviews.order_item_id`, `V20270113_1200__reviews_verified_purchase.sql`) — «Покупка підтверджена» — and takes its size. Still **one review per buyer and product**: a repeat order of the same product changes the one review, it gives no second one; an order line carries at most one review. Reviews written before were kept: the ones matching a received purchase were tied to it and marked, the others stay unmarked (and may still be changed by their author; once deleted, a new one needs a purchase).

`ReviewFit` = `TRUE_TO_SIZE | RUNS_SMALL | RUNS_LARGE`. `Review` = `{ id, author? (first name; null → «Покупець»), rating 1–5, text, sizeLabel? (the purchased size of a verified review), fit?, verifiedPurchase, createdAt, updatedAt, brandReply?, brandRepliedAt?, mine }` — nothing of the order (number, line, delivery) or the buyer's contacts. `PurchasedItem` = `{ orderItemId, orderNumber, productId, productName, photoUrl?, sizeLabel, deliveredAt?, rating? }` (the buyer's own data only).

| Endpoint | Access | Contract |
|---|---|---|
| `GET /api/products/{id}/reviews?sort=&cursor=` | public | `sort` `new` (default) \| `best` \| `worst` → `{ summary: { count, average?, fit: { TRUE_TO_SIZE, RUNS_SMALL, RUNS_LARGE } }, items: Review[] (≤ 10), nextCursor? }`; published reviews only |
| `GET /api/products/{id}/reviews/mine` | buyer | the buyer's own `Review`; `404` when there is none |
| `PUT /api/products/{id}/reviews/mine` | buyer | `{ rating, text, fit? }` → `Review` (created or changed). `404` unknown or unpublished product; **`403 REVIEW_NOT_PURCHASED`** without a received purchase (not bought, bought but not delivered, cancelled) unless the buyer already has a review of it; `400 VALIDATION_FAILED` (`fields.rating/text/fit`; text 1–1000 after trimming); `422 REVIEW_TEXT_REJECTED`; `429 TOO_MANY_REQUESTS` (> 10 writes an hour) |
| `DELETE /api/products/{id}/reviews/mine` | buyer | `204`; `404` when there is none |
| `GET /api/me/reviewable` | buyer | «Що я можу оцінити»: `{ toReview: PurchasedItem[] (received lines without a review, one per product, the latest delivery first; products no longer published left out), reviewed: PurchasedItem[] (lines whose product the buyer reviewed, with its rating) }` |

New error code: `REVIEW_NOT_PURCHASED`.

### 2.10. «Реклама на FULLA» — advertising requests (2026-12-24)

The form of `/advertise`; the table is `advertise_requests` (`V20270114_1200__advertise_requests.sql`). It keeps only the fields below, the time of the consent and the time of the request: no IP address and no account. `AdFormat` = `HOME_BANNER | FEED_BOOST | WEEKLY_LOOK | MENU_SELECTION | INSTAGRAM`.

| Endpoint | Access | Contract |
|---|---|---|
| `POST /api/advertise-requests` | public (CSRF) | `{ brandName (2–50), contactName (1–50), email, phone? (stored as E.164), formats: AdFormat[] (≥ 1), message (1–1000), privacyAccepted: true }` → `204`. Any wrong field: `400 VALIDATION_FAILED` with `fields`. More than 3 a minute from one IP address: `429 TOO_MANY_REQUESTS` |
| `GET /api/admin/advertise-requests` | admin | the 200 newest, newest first: `[{ id, brandName, contactName, email, phone?, formats, message, createdAt }]` |

---

## 3. Errors

### 3.1. Single error format

Every non-2xx response from `/api` has this body (ADR-0005), produced by one `@RestControllerAdvice`:

```json
{
  "error": {
    "code": "CARD_INVALID_URL",
    "message": "productUrl must start with http:// or https://",
    "fields": { "productUrl": "CARD_INVALID_URL" }
  }
}
```

| Field | Meaning |
|---|---|
| `code` | Stable machine code from §3.2. The frontend shows `messages.uk.ts[code]`. |
| `message` | English, for developers and logs only. **Never shown to users.** |
| `fields` | Optional. Map *request field → code*, so the form highlights the right input (US-22.1 S2 "підсвічує проблемне поле", US-25.1 S2 "біля некоректного поля"). |

Rules:
- **One request → one top-level `code`.** If several fields fail, `code` is the first in the order of the form; `fields` lists all of them.
- The frontend keeps all entered data on any 4xx (US-21 S2, US-02 S2, US-21.1 S2, US-03 S2).
- Login errors say which field is wrong, one at a time (ADR-0018, amends US-21.1 CL / US-03 CL); registration stays neutral (`409 EMAIL_TAKEN_OR_INVALID`).

### 3.2. Error code dictionary

Ukrainian texts are copied from the stories and live **only** in `frontend/src/shared/messages.uk.ts`. "—" means no story gives a text yet (Q-08).

| HTTP | Code | When | UI text (uk) | Source |
|---|---|---|---|---|
| 400 | `VALIDATION_FAILED` | Malformed JSON, wrong types, > 500 IDs | — (generic) | ADR-0005, ADR-0012 |
| 400 | `EMAIL_TAKEN_OR_INVALID` | Email not `name@domain.tld` (e.g. no `@`) | «Цей email вже використовується або має некоректний формат» | US-21 S2, US-02 S2 |
| 409 | `EMAIL_TAKEN_OR_INVALID` | Email already registered for this account type (unique index, also under a race) | same text as above | US-21 S2, US-02 S2, ADR-0009 |
| 400 | `PASSWORD_TOO_SHORT` | Password < 8 (or > 72, Q-11) | — | US-21 CL, US-02 CL |
| 401 | `INVALID_CREDENTIALS` | Kept in the dictionary; no longer returned by the brand login since ADR-0018 | «Невірний email або пароль» | US-21.1 S2, US-03 S2 |
| 401 | `EMAIL_NOT_FOUND` | Login: no account with this email (`fields.email`); checked first | «Акаунт з такою поштою не знайдено» (+ «Зареєструватися») | ADR-0018 |
| 401 | `WRONG_PASSWORD` | Login: the email exists, the password is wrong or missing (`fields.password`) | «Неправильний пароль» (next to «Забули пароль?») | ADR-0018 |
| 401 | `BRAND_NAME_MISMATCH` | Brand login: right email and password, the brand name differs (`fields.brandName`) | «Назва бренду не збігається з вказаною при реєстрації» | ADR-0018 |
| 401 | `NAME_MISMATCH` | Buyer login (planned): right email and password, the name differs (`fields.name`) | «Імʼя не збігається з вказаним при реєстрації» | ADR-0018 |
| 401 | `UNAUTHENTICATED` | No session on a Brand/Buyer endpoint; client redirects to the right login page | — (redirect, no text) | US-21.1 CL, ADR-0008 |
| 403 | `FORBIDDEN` | Session of the other account type; missing/invalid CSRF token | — | ADR-0006 |
| 404 | `NOT_FOUND` | Unknown ID, another brand's card or image | — | INV-07, Q-04 |
| 400 | `PROFILE_INVALID` | Brand name empty or not 2–50; website not `https://` with a domain or > 2048 (`fields.websiteUrl`, register and profile); logo of an unsupported type; both upload and URL; logo URL not `https://` | «Вкажіть назву бренду та завантажте зображення у форматі JPG, PNG або WEBP» | US-22.1 S2 |
| 409 | `CONSENT_LOCKED` | Request sets `consentGiven: false` after consent was given | — (checkbox is disabled in the UI) | A-08 |
| 409 | `PROFILE_INCOMPLETE` | Card create/edit while the brand name is not saved | — (the «Додати товар» entry is hidden) | US-22.1 CL, US-25.1 CL |
| 400 | `IMAGE_INVALID` | Upload not PNG/JPG/WEBP by magic bytes, or > 5 MB | — (form-dependent, Q-08) | US-22.1 S2, US-25.1 CL, ADR-0007 |
| 400 | `CARD_INVALID_NAME` | Product name empty or > 100 | — | US-25.1 CL |
| 400 | `CARD_INVALID_PRICE_OR_PHOTO` | Price ≤ 0, not an integer, text, > upper bound; or no photo; photo URL not `https://` | «Вкажіть коректну ціну більше нуля та додайте фотографію товару» | US-25.1 S2 |
| 400 | `CARD_INVALID_URL` | Product URL empty, without `http://`/`https://`, or no host (e.g. «сукня») | «Введіть повне посилання на сторінку товару, що починається з https:// або http://» | US-26 S2 |
| 409 | `CARD_NOT_EDITABLE` | `PUT` on a Published card | — (edit is hidden while Published) | A-06 |
| 409 | `CONSENT_REQUIRED` | Publish while the brand has not given consent | «Для показу товарів на платформі необхідно підтвердити згоду на демонстрацію матеріалів бренду» | US-22.2 S2, US-31 S2 |
| 409 | `PUBLISH_FIELDS_MISSING` | Publish of a draft without name/photo/price/URL (defensive; drafts are complete by construction) | «Заповніть усі обов'язкові поля картки (назва, фото, ціна, посилання) перед публікацією» | US-31 CL, S2 note |
| 409 | `INVALID_STATE` | Publish a Published card, unpublish a Draft (e.g. a double click) | — (UI refetches the list) | ADR-0005, ADR-0009 |

Outside the 400–409 range, same envelope:

| HTTP | Code | When | Source |
|---|---|---|---|
| 400 | `LOGIN_INVALID` | Buyer registration: `login` is neither a valid email nor a valid phone number (ADR-0016) | «Введіть email або номер телефону у форматі +380…» | ADR-0016 |
| 409 | `FAVORITES_LIMIT_REACHED` | `POST /api/me/favorites`: the buyer already has their limit of favourites (120, 220 with FULLA+) and every new ID was refused | «Вподобане заповнене. Видаліть кілька товарів, щоб додати нові.» | ADR-0012 (limits) |
| 409 | `SITE_NOT_SET` | `POST /api/brand/site/verify` (or, in demo mode, `POST /api/brand/import`) while the profile has no `websiteUrl` | ADR-0017 |
| 409 | `SITE_VERIFICATION_FAILED` | Neither the email domain, the meta tag nor the file proves ownership (or the website changed during the check) | ADR-0017 |
| 502 | `SITE_UNREACHABLE` | Verify: the site could not be read at all (also a host on a non-public address). In `ImportStatus.errorCode`: the import could not read the site | ADR-0017 |
| 403 | `SITE_NOT_VERIFIED` | `POST /api/brand/import` before the site of the current `websiteUrl` is verified (outside demo mode); a deliberate exception to «403 = wrong account type or CSRF only» | ADR-0017 |
| — | `SITE_ROBOTS_DISALLOWED` | `ImportStatus.errorCode` only: robots.txt forbids `FULLA-bot` the pages with products | ADR-0017 |
| — | `NO_PRODUCTS_FOUND` | `ImportStatus.errorCode` only: no feed, Shopify or JSON-LD products of clothing in UAH | ADR-0017 |
| — | `FEED_FORMAT_UNSUPPORTED` | `ImportStatus.errorCode` only (2026-12-02): the brand's feed was read but is neither a Google Merchant / Facebook XML feed nor a Rozetka / Prom YML (since ADR-0017 addendum (2): CSV, HTML, another XML root) | ADR-0017 |
| 400 | `CSV_INVALID` | `POST /api/brand/import/csv`: no file, over 1 MB, not text, no header row of the template, no product rows, over 1000 rows (a header without a required column is a `200` report instead) | ADR-0017 addendum (3) |
| 429 | `IMPORT_TOO_FREQUENT` | `POST /api/brand/import` less than 10 min after the last start, or while one runs | ADR-0017 |
| 409 | `PRODUCT_NOT_ON_SITE` | `POST /api/brand/products/{id}/publish` of a card the brand's site no longer lists («Немає на сайті»); UI text «Цього товару більше немає на сайті бренду» | ADR-0017 |
| — | `IMPORT_FAILED` | `ImportStatus.errorCode` only: an unexpected error or a restart interrupted the import | ADR-0017 |
| 400 | `RESET_CODE_INVALID` | `POST /api/buyer/password-reset/confirm`: the code is wrong, expired (15 min), already used or replaced by a newer one, tried 5 times, or the email has no account | «Код неправильний або застарів. Перевірте його або запросіть новий» (PROVISIONAL) | DEMO reset by code (2026-12-02) |
| 400 | `RETURN_INVALID` | Returns (§2.6): a field of the request, a reason to reject, a decision or the brand's setting is wrong; see `fields` | ADR-0034 |
| 400 | `RETURN_PHOTO_REQUIRED` | `POST /api/returns`: «Брак» or «Прийшов не той товар» without a photo | ADR-0034 |
| 409 | `RETURN_WINDOW_CLOSED` | `POST /api/returns`: the brand order is not delivered, or 14 days after delivery are over | ADR-0034 |
| 409 | `RETURN_QUANTITY_EXCEEDED` | `POST /api/returns`: more items than were bought and are not in another request | ADR-0034 |
| 409 | `EXCHANGE_VARIANT_UNAVAILABLE` | `POST /api/returns`: the exchange size / colour is not another variant of the same product in stock | ADR-0034 |
| 403 | `REVIEW_NOT_PURCHASED` | `PUT /api/products/{id}/reviews/mine`: the buyer has no received purchase of the product (and no review of it yet); a deliberate exception to «403 = wrong account type or CSRF only» | §2.9 |
| 400 | `MEASUREMENTS_INVALID` | `POST /api/cart/items`, `PATCH /api/cart/items/{id}`, `PUT /api/me/measurements`: a required measurement is missing, out of its range or unknown, or the comment is over 500 characters (`fields["measurements.<key>"]`, `fields.measurementComment`); measurements on an ordinary size | §2.8 |
| 400 | `TAILORING_INVALID` | `PUT /api/brand/products/{id}/tailoring`: surcharge, sewing days or measurements not valid (see `fields`) | §2.8 |
| 429 | `TOO_MANY_REQUESTS` | > ~10 login/register attempts per minute per IP (also password-reset requests and confirms); also a second site check of a brand within 30 s; > 3 new return requests per minute per buyer | ADR-0006, Q-13, ADR-0017 |
| 503 | `SERVICE_UNAVAILABLE` | DB unreachable; feed/«Вподобане» show retry, local favourites kept | `integrations.md` §4 |

Texts that the frontend shows **without** an API error (pure UI states), for completeness: «Ви переглянули всі доступні речі» (US-08.1), «У вас поки немає збережених речей» (US-16 S2), «Тимчасово недоступно на сайті бренду» (US-19 S2, `available: false`), «Зображення не завантажилося — перевірте файл або посилання на фото перед публікацією» (US-25.2 S2, image `onerror` in preview).

---

## 4. Examples (non-trivial endpoints only)

### 4.1. `POST /api/brand/products` — create a draft (US-25.1 S1, S2; US-26 S2)

Request:
```json
{
  "name": "Лляна сукня міді",
  "category": "dresses",
  "priceUah": 2400,
  "photoImageId": "6f1c2b0e-8a7d-4c1e-9b0a-2f4d5e6a7b8c",
  "photoUrl": null,
  "productUrl": "https://brand-site.ua/linen-dress"
}
```
Exactly one of `photoImageId` / `photoUrl` is set. The brand comes from the session, not the body.

`201 Created`:
```json
{
  "id": "0b9e7c52-1d3a-4f6e-8c2b-5a4d3e2f1a0b",
  "name": "Лляна сукня міді",
  "brandName": "Lileya",
  "priceUah": 2400,
  "photoUrl": "/api/images/6f1c2b0e-8a7d-4c1e-9b0a-2f4d5e6a7b8c",
  "productUrl": "https://brand-site.ua/linen-dress",
  "category": "dresses",
  "status": "DRAFT",
  "publishedAt": null,
  "createdAt": "2026-11-03T10:15:00Z"
}
```

`400 Bad Request` — price `-500` and URL «сукня» (US-25.1 S2 + US-26 S2 at once):
```json
{
  "error": {
    "code": "CARD_INVALID_PRICE_OR_PHOTO",
    "message": "priceUah must be > 0; productUrl must be an absolute http(s) URL",
    "fields": {
      "priceUah": "CARD_INVALID_PRICE_OR_PHOTO",
      "productUrl": "CARD_INVALID_URL"
    }
  }
}
```

### 4.2. `POST /api/brand/products/{id}/publish` — the publish gate (US-31 S1, S2; US-22.2 S2)

No request body. Implemented as one conditional `UPDATE` (ADR-0009, [`data-model.md`](data-model.md) §3).

`200 OK`:
```json
{
  "id": "0b9e7c52-1d3a-4f6e-8c2b-5a4d3e2f1a0b",
  "status": "PUBLISHED",
  "publishedAt": "2026-11-03T10:20:41Z",
  "...": "other card fields as in 4.1"
}
```

`409 Conflict` — the brand has not given consent:
```json
{
  "error": {
    "code": "CONSENT_REQUIRED",
    "message": "Brand consent is required before publishing"
  }
}
```
The card stays `DRAFT` and does not appear in `GET /api/feed`.

### 4.3. `POST /api/me/favorites` — merge on login (US-03 S1)

State before: the account holds A, B, C, D, E; the laptop's browser holds E, F (anonymous likes). Right after `POST /api/buyer/login` the client sends its local set:

Request:
```json
{ "productIds": ["<E>", "<F>"] }
```

`200 OK` — the server set after `INSERT … ON CONFLICT DO NOTHING`, oldest first:
```json
{ "productIds": ["<A>", "<B>", "<C>", "<D>", "<E>", "<F>"] }
```
The client **replaces** its local `favoriteIds` with this list: 6 items, E once, counter 6. Sending the same body again returns the same list (retry-safe). A single like while logged in is the same call with one ID.

### 4.4. `GET /api/products?ids=…` — «Вподобане» with an unpublished card (US-16, US-19 S2, ADR-0009)

`GET /api/products?ids=0b9e7c52-…,9a8b7c6d-…`

`200 OK`:
```json
{
  "items": [
    {
      "id": "0b9e7c52-1d3a-4f6e-8c2b-5a4d3e2f1a0b",
      "name": "Лляна сукня міді",
      "brandName": "Lileya",
      "priceUah": 2400,
      "photoUrl": "/api/images/6f1c2b0e-8a7d-4c1e-9b0a-2f4d5e6a7b8c",
      "productUrl": "https://brand-site.ua/linen-dress",
      "available": true
    },
    {
      "id": "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
      "name": "Сорочка з вишивкою",
      "brandName": "Lileya",
      "priceUah": 3100,
      "photoUrl": "https://cdn.brand-site.ua/shirt.webp",
      "productUrl": "https://brand-site.ua/product?id=42",
      "available": false
    }
  ]
}
```
Card 1: the button opens `https://brand-site.ua/linen-dress?utm_source=fulla` in a new tab (US-32 S1). Card 2 is unpublished: the button is inactive with «Тимчасово недоступно на сайті бренду». Had it been available, the link would be `…/product?id=42&utm_source=fulla` (US-32 S2). Names, brand and price are **current** values, not the values at the time of the like (A-11).
