# ADR-0033: Payments go to each brand's own LiqPay

## Status
Proposed — 2026-12-15. Product request of the team («модель B»). Changes the payment part of [ADR-0029](0029-platform-checkout.md); everything else of ADR-0029 stays (the flag `fulla.checkout.enabled`, cart, variants, orders → brand orders, Nova Poshta, the brand's «Замовлення»). Still behind the same flag, off by default.

## Context
ADR-0029 takes one card payment per order into **one** LiqPay account (keys `LIQPAY_PUBLIC_KEY` / `LIQPAY_PRIVATE_KEY`): FULLA would hold the buyers' money and pay brands out by hand. That makes FULLA a money intermediary (agent contract, payouts, refunds, ПРРО) before there is any business for it. The team wants the purchase to stay on FULLA, but the money of each brand's part to go **straight to that brand's own LiqPay**. FULLA takes no commission for the first months, but sales must be counted from day one, so a commission can be switched on later.

## Options
1. **One FULLA account, payouts by hand (ADR-0029 as is).**
   \+ One payment per order.
   − FULLA holds other people's money; contracts, payouts and refunds are on FULLA.
2. **LiqPay split payments / a marketplace account.**
   \+ One payment, the provider splits it.
   − Needs a contract with LiqPay that FULLA does not have; still FULLA's merchant account.
3. **Each brand's own LiqPay keys; one payment per brand order (chosen).**
   \+ The money never passes through FULLA; the brand is the merchant and does its own refunds.
   − A cart of N brands means N payments; FULLA stores (encrypted) brand secrets.

## Decision

### What changes against ADR-0029
| ADR-0029 | ADR-0033 |
|---|---|
| One payment per **order**, FULLA's keys from the env | One payment per **brand order**, signed with **that brand's** keys |
| `LIQPAY_PUBLIC_KEY` / `LIQPAY_PRIVATE_KEY` / `LIQPAY_SANDBOX` | Removed. Keys and the sandbox switch are per brand, in `brand_payment_settings` |
| Callback `POST /api/payments/liqpay/callback` | `POST /api/payments/liqpay/callback/{brandOrderId}`; the old path is gone |
| `orders.payment_status`, `reserved_until`, `stock_released_at` drive the flow | The same columns on `brand_orders` drive it; `orders.payment_status` is a summary kept in step by the service |
| A purchasable card: Published, brand account with consent, variant active | …**and** the brand can take the money: card = verified keys, COD = `cod_enabled` |
| Promo codes, «Щасливий свайп», FULLA+ −5 %, bonuses (cashback and spending) | Off: FULLA can't pay a brand's checkout. Flag `fulla.platform-funded-discounts` (default `false`). The brand's own sale price still works |
| Settlements with brands outside the system | No settlements: the brand already has the money. A sales record per brand and month is kept for a future commission |

### Brand payment settings
- Table `brand_payment_settings` (one row per brand): `provider` (`liqpay` only), `public_key`, `private_key_encrypted`, `sandbox`, `cod_enabled`, `verified_at`, `verify_failed_at`, `updated_at`. `verify_failed_at` is added to the requested columns, so the cabinet can tell «помилка» from «ще не перевірено».
- The private key is stored **only** encrypted: AES-256-GCM, random 12-byte IV per value, `v1:` + base64(IV ‖ ciphertext ‖ tag). The key comes from env `FULLA_SECRETS_KEY` (base64 of 32 bytes).
  - Without it, the `dev` profile generates one into `backend/.data/secrets.key` (git-ignored with the rest of `.data/`).
  - The `prod` profile refuses to start.
  - Tests use a random key per run.
- The API never returns the private key, only a mask `••••` + its last 4 characters.
- Changing a key clears `verified_at` / `verify_failed_at`. The sandbox and COD switches do not.
- **Verify** (`POST /api/brand/payment-settings/verify`): a LiqPay API `status` request (`https://www.liqpay.ua/api/request`) for a random order ID, signed with the brand's keys. An answer about the order (it does not exist) = the keys work → `verified_at`; a signature or public-key error → `verify_failed_at` and `409 PAYMENT_KEYS_INVALID`. No answer → `503`, nothing changes. This is the only server call to LiqPay, made only when the brand presses the button. The exact LiqPay error codes must be checked against a sandbox account before launch.

### Purchasable and the payment method
- With `fulla.payments.provider=fake` (dev, tests) every brand can take cards: there are no real keys to check.
- With `liqpay`, a brand takes cards only with verified keys.
- COD needs `cod_enabled`, with either provider.
- A card with neither method is not purchasable: the size choice and «В кошик» stay, disabled, with «Бренд ще не налаштував оплату» (`GET /api/products/{id}/variants` → `paymentReady: false`). `POST /api/cart/items` refuses it with `409 PAYMENT_NOT_CONFIGURED`.
- The payment method stays **one per order** (simpler checkout). The quote lists the methods every brand of the cart accepts (`paymentMethods`). Placing an order with another method → `409 PAYMENT_METHOD_UNAVAILABLE`. A cart whose brands share no method has to be split by the buyer; the checkout says so.

### Paying an order of several brands
- `POST /api/checkout/orders` creates one payment-to-be per brand order: `brand_orders.payment_status` (`pending`/`paid`/`failed`/`refunded`/`cod`), `amount_uah` and its own 15-minute reservation (`reserved_until`, `stock_released_at`).
- A card order answers with the redirect of the **first** brand order and `brandPayments` (brand, amount, status).
- `POST /api/checkout/orders/{number}/pay` with `{ "brandOrderId" }` (optional: the next unpaid one) starts that brand's payment. Starting it renews that brand order's reservation for 15 minutes (or takes its stock again if it was released).
- The UI: «Оплата 1 з 2: <бренд>» → the provider → a screen between the payments («Оплата 2 з 2: <бренд>», «Оплатити пізніше») → `/checkout/success` when all are paid. An unpaid part can be paid later from `/account/orders/{number}` (for a guest, from the same browser).
- A brand sees its brand order once **its** part is paid (or COD).
- The reservation job expires each brand order separately.

### Callbacks
- LiqPay calls `POST /api/payments/liqpay/callback/{brandOrderId}`. The server finds the brand from the payment row of that brand order and checks the signature with **that brand's** private key (`MessageDigest.isEqual`).
- It then checks that the payment in `data` belongs to that brand order and that the amount equals the brand order's `amount_uah`.
- A wrong signature (or another brand's key) → `400 PAYMENT_SIGNATURE_INVALID`, nothing changes.
- A wrong amount → logged, not counted as paid.
- Idempotency stays: `payment_events UNIQUE(provider, event_key)` plus conditional `UPDATE`s.
- `payments` gets `brand_order_id` and `brand_id`. They are nullable only for rows created under ADR-0029.

### Refunds
The brand refunds in its own LiqPay cabinet. A callback with `reversed` or `refunded` → the payment and the brand order become `REFUNDED`. The stock of that brand order goes back once (`stock_released_at`), and a part not yet shipped is cancelled («Кошти повернуто покупцю»).

### Platform-funded discounts
`fulla.platform-funded-discounts` (env `FULLA_PLATFORM_FUNDED_DISCOUNTS`, default `false`). While false:
- the quote and the order apply no promo code, no «Щасливий свайп», no FULLA+ −5 % and no bonuses;
- no cashback is credited;
- `POST /api/feed/lucky` gives no new offers;
- `GET /api/config` → `platformFundedDiscounts: false`, and the UI hides all of them (the code and the tables stay):
  - the promo field and «Списати бонуси» in the checkout;
  - «Бонусний рахунок» and FULLA+ «−5%» in the side menu, and «Бонуси» in «Інформація»;
  - `/info/bonuses`, which answers «Сторінку не знайдено»;
  - the «Щасливий свайп» banner in the feed and its line in the cart;
  - FULLA+ «−5%» on `/plus`.

The brand's own sale price (`old_price_uah`, `sale_ends_at`) is the brand's money and still applies.

With `true` (a future model where FULLA compensates brands outside the system), the discounts are split over the brand orders in proportion to their subtotals.

### Sales record and the commission placeholder
- The view `brand_sales_stats` gives, per brand and Kyiv month:
  - brand orders (paid, COD or refunded);
  - paid (card paid, or COD delivered);
  - delivered;
  - the paid sum;
  - clicks (`brand_clicks`) and likes (`product_likes`) from FULLA.
- It is a view, so nothing has to be kept in step.
- `GET /api/brand/stats` serves it to the cabinet's «Статистика».
- `fulla.commission.enabled=false` and `fulla.commission.rate-percent` are read and shown, but **nothing is charged or stored** while the flag is off. Charging needs its own ADR.
- `fulla.commission.free-until` (optional date) feeds the `/terms` draft for brands.

### New error codes
`PAYMENT_NOT_CONFIGURED` (409), `PAYMENT_METHOD_UNAVAILABLE` (409), `PAYMENT_SETTINGS_INVALID` (400), `PAYMENT_KEYS_INVALID` (409). Each one is in the Java enum, the TS union and both message files.

### What this changes in other rules
- **CLAUDE.md §6.4 and §6.8.** A brand's secret is stored, encrypted, with a key from the env. It is never logged and never returned.
- **integrations.md.** The server calls the LiqPay API only for «Перевірити ключі». LiqPay calls in with a per-brand callback.
- **ADR-0001.** No new abstraction: `PaymentProvider` takes the keys per call.

## Not decided
- The brand's contract with FULLA (free period end, commission rate, how it is invoiced). `/terms` for brands is a draft.
- Mixed payment methods in one cart (card for one brand, COD for another).
- Rotating `FULLA_SECRETS_KEY` (today: brands re-enter their keys).
- ПРРО: each brand issues its own receipts as the merchant.

## Consequences
- **Simpler:** FULLA never holds buyers' money and has no payouts. A refund is the brand's own action. The brand can't be charged for FULLA's promotions.
- **Harder:** a multi-brand cart means several payments. A part can stay unpaid while another is paid. A brand secret must be guarded (encryption key, masking, no logs).
- **Postponed:** charging the commission, split payments, mixed payment methods, and re-encryption on key rotation.

## Related
ADR-0029, ADR-0006, ADR-0009, ADR-0014; US-21…US-31 (brand cabinet).
