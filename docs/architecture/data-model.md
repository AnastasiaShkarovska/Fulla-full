# FULLA — Data Model (MVP)

**Audience:** whoever writes the Flyway migrations and the `JdbcClient` repositories.
**Sources:** ADR-0004 (Postgres, conventions), ADR-0006 (accounts), ADR-0007 (images), ADR-0009 (concurrency SQL), ADR-0012 (favourites); domain rules in [`domain-model.md`](domain-model.md).
**Conventions (ADR-0004):** `snake_case` tables, `uuid` primary keys (`gen_random_uuid()`), `created_at`/`updated_at` as `timestamptz` (UTC), price as `integer` UAH, `bytea` for images (never JPA `@Lob`/`oid`). One migration per change, named `V20261103_1200__create_products.sql`.
**Not in the DB:** server sessions (in memory, ADR-0006) and the anonymous buyer session (browser localStorage, ADR-0008).

---

## 1. ER diagram

```mermaid
erDiagram
    brand_accounts ||--|| brand_profiles : "1:1, created together"
    brand_accounts ||--o{ products : owns
    brand_accounts ||--o{ images : "uploaded_by (Q-03)"
    images |o--o{ products : photo_image_id
    images |o--o{ brand_profiles : logo_image_id
    buyer_accounts ||--o{ favorites : has
    products ||--o{ favorites : "liked as"

    brand_accounts {
        uuid id PK
        varchar email UK
        varchar password_hash
        timestamptz created_at
    }
    brand_profiles {
        uuid brand_id PK,FK
        varchar contact_name "null = registered before 2026-11-30"
        varchar name "null = Incomplete"
        uuid logo_image_id FK
        varchar logo_url
        varchar website_url
        timestamptz consent_given_at
        text consent_text
        timestamptz updated_at
    }
    products {
        uuid id PK
        uuid brand_id FK
        varchar name
        integer price_uah
        uuid photo_image_id FK
        varchar photo_url
        varchar product_url
        varchar status
        timestamptz published_at
        timestamptz created_at
        timestamptz updated_at
    }
    images {
        uuid id PK
        uuid uploaded_by FK
        varchar content_type
        integer size_bytes
        bytea bytes
        timestamptz created_at
    }
    buyer_accounts {
        uuid id PK
        varchar email UK "null if phone"
        varchar phone UK "E.164, null if email"
        varchar display_name "required for new rows"
        text_array avatar_items "ADR-0023"
        date birth_date "optional, ADR-0027"
        varchar password_hash
        timestamptz created_at
    }
    buyer_password_reset_codes {
        uuid id PK
        uuid buyer_id FK
        varchar code_hash "BCrypt"
        int failed_attempts "0..5"
        timestamptz created_at
        timestamptz expires_at "created_at + 15 min"
        timestamptz used_at "null = open"
    }
    favorites {
        uuid buyer_id PK,FK
        uuid product_id PK,FK
        timestamptz created_at
    }
```

---

## 2. Tables

### 2.1. `brand_accounts` (US-21, US-21.1)

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `id` | `uuid` | no | PK, `gen_random_uuid()` | ADR-0004 |
| `email` | `varchar(254)` | no | `UNIQUE`; `CHECK (email = lower(btrim(email)))`; `CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')` | US-21 CL, ADR-0009 |
| `password_hash` | `varchar(72)` | no | BCrypt string (60 chars) | ADR-0006 |
| `created_at` | `timestamptz` | no | `now()` | ADR-0004 |

### 2.2. `brand_profiles` (US-22.1, US-22.2)

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `brand_id` | `uuid` | no | PK, FK → `brand_accounts(id)` | A-03 |
| `contact_name` | `varchar(50)` | yes | `CHECK (contact_name IS NULL OR char_length(btrim(contact_name)) BETWEEN 1 AND 50)` (`brand_profiles_contact_name_length`); no default | US-21 («Ваше імʼя», required at registration by Bean Validation `@DisplayName(required = true)`), editable in the profile («Контактна особа»); migration `V20261130_1200`. On the profile, not on `brand_accounts`: it is data the brand fills in and edits with the name and website, while `brand_accounts` keeps only the login data. Nullable without a default: brands registered before the migration keep `NULL` (a made-up value would look real); a profile save without it keeps the stored value, so they keep working until they fill it in. Not part of the derived state (§ domain-model 4.1) |
| `name` | `varchar(50)` | yes | `CHECK (name IS NULL OR char_length(btrim(name)) BETWEEN 2 AND 50)`; `NULL` = state Incomplete | US-22.1 CL |
| `logo_image_id` | `uuid` | yes | FK → `images(id)` | US-22.1 CL, ADR-0007 |
| `logo_url` | `varchar(2048)` | yes | `CHECK (logo_url IS NULL OR logo_url LIKE 'https://%')` | US-22.1 CL |
| `website_url` | `varchar(2048)` | yes | `CHECK (website_url IS NULL OR website_url LIKE 'https://%')` (`brand_profiles_website_url_https`); the domain rule is in Bean Validation (`@WebsiteUrl`) | US-21 (entered at registration, required there), US-22.1 (editable); never requested by the server (A-15); migration `V20261126_1200` |
| — | | | `CHECK (logo_image_id IS NULL OR logo_url IS NULL)` — at most one logo source | US-22.1 CL |
| `consent_given_at` | `timestamptz` | yes | `NULL` = no consent | US-22.2 S1, A-17 |
| `consent_text` | `text` | yes | exact text shown at the time of consent | A-17, NFR-14 |
| — | | | `CHECK ((consent_given_at IS NULL) = (consent_text IS NULL))` | A-17 |
| — | | | `CHECK (consent_given_at IS NULL OR name IS NOT NULL)` — no consent without a name | US-22.2 S1 Given |
| `created_at`, `updated_at` | `timestamptz` | no | `now()` | ADR-0004 |

