# ADR-0029: Checkout on the platform behind a feature flag (cart, orders, payments, Nova Poshta)

## Status
Proposed — 2026-12-04. Product request of the team: get ready for full purchases on FULLA (a future marketplace model). **Off by default.** While `fulla.checkout.enabled=false` the product is exactly the MVP: FULLA does not sell, the buyer buys on the brand's site (INV-06, US-19, US-32).

This ADR knowingly goes against several MVP decisions. Each is listed below, so the team can accept or reject them as a whole before the flag is switched on anywhere but a laptop.

## Context
FULLA today is a discovery catalogue: «Перейти на сайт бренду» opens the brand's product page, and purchase, payment and delivery happen only there (INV-06). The team wants to try buying on the platform itself: one cart with items from several brands, one payment, and each brand ships its own part. The current behaviour must stay the default until the legal and business questions (below) are solved, so everything new sits behind one flag and can be demoed locally without real money, keys or contracts.

## Options
1. **Keep only «купити на сайті бренду».**
   \+ No legal, money or data risk.
   − No way to try the marketplace model.
2. **Redirect to the brand's own cart (deep links).**
   \+ No money through FULLA.
   − Every brand's shop is different. There is no multi-brand cart, and FULLA would have to fetch brand sites (A-15).
3. **Checkout on FULLA behind a flag, sandbox only (chosen).**
   \+ The whole flow can be shown and tested, from a swipe to the order in the brand cabinet. Off, nothing changes.
   − New tables, endpoints and integrations to maintain. A real launch needs decisions outside code.

## Decision

### Model
- **Flag.** `fulla.checkout.enabled` (env `FULLA_CHECKOUT_ENABLED`, default `false`). The spec's `checkout.enabled` follows the project's `fulla.` prefix.
  - The frontend reads it from `GET /api/config` → `{ "checkoutEnabled": boolean }`.
  - While it is `false`:
    - every checkout path answers `404 NOT_FOUND` (an interceptor runs before body binding, `CheckoutFlagConfig`);
    - the UI shows no cart icon, no «В кошик», no orders menu, no stock editor;
    - the pages `/cart`, `/checkout/*`, `/account/orders` and `/brand/orders` show «Сторінку не знайдено»;
    - the reservation job does not run.

    `/terms` stays reachable as a static draft.
- **Variants.** Table `product_variants`: size, colour, SKU, stock and active.
  - `stock IS NULL` means «під замовлення»: the variant can be bought, and the brand confirms it by hand.
  - Variants come from the card's `sizes` until the brand edits them (`managed_by = 'sizes' → 'brand'`); a card without sizes gets `ONE SIZE`.
  - The brand edits stock on the card page; this works for Published cards too, because stock is not part of the swiped card (INV-10 does not apply to it).
- **Purchasable** means:
  - the card is Published;
  - it belongs to a brand **account** with consent;
  - it is not missing from its source;
  - the variant is active.

  Demo-import cards (ADR-0014, no brand account) are **not** purchasable; they keep «На сайт бренду».
- **Cart.** Tables `carts` and `cart_items`.
  - A guest's cart is keyed by an opaque random cookie `FULLA_CART` (HttpOnly, SameSite=Lax, 30 days); a buyer's cart is keyed by the account.
  - On the first cart call after login, the guest cart is merged into the buyer's cart (quantities added, capped by stock and 99).
  - The price is always read from the DB; the client never sends a price.
- **Order.**
  - `orders` (one checkout, number `FUL-2026-000123` from a sequence) → `brand_orders` (one per brand) → `order_items`. The items are a snapshot of name, size, SKU and price at the moment of the order.
  - Statuses:

    | Of | Values |
    |---|---|
    | A brand order | `NEW → CONFIRMED → SHIPPED` (a 14-digit TTN is required) `→ DELIVERED`, plus `CANCELLED` (a reason is required) from NEW/CONFIRMED |
    | A payment | `PENDING, PAID, FAILED, REFUNDED, COD` |

  - Placing the order re-checks price and stock in one transaction:
    - `PRICE_CHANGED` if the total the buyer saw differs;
    - `OUT_OF_STOCK` / `PRODUCT_UNAVAILABLE` if an item can no longer be bought.

    Stock is taken with one conditional `UPDATE … WHERE stock >= :qty` per variant, in a fixed order.
  - A card order **reserves** the stock for 15 minutes (`fulla.checkout.reservation-ttl`). A job gives back the stock of unpaid orders after that. Cancel and refund give it back too.
  - A COD order is at once «Очікує підтвердження бренду» (`NEW` + `COD`).
  - A card order becomes visible to the brand only once it is `PAID`.
