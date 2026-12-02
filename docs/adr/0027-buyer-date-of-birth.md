# ADR-0027: Date of birth instead of the birth year

## Status
Proposed — 2026-12-02. Requested by the product owner (prompts/6.78). **Supersedes ADR-0024** in its storage, rule, API and UI; ADR-0024's reasons for an optional, never-at-registration field stay.

## Context
ADR-0024 stored only the year, so the age on `/account` could be one year too high before the birthday. The product owner wants the exact age and a date field that works with the keyboard, a calendar and a phone's date picker.

## Options
1. **Keep the year.** − The age is wrong for part of every year.
2. **Day / month / year as three fields.** − More code, no native picker.
3. **One native `<input type="date">`, stored as `date` (chosen).** + Keyboard, calendar and the phone's own picker, no library; the value is always `YYYY-MM-DD`. − More personal data than a year (still optional, NFR-19 minimisation noted).

## Decision
- **Storage:** migration `V20261216_1400__buyer_birth_date.sql` adds `buyer_accounts.birth_date date NULL` with `CONSTRAINT buyer_accounts_birth_date_ck CHECK (birth_date >= DATE '1900-01-01')`, moves every saved year to **1 January of that year**, then drops `birth_year`.
- **Rule:** empty, or a real calendar date `YYYY-MM-DD` (31.02 is refused) from **1900-01-01** to **today** (Kyiv time on the server, the browser's date in the form). "Not in the future" moves daily, so it is enforced by `@BirthDate` and `isOptionalBirthDate` (zod) with the shared examples (`validation.examples.json` → `birthDate`, `today` pinned; R-T17). No minimum age (the 14-year bound of ADR-0024 is dropped, as asked).
- **API:** `birthDate: "YYYY-MM-DD" | null` replaces `birthYear` in `GET /api/buyer/me`, the answer and the body of `PATCH /api/me/profile`; `null` or `""` clears it; a wrong value → `400 VALIDATION_FAILED` on `fields.birthDate`. No password needed.
- **UI:** «Дата народження» with the hint «Необовʼязково»; `min`/`max` on the field; a date typed only in part (the browser's `badInput`) gets the error instead of silently clearing the date. `/account` shows «Вік» from the full date: one year less until this year's birthday (29 February counts from 1 March).

## Consequences
- **Simpler:** the exact age; one native field on every device.
- **Harder:** a migrated year shows the age as of 1 January until the buyer corrects the date.
- **Postponed:** nothing.

## Related
ADR-0024 (superseded), ADR-0016, ADR-0002; api.md §2.3; data-model.md §2.5.