The profile state is **derived**, not stored: `name IS NULL` → Incomplete; `consent_given_at IS NULL` → Active; else Consented.

### 2.3. `products` (US-25.1, US-26, US-31)

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `id` | `uuid` | no | PK | ADR-0004 |
| `brand_id` | `uuid` | no | FK → `brand_accounts(id)` | INV-07 |
| `name` | `varchar(100)` | no | `CHECK (char_length(btrim(name)) BETWEEN 1 AND 100)` | US-25.1 CL |
| `price_uah` | `integer` | no | `CHECK (price_uah > 0 AND price_uah <= 1000000)` (upper bound: Q-11) | US-25.1 CL, A-13 |
| `photo_image_id` | `uuid` | yes | FK → `images(id)` | US-25.1 CL |
| `photo_url` | `varchar(2048)` | yes | `CHECK (photo_url IS NULL OR photo_url LIKE 'https://%')` | US-25.1 CL |
| — | | | `CHECK ((photo_image_id IS NULL) <> (photo_url IS NULL))` — exactly one photo source | US-25.1 CL, S2 |
| `product_url` | `varchar(2048)` | no | `CHECK (product_url ~* '^https?://[^/\s]+')` | US-26 CL |
| `status` | `varchar(10)` | no | `CHECK (status IN ('draft','published'))`, default `'draft'` | US-25.1 CL, US-31 CL |
| `published_at` | `timestamptz` | yes | `CHECK ((status = 'published') = (published_at IS NOT NULL))` | ADR-0009 |
| `first_published_at` | `timestamptz` | yes | Set by the **first** publication only (`COALESCE(first_published_at, now())`), never reset; index `products_first_published_at_idx` (`DESC`, non-null). «Новинки»: new while within 14 days | ADR-0036 |
| `created_at`, `updated_at` | `timestamptz` | no | `now()` | ADR-0004 |

No `brand_name` column: it is joined from `brand_profiles` (INV-03). No delete is ever issued (US-31 CL), so FKs need no `ON DELETE` rule.

Brand site import (ADR-0017, migration `V20261201_1200`), in addition to its columns from `V20261129_1200`:

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `missing_since` | `timestamptz` | yes | `CHECK (missing_since IS NULL OR (brand_id IS NOT NULL AND external_id IS NOT NULL))` (`products_missing_only_brand_imported`); `CHECK (missing_since IS NULL OR status = 'draft')` (`products_missing_is_draft`) | «Немає на сайті»: set when a complete sync no longer lists the brand's imported card, cleared when it is listed again. The publish `UPDATE`s also require `missing_since IS NULL` |
| `removed_from_list_at` | `timestamptz` | yes | `CHECK (removed_from_list_at IS NULL OR missing_since IS NOT NULL)` (`products_removed_needs_missing`) | «Прибрати зі списку»: hidden from the cabinet list; cleared when the card is listed again. The list also leaves out cards with `missing_since` older than 30 days. The row is never deleted |

