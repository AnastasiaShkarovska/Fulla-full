# ADR-0024: Optional birth year of a registered buyer

## Status
**Superseded by [ADR-0027](0027-buyer-date-of-birth.md)** (2026-12-02: a full date of birth instead of the year). Was: Proposed — 2026-12-01. Supplements ADR-0012 (buyer accounts), ADR-0016 (what a buyer account stores) and ADR-0023. Amends NFR-19 / CLAUDE.md §6.13: a registered buyer may also store a birth year. The plan (column, API, validation) was confirmed by the team before the migration (2026-12-01).

## Context
«Особисті дані» on `/account` shows the name, email and phone. The team wants to show an age too («24 роки»), filled in by the buyer on `/account/profile` if they want to. An age stored as a number goes stale every year; a full date of birth is more personal data than an age needs.

## Options
1. **Store the age.** − Wrong a year later; would need a date to stay right anyway.
2. **Store the full date of birth.** + Exact age. − More personal data than the feature needs (NFR-19 is about minimisation); a date picker and a day/month the buyer may not want to give.
3. **Store only the birth year, optional (chosen).** + Little data, never stale. − The age shown can be one year too high before the birthday.

## Decision
- **Storage:** migration `V20261210_1200__buyer_birth_year.sql` adds `buyer_accounts.birth_year smallint NULL` with `CONSTRAINT buyer_accounts_birth_year_ck CHECK (birth_year BETWEEN 1920 AND 2100)`. NULL = not given (the default, also after clearing). Never asked at registration.
- **Rule:** an integer from **1920** to the **current year − 13** (Kyiv time on the server). A CHECK must be immutable, so the moving upper bound is enforced by Bean Validation (`ua.fulla.common.@BirthYear`) and the zod schema (`shared/validation.ts`, `isOptionalBirthYear`), checked with the same examples (`validation.examples.json` → `birthYear`, the year pinned; R-T17). The DB CHECK is a coarse guard.
- **API:** `GET /api/buyer/me` and the answer of `PATCH /api/me/profile` carry `birthYear: number | null`. `PATCH /api/me/profile` carries `birthYear` (integer or `null`; `null` or an empty string clears it). Out of range → `400 VALIDATION_FAILED` with `fields.birthYear`; no new error code. No current password needed (it is not a login). A value that is not a number at all can't be read: `400 VALIDATION_FAILED` without `fields` (the form sends only a number or `null`).
- **UI:** `/account/profile` — optional «Рік народження» (digits, hint «Необовʼязково. Зберігаємо лише рік»). `/account` — «Вік»: the current year minus the birth year with the Ukrainian plural («1 рік», «2 роки», «5 років», «21 рік»), or a muted «Не вказано».

## Consequences
- **Simpler:** one nullable column, no new endpoint or error code.
- **Harder:** the bound «current year − 13» lives in code on both sides, not in the DB.
- **NFR-19:** a registered buyer's row may now hold a birth year, only if the buyer enters it. Never shared, never used for the feed or brands, not asked at registration (the registration note «Ми зберігаємо вашу пошту та вподобані товари» stays true at that moment). The requirements digest (NFR-19) still lists only email, password hash and liked IDs; it was already amended by ADR-0016/ADR-0023 and needs a human update.
- **Postponed:** using the age for anything (recommendations, filters) — that would need its own decision.

## Addendum 2026-12-01 (2): the range is now relative, 100 … 14 years back
- **Rule:** an integer from the **current year − 100** to the **current year − 14** (Kyiv time on the server), or empty. Replaces «1920 … current year − 13». Both bounds move with the year, so both are checked only by `@BirthYear` and the zod schema (`isOptionalBirthYear`), with the same pinned examples (`validation.examples.json` → `birthYear`).
- **Database unchanged:** the coarse `CHECK (birth_year BETWEEN 1920 AND 2100)` of `V20261210_1200` still holds for every value the new rule allows (the earliest is 1926 in 2026 and only grows), so no new migration. The applied migration is not edited (its checksum).
- **Older values:** a year saved under the old rule (e.g. 1920–1925, or 2013) stays stored and is still shown as an age; it must be changed only when the buyer saves the form again.
- **Field kept as «Рік народження», not «Вік»:** an age typed in would be wrong a year later and would need the day and month to stay right; the year is asked once, is little data and the page shows the age from it.
- **Display:** a missing or broken value (an older server without the field, `null`, not a whole year) shows «Не вказано», never «NaN років».

## Related stories
US-03 (the buyer's profile). ADR-0012, ADR-0016, ADR-0023.
