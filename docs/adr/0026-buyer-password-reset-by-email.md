# ADR-0026: Buyer password reset by a one-time email link

## Status
Proposed — 2026-12-02. Requested by the product owner (prompts/6.78). Brings into the MVP, **for buyers only**, the «password reset by email» that CLAUDE.md §1.2 lists as postponed; brands keep the stub page `/forgot-password?for=brand`. Supplements ADR-0006 (sessions, attempt limit) and ADR-0012 / ADR-0016 (buyer accounts). Amends NFR-19 / CLAUDE.md §6.13: for a registered buyer the server also keeps the hashes of their reset links. Adds the third deliberate interface (`PasswordResetMailer`) next to `ImageStore` and `CatalogImporter` (ADR-0001).

## Context
A buyer who forgot the password had only «зверніться до команди FULLA». The project has no mail service, no domain and no SMTP account; the demo runs on a laptop (ADR-0010).

## Options
1. **Operator reset only (`ops` profile).** + Nothing new. − Needs a person; not self-service.
2. **One-time link by email, sent through an interface; the demo "mail" goes to the log (chosen).** + The real flow end to end; real sending is one new class. − The demo link is visible to whoever reads the backend log.
3. **Real SMTP now.** − An account, credentials, SPF/DKIM for a domain the project does not have.

## Decision
- **Request:** `POST /api/buyer/password-reset { email }` → always `204`, whether or not the email has an account (never revealed). Format checked like at registration (`@StrictEmail`). Counts toward the login attempt limit of the IP (`AttemptLimiter`, 429). A phone-only account has no email and gets nothing (the page says so).
- **Token:** 32 bytes of `SecureRandom`, base64url (43 characters), only in the link `<link-base>/reset-password?token=…`. The table `buyer_password_reset_tokens` (migration `V20261216_1410`) keeps only its **SHA-256 hash** (hex), `expires_at = created_at + 30 min` (`fulla.password-reset.token-ttl`), `used_at`. A new request ends the buyer's open links; rows are never deleted.
- **Confirm:** `POST /api/buyer/password-reset/confirm { token, newPassword }` — `newPassword` has the registration rule (`@PasswordLength`). The link is used by **one conditional `UPDATE … WHERE token_hash = :h AND used_at IS NULL AND expires_at > now() RETURNING buyer_id`** (no check-then-update: two parallel confirms can't both pass). 0 rows → `400 RESET_TOKEN_INVALID` (new error code: unknown, expired or used). Then, in the same transaction, the new BCrypt hash; afterwards **every** session of the buyer ends (`AccountSessions`), and the client opens `/login?reset=done` («Пароль змінено, увійдіть з новим паролем»). Counts toward the attempt limit too.
- **Mail:** `ua.fulla.buyer.PasswordResetMailer` with one implementation, `LogPasswordResetMailer`: an `INFO` log line `[DEMO] Password reset link for <email> …: <link>`. Nothing leaves the machine.
- **Profile:** «Забули поточний пароль?» under both «Поточний пароль» fields of `/account/profile` opens `/forgot-password?for=buyer&email=<the buyer's email>`.

## What real sending (SMTP) needs — not done
1. A sending domain with SPF, DKIM and DMARC records, and an SMTP account or a transactional mail service; its credentials only in environment variables (CLAUDE.md §6.4).
2. `spring-boot-starter-mail` — a new dependency, outside the allow-list (CLAUDE.md §2.3): a human decision.
3. `SmtpPasswordResetMailer implements PasswordResetMailer` (Ukrainian text and the link; failures logged without the token, never shown to the user, so the answer stays the same), active in the deploy profile; `LogPasswordResetMailer` then only in `dev` (`@Profile`).
4. `fulla.password-reset.link-base` = the public HTTPS address (`FULLA_PASSWORD_RESET_LINK_BASE`).
5. A per-email limit next to the per-IP one (one mail per address per few minutes), so the form can't be used to flood an inbox.

## Consequences
- **Simpler:** self-service reset for buyers; the flow and its tests are real, only the transport is a stub.
- **Harder:** the log of a machine running `LogPasswordResetMailer` holds working links for 30 minutes — never run it where real buyers reset passwords. The answer time differs a little between a known and an unknown email (a hash and an insert); acceptable for the demo, a fixed delay or a queue can hide it later. The token is in the URL: the reset page must not load third-party content (it doesn't).
- **Postponed:** real sending (above), brand password reset, email verification.

## Related
US-03; ADR-0006, ADR-0012, ADR-0016; api.md §2.3; data-model.md §2.9.
