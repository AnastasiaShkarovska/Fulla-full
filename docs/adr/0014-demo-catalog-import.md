# ADR-0014: Demo catalogue import from configured brand/shop sites (dev profile only)

## Status
Proposed — 2026-11-17; revised 2026-11-25 (source site logo URL, see «Images» and ADR-0015); revised 2026-11-30 (sources are a list in `application-dev.yml`; single-brand sites use the generic importer of ADR-0017; Gunia Project added, see «Addendum 2026-11-30»); revised 2026-11-30 (Gepur, Andre Tan and Mamakazala added; optional `sitemap-path`, the `andre-tan` page rules, duplicates read once, see «Addendum 2026-11-30 (2)»); revised 2026-12-01 (no cap of 5 products per brand; a cap per Всі. Свої collection; the logo is read before the products, see «Addendum 2026-12-01»). Note 2026-11-25: in profile `dev` the brand site import of ADR-0017 also runs without the ownership check (demo mode, same «local only, never published» rule as here); in `prod`/`ops` that check is always required. Partially overrides A-15 ("the server never fetches brand URLs"), **only** for the local demo (profile `dev`). For every other profile and for the brand-facing product, A-15, ADR-0009 and the Out-of-Scope list (US-23, US-24, US-27…US-30) stay as they are. Needs the team lead's decision: it changes scope, adds a dependency and a second interface besides `ImageStore`.

## Context
The demo feed needs realistic cards from real Ukrainian brands. Without them it runs on the dev seeder (≥ 4 fake brands, ~30 cards). The research in `parsing-research.md` (17.11.2026, not in git) checked six sites. Three are cheap and predictable to read:

| Source | What it offers | robots.txt |
|---|---|---|
| **Всі. Свої** — `https://vsisvoi.ua` (a marketplace of Ukrainian brands) | XML feed `/facebook-feed.xml` (Google Merchant format): title, price, image, link, brand, colour, size, availability, material; one item per size, grouped by `item_group_id` | `/facebook-feed.xml` explicitly allowed |
| **One By One** — `https://onebyone.ua` (OpenCart) | `sitemap.xml` with product URLs; JSON-LD `Product` (name, description, image, price, availability); sizes and composition in HTML | product pages allowed; `?page=`, filters, search disallowed |
| **Cher'17** — `https://cher17.com` (Laravel) | `sitemap.xml` (`/product/…` mixed with category URLs); JSON-LD `Product` (name, brand, images, description, `AggregateOffer.lowPrice`); sizes in HTML | `/product/…` allowed; `/cart`, `/order`, `*/price` disallowed |

Rejected by the research: Lacoste (Next.js/Akinon, data in the RSC stream, JSON-LD not confirmed), Natali Bolgar (no JSON-LD `Product`, HTML only), Guess (Cloudflare challenge returns 403 even on robots.txt; no Ukrainian domain; not a Ukrainian brand).

Constraints: no account and no budget; local laptop demo (ADR-0010); no Docker; the site is never published. Imported photos and texts belong to the brands, and they have **not** given consent (US-22.2).

## Options
1. **Keep only the seeder and hand-made cards (status quo).**
   \+ Zero risk; A-15 is untouched.
   − The demo looks synthetic; filling ~150 realistic cards by hand takes about a day of manual work.
2. **One-off manual export: fetch once, commit a JSON/SQL fixture.**
   \+ No network code in the app.
   − Data goes stale in days (prices, stock); brand content gets committed to git (copyright); refreshing means repeating the whole manual job.
3. **A dev-only scheduled importer with three strict source adapters (chosen).**
   \+ Fresh, real data; respects robots.txt; nothing is published or stored beyond links and text fields.
   − New network code, a parser dependency, and schema additions for data the MVP UI doesn't show.

## Decision
Option 3, with these binding rules:

