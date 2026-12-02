# ADR-0023: «Гардероб їжачка» — items on the buyer's avatar, saved on the server

## Status
Proposed — 2026-11-30. Supplements ADR-0012 (buyer accounts) and ADR-0016 (what a buyer account stores). Amends NFR-19 / CLAUDE.md §6.13: a registered buyer's account also stores the IDs of the items their avatar wears. Confirmed by the team before the migration (2026-11-30).

## Context
The registered buyer's avatar is a hedgehog (`shared/BuyerAvatar`) shown in the header, on `/account` and on `/account/hedgehog`. The page «Гардероб їжачка» lets the buyer dress it: things for the head and glasses (512×512 transparent PNGs in `frontend/src/assets/avatar/wardrobe/`), several at once. What is worn must look the same on every page and on every device of the account, so it cannot live only in the browser. Everything is free for now; a price may come later.

## Options
1. **localStorage only.** − Lost on another device or after logout (logout clears the account's local data); no server change, no NFR-19 amendment.
2. **A table of items + a join table.** − A catalogue that only developers change does not need rows; two tables and a migration per new item.
3. **Static catalogue in code + one array column on `buyer_accounts` (chosen).**

## Decision
- **Catalogue (code, not a table):** `frontend/src/shared/avatar/wardrobe.ts` — item ID, slot, kind, picture, `priceUah: number | null` (all `null` = free, not shown), and for overlays their place on each body in % of the canvas (`left`, `top`, `width`, `rotate`). The backend mirror `ua.fulla.buyer.AvatarCatalog` holds only ID → slot. Both are checked against `frontend/src/shared/avatar/avatarItems.examples.json` in JUnit and Vitest (R-T17). A new item = one catalogue entry + its picture (+ the line in `AvatarCatalog`, its names in `messages.uk.ts`); a new slot = one entry in `SLOTS`.
- **Items now (2026-12-02):** slot `head` — `beanie-hat`, `bow`, `crown`, `mushroom-hat`, `wizard-hat`; slot `eyes` — `sunglasses`, `heart-glasses`; slot `body` — `hoodie-fulla`. All are overlays. The hats and glasses are pictures of the item alone, placed on the plain hedgehog by fixed numbers; the hoodie is drawn on the hedgehog's own 512×512 canvas and pose with the head cut out, so its fit is `CANVAS_FIT` (0/0/100%/0°). Slots in drawing order: `body`, `eyes`, then `head` (the hoodie is under everything; the brims of the hats cover the arm of the glasses).
- **Rules:** one item per slot (the crown replaces the bow, the heart glasses replace the sunglasses); different slots always combine (the hoodie goes with any glasses and any hat).
- **Removed 2026-12-02:** `scarf` (slot `neck`), `hoodie-bear` and `hoodie-frog` (slot `costume`, which replaced the hedgehog's picture) and the rule that `head` and `costume` do not combine. The code keeps the `costume` kind, so a costume can come back as one catalogue entry. IDs still stored in `avatar_items` are not migrated: `GET` leaves them out, the next `PUT` drops them.
- **Storage:** migration `V20261208_1200__buyer_avatar_items.sql` adds `buyer_accounts.avatar_items text[] NOT NULL DEFAULT '{}'`. No new table, no trigger.
- **API:** `GET /api/me/avatar` → `{ itemIds }`; `PUT /api/me/avatar { itemIds }` replaces the whole set (a retry is harmless) and answers with it. Buyer session only (`/api/me/**`, ROLE_BUYER), CSRF on the PUT. An unknown ID, two items in a slot or more than 10 IDs → `400 VALIDATION_FAILED` with `fields.itemIds` (no new error code: the UI never sends such a set). No session → `401`, a brand session → `403`.
- **Client:** one TanStack Query cache (`["buyer", "avatar"]`) for every avatar; a click updates it at once and saves with `PUT`; on an error the previous set comes back and an alert says the save failed. The query is cleared with the rest of the account's data on login and logout.

## Consequences
- **Simpler:** the same dressed hedgehog in the header, on `/account` and in the wardrobe, on any device of the account. Adding an item needs no migration.
- **Harder:** the catalogue exists twice (TS with pictures, Java with slots); the shared examples file keeps them in step. An ID removed from the catalogue may still be stored: `GET /api/me/avatar` leaves it out, the client ignores unknown IDs too, the next `PUT` drops it.
- **Known limit:** accounts created before 2026-11-28 without a name fail any `UPDATE` (the `NOT VALID` name CHECK of `V20261128_1200`), so they cannot save an outfit until they get a name; such rows exist only in old local dev databases.
- **NFR-19:** a registered buyer's row now also holds item IDs. They are not personal data (a fixed list of cartoon clothes), are never shared and are not tied to purchases. Guests still have nothing on the server; the wardrobe is only behind login.
- **Postponed:** prices and paid items, more slots and items, the wardrobe for guests.

## Related stories
US-03 (the buyer's profile, `/account`). ADR-0006, ADR-0012, ADR-0016.