- **Payments.**
  - `PaymentProvider` interface with:
    - `LiqPayProvider`: API v3 Checkout, `sandbox=1` by default. The keys come only from `LIQPAY_PUBLIC_KEY` / `LIQPAY_PRIVATE_KEY`; the signature is `base64(sha1(private + data + private))`, compared in constant time.
    - `FakePaymentProvider`: the page `/checkout/pay/fake` with «Оплата успішна» / «Оплата не пройшла». It signs its result with HMAC-SHA256, is the default of the `dev` profile, and is refused in `prod`.
  - Flow:
    1. Create the payment.
    2. Redirect the buyer (a form POST to LiqPay).
    3. The provider sends a server-to-server callback `POST /api/payments/liqpay/callback`. It is CSRF-exempt (signed instead), rate-limited and logged.
    4. The signature and amount are checked, then the status is updated.
    5. `/checkout/return` polls, then shows `/checkout/success` or `/checkout/failed` (with «Спробувати ще раз»).
  - **Idempotent:** `payment_events` has `UNIQUE(provider, event_key)`, and status changes are conditional `UPDATE`s, so a repeated callback changes nothing.
  - **No card data** ever reaches FULLA: only the provider's payment ID and status.
- **Delivery: Nova Poshta.**
  - Three methods: відділення, поштомат and курʼєр.
  - City and warehouse search goes through the backend (`/api/delivery/*`) to the Nova Poshta JSON API. The key is the env `NOVA_POSHTA_API_KEY`; **without a key, mock data is used**.
  - Cost is shown as text only: «за тарифами перевізника» (the receiver pays).
  - Tracking link: `https://novaposhta.ua/tracking/?cargo_number=<TTN>`.
- **Emails** go through an `OrderMailer` interface; the only implementation logs them (`[DEMO MAIL]`, as in ADR-0026). They are sent after the commit.
- **Brand cabinet «Замовлення».**
  - The list shows NEW first, then newest, with a count of new orders in the menu.
  - The brand can open details, confirm, cancel with a reason, ship with a TTN, and mark delivered.
  - It has a **sales report** for a period: orders, items, sales and delivered sum.
  - Every query filters by the session's brand; another brand's order is `404` (INV-07, Q-04).
- **Buyer «Мої замовлення»** at `/account/orders`: a list and details, with each brand's status and tracking. A guest sees their order only through the same browser's cookie (`/checkout/success`).
- **Settlements with brands are outside the system.** FULLA's commission, payouts to brands, invoices and refunds of money are done by hand, outside FULLA, for now. The system only gives each brand a report of its sales in a period.
- **Limits.**
  - Order creation: ≤ `fulla.checkout.max-orders-per-minute` (5) per IP → `429`.
  - Payment callbacks and delivery search are rate-limited too.
  - Quantity is 1..99 per line.
  - Stock is 0..100000.
  - Reservation is 15 minutes.
  - No real keys in the code: only env variables, sandbox by default, `.env.example` with placeholders.

