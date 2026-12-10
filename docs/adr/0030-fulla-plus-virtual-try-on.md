# ADR-0030: FULLA+ — a demo subscription with a private photo and a virtual try-on behind `TryOnProvider`

## Status
Proposed — 2026-12-10. Product request of the team: an MVP blank for a paid buyer subscription. **No real payment.** The external try-on service is **off by default**.

This ADR knowingly goes against several MVP rules (listed under «Consequences»), so the team can accept or reject them as a whole.

## Context
The team wants to try a paid plan for buyers, «FULLA+», whose main benefit is «Приміряй одяг на себе»: the buyer uploads one full-length photo and sees a product on themselves. There is no payment provider contract for subscriptions and no chosen try-on service yet. The flow must still be demoable end to end on a laptop, without keys, and the buyer's photo is personal data that must stay private.

## Options
1. **Do nothing until payment and a try-on service exist.**
   \+ No new personal data, no new tables.
   − Nothing to show or test; the UI and the privacy rules would be designed in a hurry later.
2. **Frontend-only mock (localStorage flag, photo kept in the browser).**
   \+ No server changes.
   − Not a real access rule (anyone can flip the flag); the photo can't reach a server-side try-on later; it doesn't follow across devices.
3. **Server-side demo subscription + private photo + `TryOnProvider` with a demo implementation (chosen).**
   \+ Real access rules (session, subscription, owner-only photo) that the paid version will keep. A real try-on service plugs in by configuration.
   − New tables, endpoints and personal data to look after.

## Decision
- **Subscription (demo).** Table `buyer_subscriptions` (one row per buyer: `plan = 'plus'`, `status active | canceled`, `demo = true`, `started_at`, `canceled_at`).
  - `GET /api/me/subscription` → `{ active, demo, startedAt, tryOnPhotoUploadedAt }`.
  - `POST /api/me/subscription` turns it on at once; `DELETE` cancels it. Both are idempotent.
  - Every call is ROLE_BUYER (`/api/me/**`) with CSRF; a guest gets 401 and the page sends them to `/login`.
  - The page `/plus` says «Демо: оплата з'явиться згодом». A real payment needs a new ADR (provider, recurring billing, receipts).
- **Private photo.** Table `buyer_try_on_photos` (one row per buyer: `bytea`, type, size, `consent_text`, `consented_at`, `uploaded_at`). It is **not** in `images` and is **never** served by the public `GET /api/images/{id}`.
  - `POST /api/me/try-on-photo` (multipart `file`, `consent=true`): needs an active subscription (`409 SUBSCRIPTION_REQUIRED`) and the consent (`400 TRY_ON_CONSENT_REQUIRED`). The same image rules as ADR-0007: PNG/JPEG/WEBP by magic bytes, ≤ 5 MB (`400 IMAGE_INVALID`). A new upload replaces the old photo.
  - The consent is stored as the exact text shown: «Фото використовується лише для примірки і не показується іншим. Ви можете видалити його будь-коли.» (`PlusService.PHOTO_CONSENT_TEXT` = `plusTexts.photoConsent`, a test keeps them equal).
  - `GET /api/me/try-on-photo` returns only the session owner's photo (`Cache-Control: private, no-store`, `nosniff`); another buyer gets `404` for theirs.
  - `DELETE /api/me/try-on-photo` (`204`, idempotent) **deletes the row**: the buyer can remove it at any time, also after cancelling the subscription. It is the one business table with a real `DELETE` (an exception to data-model §5.4).
- **Try-on.** `POST /api/try-on { productId }` (ROLE_BUYER, CSRF) answers with the picture itself (`Cache-Control: private, no-store`, header `X-Try-On-Mode: demo | external`). It is checked in this order: subscription (`409 SUBSCRIPTION_REQUIRED`), photo (`409 TRY_ON_PHOTO_REQUIRED`), a Published product (`404 NOT_FOUND`). A provider failure → `502 TRY_ON_FAILED`. Nothing is stored.
  - Interface `TryOnProvider` (package `ua.fulla.tryon`), a third deliberate abstraction next to `ImageStore` and `CatalogImporter` (ADR-0001).
  - `DemoTryOnProvider` (default): one PNG with the buyer's photo on the left, the product's on the right and «Демо-примірка» across the top (Java2D, no library). A product photo that is only an external URL is **not downloaded** (A-15): a plain panel with the product name stands in for it. A photo ImageIO can't read (WEBP) also becomes a plain panel.
  - `ExternalTryOnProvider`: a **skeleton** for a real virtual try-on service (JDK `HttpClient`, JSON with the photos as base64, Bearer key; the answer must be an image). Used **only** when `fulla.tryon.api-url` **and** `fulla.tryon.api-key` are both set. They come from the environment only (`FULLA_TRYON_API_URL`, `FULLA_TRYON_API_KEY`, see `.env.example`); `application.yml` has empty defaults; the key is never logged.
- **UI.** «Приміряти» is on the shared open card (`OpenProductCard`, CLAUDE.md §5.5) above «ПЕРЕВЕРНУТИ», so the feed and every product modal show it:
  - with FULLA+ and a photo → the window «Примірка»: both photos, a loading state, the result or a clear error with «Спробувати ще раз»;
  - a guest or a buyer without FULLA+ → `/plus`;
  - with FULLA+ but no photo → no button.

  The header has a FULLA+ icon (→ `/plus`). `/account` has the FULLA+ block and «Фото для примірки» (consent checkbox, upload, view, replace, delete). Texts are in `shared/messages.uk.ts` (`plusTexts`, four new error codes).
- **New error codes:** `SUBSCRIPTION_REQUIRED` (409), `TRY_ON_CONSENT_REQUIRED` (400), `TRY_ON_PHOTO_REQUIRED` (409), `TRY_ON_FAILED` (502).

## Consequences
- **Goes against:**
  - NFR-19 / CLAUDE.md §6 rule 13 (what may be stored about registered buyers): the subscription state, a photo and its consent are added;
  - data-model §5.4 «no `DELETE` on business tables» (the photo is deleted for real);
  - ADR-0001 «no other interfaces» (`TryOnProvider`);
  - integrations.md (the server may call an external service — only when configured);
  - status code 502 is new in the contract.

  CLAUDE.md and `docs/architecture/*` are not changed here: the team updates them if this ADR is accepted.
- **Simpler:** the access rules, the privacy flow and the UI exist and are tested; a real try-on service and a real payment plug in without touching pages.
- **Harder:**
  - a buyer's photo is sensitive personal data. Before the external provider is switched on anywhere, the team needs a data processing agreement with the service, its retention terms (the photo must not be kept or used for training), and an update of the privacy notice;
  - photos in `bytea` grow the database (≤ 5 MB per buyer).
- **Postponed:**
  - real payment and billing periods;
  - choosing the try-on service and adapting `ExternalTryOnProvider` to its API;
  - a rate limit on `POST /api/try-on` (needed once it costs money);
  - deleting the photo automatically some time after cancelling;
  - going back to `/plus` after login (today login always leads to `/account`).

## Related stories
None in the MVP scope (requirements.md): this is a product experiment beside it, like ADR-0029. Builds on US-02, US-03 (buyer accounts), ADR-0006 (sessions, CSRF), ADR-0007 (image checks).