Clothing categories (ADR-0019, migrations `V20261203_1200` + Java data migration `V20261203_1210`):

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `category` | `varchar(20)` | no | default `'other'`; `CHECK (category IN (…the 13 keys below…))` (`products_category_known`) | Every card, also demo-imported ones. Guessed by `CategoryClassifier` on import (the source's own category data first, then the name); chosen by the brand in the cabinet form. Existing cards were filled once from their names (`V20261203_1210`) |
| `category_set_manually` | `boolean` | no | default `false`; `CHECK (NOT category_set_manually OR brand_id IS NOT NULL)` (`products_category_manual_brand_only`) | `true` when the brand chose the category itself: `POST /api/brand/products` with `category`, or `PUT` with a `category` that differs from the stored one. Imports (ADR-0014, ADR-0017) never change such a category |

**Category list** (fixed; key → name shown to buyers and brands, in this display order):

| Key | Name |
|---|---|
| `tops` | Футболки й топи |
| `shirts` | Сорочки й блузи |
| `knitwear` | Светри, худі й світшоти |
| `dresses` | Сукні |
| `skirts` | Спідниці |
| `trousers` | Штани й джинси |
| `shorts` | Шорти |
| `jackets` | Піджаки й жакети |
| `outerwear` | Верхній одяг (пальта, куртки) |
| `suits` | Костюми й комплекти |
| `jumpsuits` | Комбінезони |
| `home` | Білизна й домашній одяг |
| `other` | Інше |

The same list lives in the Java enum `ProductCategory` and in `frontend/src/shared/categories.ts` (names in `messages.uk.ts`). Adding a category: see ADR-0019.

Brand CSV import (ADR-0017 addendum (3), migration `V20261217_1200`, confirmed by the product owner before it, 2026-12-02):

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `import_kind` | `varchar(10)` | yes | `CHECK (import_kind IS NULL OR import_kind IN ('site', 'csv'))` (`products_import_kind_known`); existing brand cards with `external_id` were set to `'site'` | Where a brand's imported card comes from: its site (`external_id` = the product URL path) or its CSV file (`external_id` = «Артикул»). NULL for hand-made and demo-imported cards. «Немає у файлі» (`missing_since`) touches only `'csv'` cards, «Немає на сайті» and the automatic site sync only `'site'` ones |
| `old_price_uah` | `integer` | yes | `CHECK (old_price_uah IS NULL OR (old_price_uah > 0 AND old_price_uah <= 1000000))` (`products_old_price_range`) | «Стара ціна» of the file. «Higher than the price» is checked by the import, not by a CHECK (a later hand edit of the price must not fail). Stored, not shown to buyers |
| `extra_photo_urls` | `text[]` | no | default `'{}'`; `CHECK (cardinality(extra_photo_urls) <= 4)` (`products_extra_photo_urls_count`); each `https://`, checked by the import | «Фото 2…5» of the file. `photo_url` stays the card's one photo («Фото 1»). Stored, not shown to buyers |

Changed by the same migration: `products_import_columns` — a brand's card has `external_id`, `import_kind` and `last_synced_at` all set or all NULL, and `source_url` exactly when `import_kind = 'site'` (a demo-imported card has `import_kind` NULL); `products_brand_external_uk` is now `UNIQUE (brand_id, import_kind, external_id)`, so an «Артикул» never collides with a site path. A CSV card takes every field from the file on each upload (the file wins: `edited_fields` stays empty, `category_set_manually = true`).

### 2.4. `images` (ADR-0007)

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `id` | `uuid` | no | PK | ADR-0007 |
| `uploaded_by` | `uuid` | no | FK → `brand_accounts(id)` | Q-03 (proposal) |
| `content_type` | `varchar(20)` | no | `CHECK (content_type IN ('image/png','image/jpeg','image/webp'))` | US-22.1 CL |
| `size_bytes` | `integer` | no | `CHECK (size_bytes BETWEEN 1 AND 5242880)` | US-22.1 CL, US-25.1 CL |
| `bytes` | `bytea` | no | — | ADR-0004, ADR-0007 |
| `created_at` | `timestamptz` | no | `now()` | |

Rows are never updated (immutable cache). Orphans (replaced logos/photos) are kept; cleanup is postponed (ADR-0007).

### 2.5. `buyer_accounts` (US-02, US-03)

The columns and checks of `brand_accounts` (§2.1), and since migration `V20261127_1200` (ADR-0016) a buyer registers by email **or** phone, with an optional name. Separate table, so the same email may exist in both (ADR-0012).

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `email` | `varchar(254)` | **yes** (was `no`) | `UNIQUE`; normalized and format CHECKs as before (they pass for NULL) | US-02 |
| `phone` | `varchar(16)` | yes | `UNIQUE`; `CHECK (phone ~ '^\+[1-9][0-9]{7,14}$')` — E.164, normalized by the server (`LoginId`) before every insert; not verified by SMS | ADR-0016 |
| `display_name` | `varchar(50)` | yes (column) | `CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 50)`; since `V20261128_1200` also `CHECK (display_name IS NOT NULL) NOT VALID` — required for every new or changed row, while accounts created when the name was optional (NULL) are left as they are | ADR-0016 |
| — | | | `CHECK (email IS NOT NULL OR phone IS NOT NULL)` — at least one way to log in; both are allowed, so a phone can later be added to an email account | ADR-0016 |
| `avatar_items` | `text[]` | no | `DEFAULT '{}'`; IDs of the items the avatar wears, checked by the service against the static catalogue (`AvatarCatalog`: known IDs, one per slot, `head` ✕ `costume`) before every write; replaced as a whole | ADR-0023 (migration `V20261208_1200`) |
| `birth_date` | `date` | yes | `CONSTRAINT buyer_accounts_birth_date_ck CHECK (birth_date >= DATE '1900-01-01')`; "not in the future" moves daily and is enforced by the service (`@BirthDate`) and the zod schema. NULL = not given; never asked at registration. Replaces `birth_year` (ADR-0024): migration `V20261216_1400` set every saved year to 1 January of that year and dropped the old column | ADR-0027 (migration `V20261216_1400`) |

Nothing else about a buyer is stored (NFR-19, amended by ADR-0023, ADR-0026 and ADR-0027): the login, the password hash, the name, the liked product IDs, the IDs of the avatar's items, only if the buyer enters it the date of birth, and the hashes of their password reset codes (§2.9).

### 2.6. `favorites` (US-02, US-03, US-09)

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `buyer_id` | `uuid` | no | FK → `buyer_accounts(id)` | ADR-0012 |
| `product_id` | `uuid` | no | FK → `products(id)` | ADR-0012 |
| `created_at` | `timestamptz` | no | `now()` | |
| — | | | `PRIMARY KEY (buyer_id, product_id)` | INV-04 |

---

### 2.7. `brand_store_cities` and the city directory (2026-11-30)

Cities where a brand has shops or showrooms. No row = the brand sells online only.

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `brand_id` | `uuid` | no | FK → `brand_accounts(id)`; PK `(brand_id, city_key)` | the session's brand |
| `city_key` | `varchar(40)` | no | `CHECK (city_key ~ '^[a-z][a-z0-9-]{1,39}$')`; a key of the city directory (checked by `BrandProfileService`, not by a FK) | `PUT /api/brand/profile` `storeCities` |
| `created_at` | `timestamptz` | no | `now()` | |

The table is a set: a profile save with `storeCities` makes it exactly that set (rows not in it are removed, new ones inserted, the rest untouched); `null` keeps it. At most 30 per brand. Imported demo brands (`source_brands`) have no store cities.

**City directory — one source:** `frontend/src/shared/cities.json`. The frontend imports it directly (no extra request, the header shows the remembered place at once); Maven copies the same file to the backend classpath (`pom.xml` `<resources>`), where `ua.fulla.common.CityDirectory` checks the keys and sorts them. Structure:

- `regions[]`: `{ key, name, shortName, in }` — 24 oblasts and **м. Київ** as its own region (`kyiv-city`), e.g. `{ "key": "lvivska", "name": "Львівська область", "shortName": "Львівська обл.", "in": "у Львівській обл." }`;
- `cities[]`: `{ key, name, regionKey, in }` — the regional centre and up to ~5 of the largest cities per region, e.g. `{ "key": "lviv", "name": "Львів", "regionKey": "lvivska", "in": "у Львові" }`. `in` is the locative for «Магазин у Львові».

Directory order (regions as listed, cities inside each) is the order of `storeCities` in every response. **A city is added only by editing `cities.json`** (new unique key, never reused for another place); removing a key needs a data migration of `brand_store_cities` first. Keys are lowercase Latin; names follow the current official names (Червоноград → «Шептицький (Червоноград)», so both are found by search).

The buyer's chosen place (all of Ukraine, a region or a city) is **not** stored on the server: it lives in the browser (`fulla.city.v1`, `shared/cities.ts`), never in the URL (NFR-19).

### 2.8. `brand_clicks` — popularity of brands (2026-12-02)

Daily click counters per brand, for the order of the «Бренди» tiles on the home page (`api.md` §2.2, `POST /api/brands/clicks`, `clicks30d` of `GET /api/brands`). A click = a tap on a brand tile or «Перейти на сайт бренду». Migration `V20261215_1200__brand_clicks.sql`.

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `brand_key` | `varchar(100)` | no | PK `(brand_key, day)`; the catalogue's brand key (`BrandKey`, the same as `key` of `GET /api/brands`), only of a brand listed there (checked by `BrandListService`, not by a FK: a key covers registered and source brands alike) | `POST /api/brands/clicks` `key`, normalised |
| `day` | `date` | no | the UTC date of the database clock | |
| `clicks` | `integer` | no | `0`; `CHECK (clicks >= 0)` | |

**No personal data:** no session, IP address, email or buyer ID — only the brand, the day and a count (NFR-19). A click is one statement: `INSERT … ON CONFLICT (brand_key, day) DO UPDATE SET clicks = brand_clicks.clicks + 1`. Rows are never deleted (no `DELETE` on business tables); `clicks30d` sums the days `day > today − 30` (today and the 29 days before it). Repeated clicks are dropped by the browser (one per brand and day per tab session, `shared/brandClicks.ts`); the server limits the requests per IP address in memory (`fulla.brands.max-clicks-per-minute`, 30), like the search.

`firstSeenAt` of `GET /api/brands` needs no column: it is `brand_accounts.created_at` for a registered brand, `source_brands.created_at` for an imported brand and `catalog_sources.created_at` for a marketplace source (ADR-0020); owners with the same brand key take the earliest.

### 2.9. `buyer_password_reset_codes` (2026-12-02, DEMO: the email is not sent)

One row per 6-digit reset code of a buyer (migration `V20261218_1200`, which also drops `buyer_password_reset_tokens` of `V20261216_1410` / ADR-0026: the links are replaced by codes). **DEMO:** no email is sent; `DemoPasswordResetMailer` writes the code to the backend log, and in profile `dev` the API returns it (api.md §2.3). The code itself is never stored; rows are never deleted.

| Column | Type | Null | Constraint / default | Source |
|---|---|---|---|---|
| `id` | `uuid` | no | PK, `gen_random_uuid()` | |
| `buyer_id` | `uuid` | no | FK → `buyer_accounts(id)`; partial index `buyer_password_reset_codes_buyer_idx ON (buyer_id) WHERE used_at IS NULL` | |
| `code_hash` | `varchar(100)` | no | BCrypt hash of the code (the app's `PasswordEncoder`) | |
| `failed_attempts` | `integer` | no | `0`; `CHECK (failed_attempts BETWEEN 0 AND 5)`; at 5 the code no longer works | |
| `created_at` | `timestamptz` | no | `now()` | |
| `expires_at` | `timestamptz` | no | `now() + 15 min` (`fulla.password-reset.code-ttl`); `CHECK (expires_at > created_at)` | |
| `used_at` | `timestamptz` | yes | NULL = open; set when the code is used, when a newer code is asked for | |

**T-19 (code-enforced):** a code works once, for 15 minutes and for at most 5 wrong tries — in one transaction the buyer's open code (`used_at IS NULL AND expires_at > now() AND failed_attempts < 5`) is read `FOR UPDATE`; a wrong code → `failed_attempts + 1` (committed) and `400 RESET_CODE_INVALID`; the right one → `used_at = now()`, the new password hash, every session of the buyer ends. No open code or unknown email → `400 RESET_CODE_INVALID`.

## 3. Unique constraints and indexes

| Table | Index | Kind | Serves |
|---|---|---|---|
| `brand_accounts` | `email` | `UNIQUE` | Registration race (US-21 S2, NFR-04); login lookup (US-21.1) |
| `buyer_accounts` | `email` | `UNIQUE` | Same for buyers (US-02 S2, US-03) |
| `favorites` | `(buyer_id, product_id)` | PK | No duplicates, `ON CONFLICT DO NOTHING`; `GET /api/me/favorites` by prefix |
| `products` | `(published_at, id) WHERE status = 'published'` | partial B-tree | `GET /api/feed` order (ADR-0009) |
| `products` | `(brand_id, created_at DESC)` | B-tree | Cabinet product list (US-25.1 S1, US-21.1 S1) |
| `products` | `search_vector` | GIN | Product search, full text (ADR-0025, migration `V20261211_1200`) |
| `products` | `search_text gin_trgm_ops` | GIN (pg_trgm) | Product search, misspelt words by trigram word similarity (ADR-0025) |
| `images` | `uploaded_by` | B-tree | Ownership check when a card/profile references an image (Q-03) |
| `brand_clicks` | `(brand_key, day)` | PK | One counter per brand and day (upsert); `clicks30d` (2026-12-02) |

`GET /api/products?ids=…` uses the PK. At demo scale (A-20) nothing else is needed.

---

### 3.3. Search columns of `products` (ADR-0025, 2026-12-01)

Extensions `pg_trgm` and `unaccent` (PostgreSQL contrib; in the embedded Postgres and in Neon). Two derived columns, never shown to anyone:

| Column | Type | Null | Content |
|---|---|---|---|
| `search_vector` | `tsvector` | yes | `'simple'` config over normalised words (`common/SearchText`): weight **A** the name and its Latin transliteration skeleton, **B** the category's names and synonyms (`SearchSynonyms.CATEGORY_WORDS`), **C** colour names and material, **D** the description (first 3 000 characters) |
| `search_text` | `text` | yes | Normalised name + skeleton + category words + colours + material, for pg_trgm word similarity |

Written by `ProductRepository` after every statement that may change name, category, colours, material or description (create/edit draft, both brand-import statements, the demo-import upsert) — no trigger. Filled for existing rows by the Java migration `V20261211_1210`. The brand and collection names are not copied (INV-03): the search matches them at query time.

### 3.4. Report columns of `brand_imports` (ADR-0017, addendum 2026-12-02)

Migration `V20261212_1200` (confirmed by the product owner before it) adds to `brand_imports` (the per-brand import state of `V20261129_1200`), all `integer NOT NULL DEFAULT 0`, `CHECK (… >= 0)` (`brand_imports_report_counts`), written when a run ends (since `V20261218_1300` no longer reset when it starts: a `304` keeps the last report):

| Column | Meaning |
|---|---|
| `total_count` | Products the listing names (the feed: every product group, clothing or not) |
| `imported_count` | Of them, in FULLA now: new, changed or unchanged cards |
| `skipped_not_clothing` | Not clothing (bags, shoes, jewellery, underwear …) |
| `skipped_sold_out` | New but not in stock: never added |
| `skipped_not_uah` | Price not in UAH |
| `skipped_no_photo` | No `https://` photo |
| `skipped_other` | Anything else: no name, price or link, an ID too long, a database refusal |

Migration `V20261213_1200` (ADR-0017 addendum (2), confirmed by the product owner before it) widens `brand_imports_method` to `CHECK (method IS NULL OR method IN ('feed', 'yml', 'shopify', 'sitemap'))`: `yml` = the brand's feed was a Rozetka / Prom YML. No new column.

The old counts (`found_count`, `created_count`, `updated_count`, `skipped_count`, `hidden_count`) stay as they were. `error_code` may also be `FEED_FORMAT_UNSUPPORTED` (no schema change).

### 3.5. Conditional requests of the brand's feed (ADR-0017, addendum 2026-12-02 (4))

Migration `V20261218_1300` (confirmed by the product owner before it, 2026-12-02) adds to `brand_imports`:

| Column | Type | Meaning |
|---|---|---|
| `feed_etag` | `varchar(300) NULL` | `ETag` of the feed as last downloaded and imported in full; sent back as `If-None-Match` |
| `feed_last_modified` | `varchar(100) NULL` | `Last-Modified` of it, the HTTP date as received; sent back as `If-Modified-Since` |
| `feed_validated_url` | `varchar(2048) NULL` | The feed URL both belong to; another `feedUrl` in the profile → nothing is sent |
| `feed_fetched_at` | `timestamptz NULL` | When that feed was downloaded and imported («Фід не змінювався з …») |
| `feed_not_modified` | `boolean NOT NULL DEFAULT false` | The last run got `304 Not Modified`: nothing read or re-imported |

`CHECK`s: `brand_imports_feed_validated_url_https` (`feed_validated_url LIKE 'https://%'`) and `brand_imports_feed_validators` (no validators or fetch time without `feed_validated_url`). Written only after a successful import from the feed (a run that read Shopify or the sitemap clears them); a failed run leaves them. `304` sets `status = 'done'`, `finished_at` and `last_success_at` to now and `feed_not_modified = true`; `method` and the counts stay those of the last import, the cards are not touched (`last_synced_at` unchanged, nothing marked «Немає на сайті»). Every other finish sets `feed_not_modified = false`. Since this migration a run's start no longer resets `method` or the counts.

---

## 4. Invariants the schema cannot express

These are enforced in the service/repository code, **inside one transaction** where noted. Each must have a repository test on embedded Postgres (ADR-0011).

| # | Invariant | Why the schema can't | Where and how |
|---|---|---|---|
| T-1 | **Publish only with consent** (INV-02, US-22.2 CL, US-31 S2) | Cross-table condition at the moment of the change | One statement: `UPDATE products SET status='published', published_at=now(), updated_at=now() WHERE id=:id AND brand_id=:brand AND status='draft' AND EXISTS (SELECT 1 FROM brand_profiles WHERE brand_id=:brand AND consent_given_at IS NOT NULL)`. 0 rows → re-read the card and profile to choose `NOT_FOUND` / `INVALID_STATE` / `CONSENT_REQUIRED` (ADR-0009). |
| T-2 | **Create a card only with a brand name** (INV-11, US-22.1 CL, US-25.1 CL) | Cross-table condition | `INSERT INTO products (…) SELECT … FROM brand_profiles WHERE brand_id=:brand AND name IS NOT NULL`; 0 rows → `PROFILE_INCOMPLETE`. |
| T-3 | **Published cards are read-only** (INV-10, A-06) | A CHECK can't see the old row | `UPDATE products SET … WHERE id=:id AND brand_id=:brand AND status='draft'`; 0 rows → re-read → `NOT_FOUND` or `CARD_NOT_EDITABLE`. |
| T-4 | **Unpublish only from Published** (US-31 CL) | Transition, not a value | `UPDATE … SET status='draft', published_at=NULL WHERE id=:id AND brand_id=:brand AND status='published'`; 0 rows → `NOT_FOUND`/`INVALID_STATE`. |
| T-5 | **Consent is one-way for the brand** (INV-09, A-08) | Would need a trigger (we don't use triggers) | Profile `UPDATE` writes `consent_given_at = COALESCE(consent_given_at, :nowIfGiven)` and the same for `consent_text`; a request with `consentGiven=false` when already given → `CONSENT_LOCKED` before the update. |
| T-6 | **Operator consent withdrawal unpublishes everything** (R-P10, INV-02) | Two tables must change together | `ops` command, one transaction: `UPDATE brand_profiles SET consent_given_at=NULL, consent_text=NULL …; UPDATE products SET status='draft', published_at=NULL WHERE brand_id=:brand AND status='published'`. |
| T-7 | **Ownership** (INV-07) | The DB doesn't know who is calling | Every brand query has `AND brand_id = :sessionBrandId`; the brand ID comes from the session principal, never from the request body. |
| T-8 | **A card/profile may reference only the brand's own image** (Q-03) | FK checks existence, not owner | Before insert/update: `SELECT 1 FROM images WHERE id=:img AND uploaded_by=:brand`, else `NOT_FOUND`. |
| T-9 | **Registration creates account + empty profile together** (US-21 CL) | Two inserts | One transaction: insert `brand_accounts`, insert `brand_profiles(brand_id, contact_name, name, website_url)`. `DuplicateKeyException` (SQLState 23505) → `409 EMAIL_TAKEN_OR_INVALID`. Then log in. |
| T-10 | **Email normalized before insert/lookup** (ADR-0009) | The CHECK only rejects un-normalized values; it doesn't normalize | Service: `email.strip().toLowerCase(Locale.ROOT)` before every insert and login query. |
| T-11 | **Favourites merge ignores unknown IDs and is idempotent** (ADR-0012, US-03 S1) | The FK would *reject* the whole statement on one unknown ID | `INSERT INTO favorites (buyer_id, product_id) SELECT :buyer, p.id FROM products p WHERE p.id = ANY(:ids) ON CONFLICT DO NOTHING`, then `SELECT product_id … ORDER BY created_at`. Max 500 IDs per request (validated before SQL). |
| T-12 | **Exact formats** (US-21, US-02, US-26) | Regex CHECKs are coarse | Bean Validation is the authority: email `name@domain.tld`, `@HttpUrl` = `java.net.URI` parses, scheme `http`/`https`, non-empty host. The DB CHECKs are a safety net only. |
| T-13 | **Image type by magic bytes, size ≤ 5 MB** (ADR-0007) | The DB sees only the declared `content_type` | `images` service sniffs the first bytes (PNG `89 50 4E 47`, JPEG `FF D8 FF`, WEBP `RIFF….WEBP`) and sets `content_type` itself; multipart limit 5 MB. |
| T-14 | **Like/skip once per card on a device** (INV-05, US-10 S2) | Not server data at all | Frontend reducer in `features/feed/session.ts`, keyed by card ID. |
| T-19 | **A password reset code works once, for 15 minutes and for at most 5 wrong tries** (DEMO reset by code) | Expiry is relative to now; "used" and the counter are state changes | `SELECT … FROM buyer_password_reset_codes WHERE buyer_id = :b AND used_at IS NULL AND expires_at > now() AND failed_attempts < 5 … FOR UPDATE`, then either `failed_attempts + 1` (wrong code, committed despite the 400) or `used_at = now()` + the new password hash, in one transaction (`PasswordResetService.confirmReset`); the row lock makes two parallel confirms with one code wait, and the second finds no open code. → `400 RESET_CODE_INVALID`. |

---

## 5. Planned: demo catalogue import (ADR-0014, Proposed, profile `dev` only)

> **Plan, not schema yet.** Nothing below exists until the migration is written and ADR-0014 is accepted. Until then, §1–§4 are the authority. Sections §1–§4 still describe the brand-facing model; the import adds a second, account-less way to own a card.

The server fetches three configured sources (Всі. Свої XML feed, One By One, Cher'17) **only in the `dev` profile**. This is an exception to A-15 ("the server never fetches brand URLs") for the local demo. Photos are never copied: imported cards use `photo_url` (brand `https://` URL).

### 5.1. New table `catalog_sources`

| Column | Type | Null | Constraint / default | Why |
|---|---|---|---|---|
| `id` | `uuid` | no | PK, `gen_random_uuid()` | ADR-0004 |
| `code` | `varchar(30)` | no | `UNIQUE`; `CHECK (code ~ '^[a-z0-9-]+$')` — `vsisvoi`, `onebyone`, `cher17` | Key used by the config in `application-dev.yml` |
| `base_url` | `varchar(2048)` | no | `CHECK (base_url LIKE 'https://%')` | Host allow-list for SSRF checks |
| `last_run_at` | `timestamptz` | yes | `NULL` = never ran | 6-hour gate survives restarts (T-18) |
| `last_run_status` | `varchar(10)` | yes | `CHECK (last_run_status IN ('ok','partial','skipped','failed'))` | Unpublish of missing items only after `ok` (T-16) |
| `logo_url` | `varchar(2048)` | yes | `CHECK (logo_url IS NULL OR logo_url LIKE 'https://%')` | Site logo URL for the brand tile, dev only; never the image itself (ADR-0014, ADR-0015; migration `V20261125_1200`) |
| `marketplace_name` | `varchar(50)` | yes | `CHECK (marketplace_name IS NULL OR char_length(btrim(marketplace_name)) BETWEEN 2 AND 50)` (same rule as `brand_profiles.name`); `NULL` = every source brand is a brand of its own | ADR-0020 (2026-12-05, migration `V20261205_1200`): the source is a marketplace shown as **one brand** with this name (Всі. Свої → «Всі. Свої»); its `source_brands` are the brand's **collections** |
| `created_at` | `timestamptz` | no | `now()` | |

Rows are inserted by the importer on first start, not by the migration, so the migration contains no site URLs. Since ADR-0020 the insert is `INSERT … ON CONFLICT (code) DO UPDATE SET marketplace_name = EXCLUDED.marketplace_name`: the importer (`CatalogImporter.marketplaceName()`) decides it on every start; the URL and run data of an existing row are kept.

### 5.2. New table `source_brands` — brands without accounts

| Column | Type | Null | Constraint / default | Why |
|---|---|---|---|---|
| `id` | `uuid` | no | PK | |
| `source_id` | `uuid` | no | FK → `catalog_sources(id)` | A brand name is unique only within its source |
| `name` | `varchar(50)` | no | `CHECK (char_length(btrim(name)) BETWEEN 2 AND 50)` — same rule as `brand_profiles.name` | `brandName` on the card (INV-03: still joined, never stored on the card) |
| `created_at` | `timestamptz` | no | `now()` | |
| — | | | `UNIQUE (source_id, name)`; `UNIQUE (id, source_id)` (target for the composite FK below) | |

One row for One By One ("One By One") and one for Cher'17 ("CHER'17"). Всі. Свої is a marketplace, so it has one row per `g:brand` value (SMPL underwear, Barricade, Garrt…). A missing or implausible `g:brand` (equal to the product type, e.g. «Капелюх») maps to the fallback name «Всі. Свої». Source brands have no email, password, profile, logo or consent row; they can't log in. Since ADR-0020 the rows of a marketplace source (`catalog_sources.marketplace_name` set) are shown as **collections** of that one brand, not as brands; the feed still takes turns by `source_brand_id`.

### 5.3. Changes to `products`

| Column | Type | Null | Constraint | Filled by |
|---|---|---|---|---|
| `brand_id` | `uuid` | **yes** (was `no`) | — | Brand cabinet only |
| `source_id` | `uuid` | yes | FK → `catalog_sources(id)` | Importer |
| `source_brand_id` | `uuid` | yes | FK `(source_brand_id, source_id)` → `source_brands(id, source_id)` (the brand must belong to the same source) | Importer |
| `external_id` | `varchar(100)` | yes | `UNIQUE (source_id, external_id)` | Importer: Всі. Свої `g:item_group_id`; One By One / Cher'17 canonical product URL path |
| `last_synced_at` | `timestamptz` | yes | — | Importer, every successful upsert |
| `stock_checked_at` | `timestamptz` | yes | — | Since `V20261214_1200` (ADR-0014 addendum (3)): when the demo import last read the items left per size from the card's product page (Всі. Свої). NULL = never: the card's `sizes[].quantity` then follows its source exactly; set = a quantity the feed doesn't state is kept while the size is in stock (T-15). Not in the API |
| `sizes` | `jsonb` | yes | `CHECK (sizes IS NULL OR jsonb_typeof(sizes) = 'array')`; shape `[{"label":"M","available":true}]`, in site order; optional `"quantity": n` (integer ≥ 0, 2026-11-26) only when the source states the exact number of items left in that size — absent = unknown, never stored as `null` or guessed; `0` implies `available: false`; an unavailable size never keeps a positive count; a label repeated on the page gets no count. No migration: rows without the key read as unknown (`ProductSize`) | Importer (Всі. Свої: one feed item per size; others: HTML via Jsoup) |
| `colors` | `jsonb` | yes | `CHECK (colors IS NULL OR jsonb_typeof(colors) = 'array')`; shape `[{"name":"бежевий","hex":"#D9C4A5"}]`; `hex` is `null` when the name isn't in the importer's fixed name → hex table | Importer |
| `material` | `varchar(500)` | yes | plain text, e.g. «Віскоза 95%, Еластан 5%» | Importer |
| `description` | `text` | yes | `CHECK (description IS NULL OR char_length(description) <= 5000)`; **plain text only** (HTML stripped by Jsoup) | Importer |

New table-level checks:
- `CHECK ((brand_id IS NULL) <> (source_brand_id IS NULL))` — a card has exactly one owner: an account brand or a source brand.
- `CHECK ((source_id IS NULL) = (source_brand_id IS NULL) AND (source_id IS NULL) = (external_id IS NULL) AND (source_id IS NULL) = (last_synced_at IS NULL))` — import columns are all set or all empty.
- `CHECK (source_id IS NULL OR photo_url IS NOT NULL)` — imported cards never use `images` (no copies, ADR-0007).

Unchanged: `name` 1–100 chars (the importer trims longer names at a word boundary), `price_uah` 1…1 000 000 (rounded to whole UAH; an item outside the range is skipped), `product_url` as given by the source (no UTM; the client adds it), `status`/`published_at` checks, the feed index. Sizes, colours, material and description are **not** returned by any endpoint (US-13…US-15 are Out of Scope, `api.md`).

`brandName` for every read = `COALESCE(bp.name, cs.marketplace_name, sb.name)` via `LEFT JOIN brand_profiles bp ON bp.brand_id = p.brand_id LEFT JOIN source_brands sb ON sb.id = p.source_brand_id LEFT JOIN catalog_sources cs ON cs.id = p.source_id` (INV-03 still holds). `collectionName` (ADR-0020) = `sb.name` only when `cs.marketplace_name` is set and differs from `sb.name` (the fallback brand «Всі. Свої» has no collection); otherwise none.

### 5.4. New invariants (code-enforced)

| # | Invariant | Where and how |
|---|---|---|
| T-15 | **Imported card upsert** goes through `ProductService` (only `ua.fulla.products` changes status). | One statement per item: `INSERT … ON CONFLICT (source_id, external_id) DO UPDATE SET name, price_uah, photo_url, product_url, sizes, colors, material, description, last_synced_at, updated_at`. Available item → `status='published'`, `published_at = COALESCE(products.published_at, now())` (an existing card keeps its feed position), `first_published_at = COALESCE(products.first_published_at, now())` (ADR-0036: never reset, also not by a Draft in between). Not available (no size in stock / `OutOfStock`) → `status='draft'`, `published_at=NULL`. The conflict target only matches rows with `source_id`, so brand cards are never touched. |
| T-16 | **Items gone from the source are unpublished, never deleted.** | Only after a run with status `ok`: `UPDATE products SET status='draft', published_at=NULL, updated_at=now() WHERE source_id=:src AND status='published' AND NOT (external_id = ANY(:seenIds))`. Skipped after `partial`/`failed`, so a network error doesn't empty the feed. |
| T-17 | **Brand cabinet can't see or change imported cards.** | Already true: every brand query filters `brand_id = :sessionBrandId` (T-7), and imported rows have `brand_id IS NULL`. Cover with a repository test. |
| T-18 | **At most one run per source per 6 hours**, even across restarts. | The run is claimed by a conditional update: `UPDATE catalog_sources SET last_run_at=now() WHERE code=:code AND (last_run_at IS NULL OR last_run_at < now() - interval '6 hours')`; 0 rows → skip (ADR-0009 style, no check-then-act). |

Exceptions, valid **only** for rows with `source_id`: T-1 (publish needs consent) and T-2 (create needs a brand name in `brand_profiles`) don't apply; T-3 (published = read-only) binds brand edits, not the sync in T-15.

### 5.5. Migration plan (not written yet)

One file, e.g. `V20261118_1000__add_catalog_import.sql` (timestamp chosen when it is written), together with the repository code and tests (§4.3 of `CLAUDE.md`):

1. `CREATE TABLE catalog_sources` (§5.1).
2. `CREATE TABLE source_brands` (§5.2) with `UNIQUE (source_id, name)` and `UNIQUE (id, source_id)`.
3. `ALTER TABLE products ALTER COLUMN brand_id DROP NOT NULL`.
4. `ALTER TABLE products ADD COLUMN` `source_id`, `source_brand_id`, `external_id`, `last_synced_at`, `sizes`, `colors`, `material`, `description`.
5. Add the FKs (`source_id`, composite `(source_brand_id, source_id)`), `UNIQUE (source_id, external_id)` and the three checks from §5.3. Existing rows pass all of them (brand cards: `brand_id` set, import columns `NULL`).
6. No index changes: `products_feed_idx` serves both kinds of cards; the unique constraint indexes `(source_id, external_id)`.

Tests on embedded Postgres: upsert is idempotent (same item twice → one row); price change updates the row and keeps `published_at`; out-of-stock → draft; missing after an `ok` run → draft, after `partial` → unchanged; brand `GET /api/brand/products` never lists imported cards; the 6-hour claim lets only one of two parallel claims through; each new check rejects a bad row.