### API (all `404` while the flag is off)
| Endpoint | Access |
|---|---|
| `GET /api/config` | public (always on) |
| `GET /api/products/{id}/variants` | public |
| `GET`, `PUT /api/brand/products/{id}/variants` | brand |
| `GET /api/cart`, `POST /api/cart/items`, `PATCH`/`DELETE /api/cart/items/{variantId}` | public (guest cookie) or buyer |
| `GET /api/delivery/cities?q=`, `GET /api/delivery/warehouses?cityRef=&type=&q=` | public |
| `POST /api/checkout/orders` (201), `GET /api/checkout/orders/{number}`, `POST …/{number}/pay` | public; the order is visible only to its buyer or the guest cookie that placed it |
| `POST /api/payments/liqpay/callback` (form, signed), `POST /api/payments/fake/{id}/complete` | provider / fake page |
| `GET /api/me/orders`, `GET /api/me/orders/{number}` | buyer |
| `GET /api/brand/orders`, `GET …/report?from=&to=`, `GET …/{id}`, `POST …/{id}/confirm`, `/cancel {reason}`, `/ship {ttn}`, `/deliver` | brand |

New error codes:
- `VARIANTS_INVALID`, `SIZE_REQUIRED`, `QUANTITY_INVALID`
- `OUT_OF_STOCK`, `PRODUCT_UNAVAILABLE`, `CART_EMPTY`, `PRICE_CHANGED`
- `CHECKOUT_NAME_INVALID`, `CHECKOUT_PHONE_INVALID` (`+380XXXXXXXXX`), `CHECKOUT_EMAIL_INVALID`
- `DELIVERY_INVALID`, `TERMS_NOT_ACCEPTED`
- `RESERVATION_EXPIRED`, `PAYMENT_SIGNATURE_INVALID`
- `TTN_INVALID`, `CANCEL_REASON_REQUIRED`

Each one is in the Java enum, the TS union and `messages.uk.ts`.

### Schema
Four migrations, `V20261222_1200…1500`:
- `product_variants`
- `carts`, `cart_items`
- `orders`, `brand_orders`, `order_items`, the sequence `order_number_seq`
- `payments`, `payment_events`

They follow the project conventions: lowercase status values with `CHECK`s; no triggers. `cart_items` rows are deleted when a line is removed or ordered (the cart is a working set, not a business record). Orders are never deleted.

### What this changes in the MVP rules (to be accepted by the team)
| Rule | With the flag on |
|---|---|
| INV-06 «purchase only on the brand's site» | FULLA takes orders and payments for purchasable cards; others keep the brand link |
| NFR-19 / CLAUDE.md §6.13 «nothing about anonymous buyers on the server» | A guest's cart (random cookie, no personal data) and a guest's order (name, phone, email and address, given to fulfil it) are stored |
| data-model §5.4 «no other tables», «no DELETE» | 9 new tables; `DELETE` on `cart_items` only |
| ADR-0001 «no abstractions beyond ImageStore / CatalogImporter» | `PaymentProvider` and `OrderMailer` |
| integrations.md: server calls only known services | Nova Poshta API and LiqPay (callback in, nothing out to brand sites) |
| US-13…15 out of scope (sizes) | Sizes are chosen for the cart; the card UI itself is unchanged |

## Not decided — needs decisions outside code before any real sale
- **Legal entity** of the platform operator (ФОП/ТОВ). Is FULLA a marketplace (agent) or a reseller?
- **The payment provider contract** (LiqPay or another), live keys, split payments, or a marketplace account.
- **Contracts with brands:** opt-in to platform sales, commission, payout schedule, who is the seller of record, SLA for confirming and shipping.
- **Returns and refunds** under the consumer-protection law (14 days). Today a brand's cancellation of a paid order needs a manual refund in the provider's cabinet.
- **Taxes and ПРРО / fiscal receipts** (who issues the receipt for a card payment and for COD).
- **The public offer, terms and privacy policy.** `/terms` is a template marked «чернетка, потребує юридичної перевірки».
- **Real email delivery** (an SMTP or email-service dependency is not on the allow-list).
- Claiming a guest's order after registration.
- Delivery cost calculation and Nova Poshta waybill creation via API.

## Consequences
- **Simpler:** one flag turns the whole thing on or off. The demo needs no keys: FakeProvider plus the NP mock. The brand flow stays in the cabinet the brands already use.
- **Harder:** the backend owns money-related state (reservations, payment statuses, idempotency), with tests for each race. Personal data of buyers (including guests) is stored once the flag is on.
- **Postponed:** everything in «Not decided», plus per-tile «В кошик» in «Вподобане» (it is in the product window opened from it).