- **Scope:** a fixed list of sources in `application-dev.yml` (`fulla.import.sources`), never entered through the API or UI. No endpoint triggers an import. Originally three (Всі. Свої feed, One By One, Cher'17); since 2026-11-30 further single-brand sites are added by config only (see the addendum).
- **Profile:** the importer beans exist only under `@Profile("dev")` and `fulla.import.enabled=true` (default `false`, so tests and offline starts don't touch the network). `@EnableScheduling` sits on the importer's own config class. No importer code runs in `ops`, `prod` or tests.
- **Not published:** the demo with imported cards runs on the laptop / same Wi-Fi only. The optional Render + Neon deploy (ADR-0010) and `cloudflared` links are **not** used while imported data is in the DB.
- **robots.txt:** fetched first in each run; the group for our User-Agent token, else `*`; longest-match `Allow`/`Disallow` with `*` and `$`. A disallowed URL is skipped, never retried another way. If robots.txt can't be read (non-2xx other than 404, or a timeout), the source is skipped for this run.
- **Politeness:** one request at a time per host, **≥ 2 s** between requests; honest User-Agent `FULLA-demo-importer/0.1` (no personal contact data); timeout 15 s; no retries in the same run; a response with 403/429/challenge stops the source for this run.
- **Frequency:** a source is refreshed **at most once per `fulla.import.min-run-interval`**: **6 hours** by default, **1 hour** in `application-dev.yml`, never below **10 minutes** (a smaller value is raised to 10 min). `last_run_at` is stored in the DB and the interval is bound as a query parameter of the conditional `UPDATE` (T-18), so restarting the backend doesn't trigger a new fetch. Why configurable: during development and before a demo the team needs fresher data (prices, stock) and a quicker check of importer changes than once per 6 h allows, while other environments keep the conservative default without code changes. The 10-minute floor keeps the load on the brands' sites small whatever is configured: at most 100 requests per source per run, ≥ 2 s apart.
- **Volume:** at most **50 products per source**, plus a hard cap of 100 HTTP requests per source per run.
- **Images:** never downloaded or copied. `photo_url` is the brand's `https://` URL as-is (ADR-0007, URL variant); a missing image shows the placeholder (NFR-10).
- **Site logo (data, revised 2026-11-25):** after the products, if the request cap allows, each run reads the source's home page once more (same fetcher: robots.txt, ≥ 2 s pause, caps) and stores only the **URL** of the site's logo in `catalog_sources.logo_url` (`https://` only): JSON-LD `Organization.logo` → `<link rel="apple-touch-icon">` → `og:image` → favicon. The image is never fetched or copied. `GET /api/brands` returns it only in profile `dev` and only for a single-brand source (ADR-0015); a page without a logo keeps the last URL found.
- **SSRF and safety:** only `https`; every fetched URL must have the configured source host (also after redirects, max 3); body size cap (feed 30 MB, pages 3 MB); XML parsed with StAX, DTD/external entities off; HTML descriptions turned into plain text (no HTML ever reaches the client).
- **Dependency:** add **Jsoup** (`org.jsoup:jsoup`) for HTML parsing only (size lists, JSON-LD `<script>` extraction, HTML → text). HTTP goes through the JDK `java.net.http.HttpClient`; JSON through Jackson (already in Spring Web); XML through JDK StAX. No other new libraries.
- **Card ownership:** imported cards belong to a *source brand* (no account, no login, no consent record). Card status still changes **only** in `ua.fulla.products`: the importer calls `ProductService`, never `ProductRepository`. Schema plan: `data-model.md` §5.
- **Feed:** imported cards are ordinary `PublicCard`s (`api.md`). The extra fields (sizes, colours, material, description) are stored but **not** added to the API or shown, because US-13…US-15 stay Out of Scope until a separate decision.

## Addendum 2026-11-30: more single-brand sources by config only
- **Config:** `fulla.import.sources` is a list; each entry has `code`, `url`, `brand-name` and an optional `type` (`generic` by default; `vsisvoi-feed`, `one-by-one`, `cher17` keep the three original adapters unchanged). A new single-brand site needs only `code`, `url` and `brand-name`; no Java code.
- **Validation at start:** `code` must match `^[a-z0-9-]+$` and be ≤ 30 characters (the `catalog_sources` `CHECK` and column); `url` must be an `https://` origin (no user info, path, query or fragment); `brand-name` 2–50 characters, required except for the marketplace feed; a code may appear only once. An invalid entry stops the start of the `dev` backend. Never rename a code: cards are keyed by `(source, external_id)`.
- **Importer:** a `generic` source is read by `GenericSiteImporter` (ADR-0017): Shopify `/products.json`, else `/sitemap.xml` (+ index) → product pages → JSON-LD `Product`; prices in UAH only. Like One By One and Cher'17 it stores at most 5 products per run (`MAX_PRODUCTS_PER_BRAND`), so one brand doesn't fill the feed. The site logo is read as for the other single-brand sources («Images» above, ADR-0015).
- **Limits unchanged:** dev only, robots.txt, `https` only, ≥ 2 s between requests, ≤ 50 products and ≤ 100 requests per source and run, ≥ 10 min between runs, no image copies, never published.
- **Shopify currency:** `/products.json` has no currency and gives the store's base currency. A source is added only after a product page shows `Shopify.currency` / JSON-LD `priceCurrency` = `UAH` with rate 1.0. Brands that sell abroad often run a separate UAH store on a Ukrainian domain.
- **Sources added:**

| Code | Source | Method | Checked 2026-11-30 |
|---|---|---|---|
| `gunia` | **Gunia Project** — `https://guniaproject.com.ua` (Shopify, store `gunia-store-ua`) | `products.json` | robots.txt allows `/products`; UAH, rate 1.0; ~250 products listed, ~70 of them clothing (the rest ceramics, jewellery, décor). `guniaproject.com` is a separate USD store and is **not** used |

- **Rejected on 2026-11-30** (Gepur and Andre Tan were added later the same day, see «Addendum 2026-11-30 (2)»): Gepur (`/sitemap.xml` redirects to a 404, products are only in `/xml/sitemap_uk.xml`, which the generic importer doesn't read; all four checked product pages, including the newest, have JSON-LD `availability` OutOfStock, so the cards would stay Draft); Arber (403), Litkovska (EUR), Andre Tan (invalid markup), Voronin (no shop), Kristina Mamedova, Anna October, Sleeper, Ksenia Schnaider; Monosuit (USD), GUDU (EUR), Poustovit (EUR), Chereshnivska (GBP), Yasya Minochkina (EUR), Ruslan Baginskiy (USD, hats).

## Addendum 2026-11-30 (2): Gepur, Andre Tan, Mamakazala
- **Config:** a `generic` source may name its product sitemap with `sitemap-path` (a plain path on the source's own origin, e.g. `/xml/sitemap_uk.xml` from robots.txt; validated at start like `code` and `url`) when `/sitemap.xml` doesn't list the products. A fourth markup adapter, `type: andre-tan` (`JsonLdSitemapImporter.Site.ANDRE_TAN`), joins One By One and Cher'17.
- **Andre Tan page rules:** the JSON-LD of an Andre Tan product page has no `url` and lists only the «similar products» carousel, so the generic reading took the wrong product. A JSON-LD `Product` is used only when its `url`, `@id` or offer `url` is the page (or its canonical URL); otherwise the page's main block is read: `itemtype=schema.org/Product` microdata (`h1[itemprop=name]`, offer `price` / `priceCurrency` = UAH / `availability`), the first gallery photo, sizes from the main form's `data-stock`, colour, «Склад». A page without gallery photos (the shop's «no image» picture) gives no card; the trailing model code (« — 43058») is cut from the name.
- **Duplicates:** within one run a product is read once: a page or listing entry whose `external_id`, canonical URL or SKU (JSON-LD `sku`, Andre Tan `data-sku`, Shopify variant `sku`) was already seen is skipped (Andre Tan lists each colour of a model under its own URL with the same SKU; one card per model).
- **Reading order:** the generic sitemap reading takes the newest `<lastmod>` first, like the markup adapters (Mamakazala lists 130 bags before its clothes; without dates the order stays as in the sitemap). In demo mode a sold-out page is skipped and doesn't use up one of the 5 slots (Gepur's sitemap starts with years-old, mostly sold-out items); the request cap still ends the run.
- **Limits unchanged:** ≤ 5 products per single-brand source and run, ≤ 50 products and ≤ 100 requests per source, ≥ 2 s between requests, robots.txt, ≥ 10 min between runs, logo URL as for the other single-brand sources, never published.
- **Sources added:**

| Code | Source | Method | Checked 2026-11-30 |
|---|---|---|---|
| `gepur` | **Gepur** — `https://gepur.com` | `/xml/sitemap_uk.xml` (`sitemap-path`) + JSON-LD | robots.txt allows `/uk/product/`; ~1130 product pages; JSON-LD `Product` with `sku`, `priceCurrency` UAH; `/sitemap.xml` and `/products.json` only redirect. Supersedes the rejection above: in-stock pages exist, they are just not first in the sitemap |
| `andretan` | **Andre Tan** — `https://andretan.ua` | `/sitemap.xml` + main product block (`andre-tan`) | robots.txt allows `/products/`; ~930 product pages, newest `lastmod` first; UAH. Supersedes the «invalid markup» rejection above |
| `mamakazala` | **Mamakazala** — `https://mamakazala.com.ua` (WooCommerce) | `/sitemap.xml` → `wp-sitemap.xml` → product sitemap + JSON-LD | robots.txt allows `*` (`Content-Signal: ai-train=no`; this is no training use); 310 products, mostly bags and patches, the newest are T-shirts and trousers; UAH |

- **Checked and not added on 2026-11-30:** Musthave (`musthave.ua`: no Shopify, product pages have neither JSON-LD nor microdata); Riot Division (`riotdivision.com` is a parked domain; the store `ua.riotdivision.tech` is Shopify with UAH-looking prices, but its product pages answer 429 to the importer's User-Agent, so the UAH check of the Shopify rule above couldn't be made); VOVK (`vovk.com`: robots.txt asks `Crawl-delay: 10`, the importer pauses 2 s and the pauses stay as they are); Arjé (no Ukrainian brand or shop found; `arje.com` is a US label); Bezlad (`bezlad.com.ua`: empty sitemap index, no `products.json`, no JSON-LD `Product`). Still not added: Litkovska (prices in EUR only), Arber (the site answers 403), Voronin (no online shop).

## Addendum 2026-12-01: no cap of 5 per brand; a cap per collection
- **Why the cap of 5 existed:** the feed showed cards in server order, so a source with 50 cards of one brand would have been a long run of that brand. Every single-brand source (One By One, Cher'17, the `generic` sites) and every Всі. Свої collection was therefore cut to 5 products per run (`MAX_PRODUCTS_PER_BRAND`), and the demo had only ~5 cards of each brand.
- **Why it is no longer needed:** the order is now made on the client: `features/feed/shuffle.ts` deals the cards brand by brand, and `features/feed/brandAffinity.ts` draws the next card brand first (by weight, not by the brand's number of cards) and never shows more than 2 cards of one brand (or Всі. Свої collection) in a row while another brand has cards. `GET /api/feed` itself goes round by round over the brands. More cards of a brand therefore mean more choice, not longer runs; the catalogue pages its grid («Показати ще») and counts by brand.
- **New rule:** a single-brand source may fill all its **50** places per run. On the Всі. Свої feed one collection (`g:brand`) gives at most `fulla.import.max-products-per-collection` products (**15** in `application-dev.yml` and by default, at least 1, never above the source's 50), so the first collections of the file don't take all 50 places. `MAX_PRODUCTS_PER_BRAND` is removed.
- **Logo first:** with up to 50 product pages a run may use its whole request cap, and the logo request «after the products» (see «Site logo» above) would never be made. The home page is now read **before** the products (one request of the same cap); its URL is stored only when the run doesn't fail, and a 403/429 on it stops the source like on any other page.
- **Hard limits unchanged:** ≤ 50 products and ≤ 100 requests per source and run (clamped in `ImportProperties` whatever is configured), ≥ 2 s between requests, robots.txt, ≥ 10 min between runs, stop on 403/429/challenge, no image copies, never published. A site that needs one request per product page may give fewer than 50 products when its 100 requests run out (robots.txt, sitemaps, logo and sold-out pages count too); the run then ends with what it has read.
- **Between runs:** cards are upserted by `(source, external_id)` and never deleted. After a complete run, the source's published cards that the run didn't contain are unpublished (T-16), so each source shows the set of its last complete run, not a growing pile; an incomplete run (network error, stop) hides nothing.

## Consequences
- **Simpler:** the demo shows real, current cards from the configured sources with no manual work; a new single-brand site is one entry in `application-dev.yml`. A-15 still holds for everything brand-facing and for every non-dev profile.
- **Harder:** a second interface besides `ImageStore` (`CatalogImporter`, ADR-0001 exception); a new dependency (Jsoup); `products` gets nullable import columns and an exception to T-1/T-2 (imported cards skip consent and the brand-name check). Parsers break when a site changes its markup, so tests run on saved fixtures and never hit the network. Legal exposure (texts, hot-linked photos without the brands' consent) is acceptable only because the demo is local and unpublished.
- **Postponed:** real import for registered brands (US-23, US-24, US-27…US-30) with consent, per-brand settings and SSRF review; showing sizes, colours or composition on the card (US-13…US-15); image proxy or caching; other sources (Lacoste, Natali Bolgar, Guess).

## Related stories
US-08.1, US-08.2 (feed content), US-19, US-32 (outbound link with `utm_source=fulla`). Touches the Out-of-Scope US-13…US-15 and US-23, US-24, US-27…US-30 without implementing them for brands. A-15, ADR-0001, ADR-0004, ADR-0007, ADR-0009, ADR-0010.
