# ADR-0034: Returns and exchanges, refunds through the brand's LiqPay

## Status
Proposed — 2026-12-18. Product request of the team. Builds on [ADR-0029](0029-platform-checkout.md) (orders, brand orders, Nova Poshta) and [ADR-0033](0033-payments-to-brand-liqpay.md) (each brand's own LiqPay keys). Adds a third account type, the FULLA administrator. Like the rest of checkout, it only has data while `fulla.checkout.enabled` is on.

## Context
A buyer who bought on FULLA can today only write to the brand. The team wants returns and exchanges inside FULLA, with these rules:
- A request can be made within 14 days after the brand order was delivered. A request is a return (money back) or an exchange (another size or colour of the same product, only if in stock, same price).
- The brand decides who pays the return shipping.
- When the brand confirms it has the item back, the money goes back through the same LiqPay the buyer paid into: the **brand's** LiqPay, signed with the **brand's** keys. FULLA never holds the money (ADR-0033).
- A silent brand must not block the buyer, and a refused buyer needs someone neutral. There is no such role yet: only `BRAND` and `BUYER` (ADR-0006).

## Options
1. **Requests by e-mail between buyer and brand; FULLA only shows a link.**
   \+ No code. − No deadlines, no record, no refunds through LiqPay, no dispute.
2. **Return requests in FULLA, refunds by hand in the brand's LiqPay cabinet.**
   \+ No server call to LiqPay. − FULLA can't know the money came back; buyers wait on brands.
3. **Return requests in FULLA, the refund is one LiqPay API call with the brand's keys; disputes go to a FULLA administrator (chosen).**
   \+ One flow with a record of every step; the buyer gets the money when the brand confirms receipt.
   − The server calls LiqPay with a brand secret; a new role and a scheduled job.

## Decision

### Who and where
| Who | API | Sees |
|---|---|---|
| Buyer (registered, `ROLE_BUYER`) | `/api/returns/**` | Only own requests, only for own orders (`orders.buyer_id`) |
| Brand (`ROLE_BRAND`) | `/api/cabinet/returns/**` | Only requests for its own brand orders |
| Administrator (`ROLE_ADMIN`, new) | `/api/admin/returns/**` | All requests; decides disputes |

- Another account's request is **404 `NOT_FOUND`**, never 403 (Q-04). A wrong account type is 403.
- Guest orders (no account) can't make a request in the app: they write to the brand. Registering does not take over guest orders.
- **Administrator:** table `admin_accounts` (email, BCrypt hash). Login `POST /api/admin/login`, logout `POST /api/admin/logout`, the same session cookie and login limiter as brands and buyers. There is **no registration endpoint**: an account is created only from the terminal, `npm run admin:create`, with the email and password in env vars, never in arguments or logs.

### The request
- One request = one brand order of the buyer, one type (`RETURN` | `EXCHANGE`), one reason, 1+ lines `{orderItemId, quantity, exchangeVariantId?}`.
- **Deadline:** the brand order is `delivered` and `delivered_at` + 14 days is still ahead.
- **Quantity:** at most what was bought minus what is already in other requests of that line. Not counted: `cancelled`, `rejected`, and `closed` without a refund or an exchange. Checked under a lock of the brand order row, so two parallel requests can't take the same item twice.
- **Exchange:** `exchangeVariantId` is another **active** variant of the **same product**, and its stock is unknown or at least the quantity. Same price, no extra payment.
- **Reasons:** `WRONG_SIZE`, `DISLIKED`, `DEFECT`, `WRONG_ITEM`, `OTHER`. Comment ≤ 500 characters.
- **Photos:**
  - at most 3;
  - `DEFECT` and `WRONG_ITEM` need at least 1;
  - sent in the same multipart request as the request;
  - stored through `ImageStore` with the usual checks (PNG / JPEG / WEBP by magic bytes, ≤ 5 MB);
  - **private** (`images.private = true`): the public `GET /api/images/{id}` answers 404 for them. They are served only through the request's own endpoints, after the same ownership check.
- **Rate limit:** 3 new requests a minute per buyer (`fulla.returns.max-requests-per-minute`). Above it: 429 `TOO_MANY_REQUESTS`.

### Who pays the return shipping
- **Brand setting** `return_shipping_payer`, in table `brand_return_settings`; `GET`/`PUT /api/cabinet/returns/settings`.
- **Return address.** The same table keeps where the buyer sends the item: a Nova Poshta branch (city, branch) and its recipient with a phone, all four or none. The buyer sees it on the request from `APPROVED` on; without one, the page says the brand will send the address. The brand enters it on `/brand/profile`.
- **The page of the buyer** (`/returns`) lists the orders a request can still be made for: `GET /api/returns/eligible`.
  - Values: `BUYER` (always the buyer), `BRAND` (always the brand), `BRAND_IF_DEFECT` (the brand only for `DEFECT` / `WRONG_ITEM`).
  - Without a saved row: `BRAND_IF_DEFECT` (the seller pays for its own faults).
- **The buyer sees it before sending.** `GET /api/returns/options?brandOrderId=` answers:
  - the deadline;
  - every line with its remaining quantity and the in-stock variants for an exchange;
  - the payer for every reason.
- **Frozen at creation:** the request stores the payer (`shipping_payer`). A later change of the setting does not change it.

### States
```
REQUESTED ──brand──► APPROVED ──buyer: ТТН──► SHIPPED_BACK ──brand «Річ отримано»──► RECEIVED
    │                    │                                                            │
    ├─brand, reason─► REJECTED ──buyer──► DISPUTE ──admin──► APPROVED | CLOSED          ├─RETURN──► LiqPay refund ─► REFUNDED | REFUND_FAILED ─«Спробувати ще»─►…
    ├─3 days silent (system)─► DISPUTE                                                └─EXCHANGE─► brand: ТТН ─► EXCHANGE_SHIPPED
    └─buyer (also from APPROVED)─► CANCELLED                       REFUNDED | EXCHANGE_SHIPPED ──buyer or 14 days──► CLOSED
```

- **Brand silent 3 days:** a scheduled job moves `REQUESTED` older than 3 days (`fulla.returns.brand-response-days`) to `DISPUTE`. Actor: `SYSTEM`.
- **Rejected:** a `REJECTED` request without a dispute for 14 days becomes `CLOSED`.
- **Done:** `REFUNDED` and `EXCHANGE_SHIPPED` become `CLOSED` after 14 days, or earlier when the buyer confirms.
- **Every transition is one conditional `UPDATE … WHERE id = :id AND status IN (…)`** (ADR-0009). 0 rows → re-read to choose `NOT_FOUND` or `409 INVALID_STATE`.
- **History:** every transition writes a row to `return_status_history` in the same transaction: from, to, actor type (`BUYER` / `BRAND` / `ADMIN` / `SYSTEM`), actor ID, note, time. All three sides see it.
- **Exchange stock:** taken when the brand approves (one conditional `UPDATE`; none left → 409 `OUT_OF_STOCK`, the brand should reject). Given back if the buyer cancels after approval.
- **Returned items are not put back into stock automatically:** a defective item must not be sold again. The brand changes the stock itself.

### The refund
- **When:** on «Річ отримано» of a `RETURN` paid by card. In the same request, after the `RECEIVED` row is committed, the server calls LiqPay's server API (`fulla.payments.liqpay.api-url`):
  ```
  {version: 3, public_key, action: "refund", order_id: <payments.id of the paid payment>, amount}
  ```
  It is signed with **the brand's** private key, like ADR-0033. The key is decrypted only for this call and never logged or stored in the result.
- **Amount:**
  - the lines' `unit_price × quantity`, in proportion to what the brand order was actually paid (`amount_uah / subtotal_uah`), rounded down;
  - at most what is left of the payment (`payments.amount_uah − payments.refunded_uah`);
  - delivery is never refunded (it was never part of the payment).
- **Result:** every attempt is a row of `return_refunds`: amount, `SUCCESS` | `FAILED` | `UNKNOWN`, LiqPay's response body (≤ 4000 characters), time.
  - `SUCCESS` (`result = ok`, status `reversed` | `success`) → `REFUNDED`, and `payments.refunded_uah` grows.
  - `FAILED` (an error answer) or `UNKNOWN` (no answer) → `REFUND_FAILED`. The brand sees «Спробувати ще» (`POST …/retry-refund`).
- **LiqPay's own `reversed` callback:** for a payment with `refunded_uah > 0` it is only recorded. It must not mark the whole brand order refunded and put every item back into stock (ADR-0033's handling of a refund made in the brand's cabinet).
- **Cash on delivery:** there is nothing to refund through LiqPay. After «Річ отримано» the request stays `RECEIVED`, and the brand presses «Кошти повернено» (`POST …/mark-refunded`) once it has paid the buyer.
- **Fake provider** (dev, tests): the refund always succeeds and nothing is called.

### Schema (`V20270106_1200__returns.sql`)
- New tables:
  - `admin_accounts`;
  - `brand_return_settings`;
  - `return_requests`;
  - `return_items`;
  - `return_photos`;
  - `return_status_history`;
  - `return_refunds`.
- New columns: `images.private` (default `false`), `payments.refunded_uah` (default 0).
- Lowercase values in the DB, UPPER_CASE in JSON.
- No triggers, no `DELETE`.

## Consequences
- **Simpler:**
  - the buyer gets money back without leaving FULLA;
  - the brand handles a return in its cabinet;
  - every step has a time and an author, for disputes and for support.
- **Harder:**
  - the server calls LiqPay with a brand secret: decryption is limited to the call, and a test checks that no key reaches the logs;
  - a third role to keep apart from brands and buyers;
  - a scheduled job.
- **Risk:** LiqPay's refund has no idempotency key. An `UNKNOWN` result (timeout) followed by «Спробувати ще» could refund twice if the first call did reach LiqPay. The brand is told to check its LiqPay cabinet before retrying an `UNKNOWN`. A status check before the retry is a possible later step.
- **Postponed:**
  - real e-mail (SMTP or a mail service: an approved dependency); the letters are the DEMO mail below;
  - a Nova Poshta return label;
  - refunds of guest orders;
  - automatic restocking.

## Addendum 2026-12-18: the screens and the letters

- **Buyer** (`features/returns`): `/returns` «Повернення і обмін», open to everyone. A guest reads the rules and «Увійти, щоб оформити»; a buyer: «Оформити повернення або обмін» → the orders of `GET /api/returns/eligible` → the form (items, «Повернути / Обміняти» with the sizes and colours in stock, the reason, a comment, up to 3 photos, «Доставку повернення оплачує: …») → `/returns/:id`: a vertical timeline, «Що зробити далі» with the brand's branch, the TTN, «Скасувати», «Оскаржити». Links: the side menu, the sections of `/account`, each order of «Мої замовлення» that fits, `/info/returns`. The site has no footer, so no link there.
- **Brand** (`features/cabinet-returns`): «Повернення (N нових)» in the cabinet's bar (N = requests in `REQUESTED`), `/brand/returns`: cards with the number, the type, «товар · розмір → новий розмір», a status chip and the buttons of the state: «Схвалити» / «Відхилити» (with a reason), «Річ отримано → повернути N ₴» (a card return), «Річ отримано» and «Кошти повернено» (cash on delivery), «Відправити обмін» (TTN), «Спробувати ще» (`REFUND_FAILED`). The cabinet keeps its cream style. On `/brand/profile`: «Хто платить за доставку повернення» (3 options) and the return address. For the list cards `ReturnSummary` carries `paymentMethod` and `items`.
- **Administrator** (`features/admin`): `/admin/login`, `/admin/returns` with tabs «Усі», «Спори» (`DISPUTE`), «Повернення коштів не вдалося» (`REFUND_FAILED`), `/admin/returns/:id` with «На користь покупця» (`APPROVE`) or «На користь бренду» (`REJECT`) and a comment. The administrator's pages use the cabinet's bar and cream.
- **Letters**, the way orders have them (ADR-0029, `LoggingOrderMailer`): `ReturnMailer` writes a `[DEMO MAIL]` to the backend log after the transaction commits: to the brand about a new request, to the buyer about every change of the status (with the brand's reason of a rejection, never LiqPay's answer). A refused step writes none. Plus the cabinet's badge of new requests. Not for real buyers: the log holds their e-mail, as with orders.
- **Mobile check:** `e2e/mobile-overflow.spec.ts` covers the pages above on the nine screens; their API answers come from `e2e/returnsMocks.ts`, so the layout is checked with long data whatever the local database holds.

## Related stories
None in `user stories/` (outside the MVP of 19 stories); the team's request of 2026-12-18.
