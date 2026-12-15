# ADR-0032: Банер бренду: три режими — how a brand's slide of the home page's hero carousel looks

## Status
Proposed — 2026-12-14. Product request of the team. Builds on the hero carousel of the home page (`features/catalog/HeroCarousel.tsx`, `heroSlides.ts`) and the optional `brand_profiles.hero_photo_url` (migration `V20261224_1200`), which held one external `https://` photo.

## Context
Slides 2–7 of the hero carousel advertise brands: a cherry panel with the name on the left and two photo cards of the brand on the right, picked automatically from its Published cards in calm colours (`heroPhotoCards`, a warm cream veil over each photo). Brands asked to control this slide: some have a campaign shot (landscape) they want shown whole, others want to pick the two photos themselves. The old `heroPhotoUrl` (an `https://` link typed into the profile) was only a stand-in for the first card and could not be uploaded.

## Options
1. **Keep only the automatic slide.** + Nothing to build. − Brands can't show their campaign; a bad automatic pick can't be fixed.
2. **Free layout editor** (crop, position, text colour). + Full control. − Much UI, many ways to break the carousel's look; the carousel's animation and panel must stay untouched.
3. **Three fixed modes (chosen).** The brand picks one of three layouts that fit the existing slide; the panel, the animation, the arrows, the dots and the hedgehog slide stay exactly as they are.

## Decision
Option 3.
- **Modes** (`brand_profiles.hero_mode varchar(10) NOT NULL DEFAULT 'AUTO'`, `CHECK IN ('AUTO','WIDE','PAIR')`):
  - `AUTO` «FULLA обере сама» — the current automatic slide (two photos of its cards in harmonious colours, the warm veil).
  - `WIDE` «Одне горизонтальне» — one landscape photo (`hero_photo_url`) over the whole right part of the slide, `object-fit: cover`, centred; on a phone over the whole width above the cherry strip.
  - `PAIR` «Два вертикальні» — two portrait photos (`hero_photo_url`, `hero_photo_url_2`, in the brand's order) in the two existing photo cards.
  The brand's own photos are shown in their true colours: no warm veil, no brightness filter.
- **Photos**: an external `https://` URL (ADR-0007) or an image the brand uploaded, stored as `/api/images/<uuid>`. The service accepts an uploaded image only when `images.brand_id` is the session's brand (T-8) → else `400 PROFILE_INVALID` on that field. Both columns have the same `CHECK` (`https://…` or `^/api/images/<lower-case uuid>$`). For `PAIR` the brand may also pick photos of its own Published products in the cabinet (their stored `photoUrl`, already one of the two forms).
- **Rules** (service, not the DB): after the save `WIDE` needs the first photo, `PAIR` both; `AUTO` needs none and **clears none**, so the brand can go back to its own mode. `null` keeps a field, `""` clears a photo.
- **Size** is checked **in the browser only** before the save (`naturalWidth` / `naturalHeight`): `WIDE` landscape ≥ 1800×1200, `PAIR` portrait ≥ 900×1200. The server never fetches or decodes the photos (A-15, ADR-0007).
- **API**: `PUT /api/brand/profile` takes `heroMode`, `heroPhotoUrl`, `heroPhotoUrl2`; `GET /api/brands` returns `heroMode` and `heroPhotoUrls` (0–2 addresses in order), only for a consented registered brand whose mode has its photos, else `AUTO` / `[]`; `heroPhotoUrl` stays for older clients (= the first of `heroPhotoUrls`).
- **Fallback**: if one of the brand's photos fails to load on the home page, that slide falls back to `AUTO` (never empty).
- **Migration** `V20261231_1300__brand_hero_modes.sql`: a brand that already had a `hero_photo_url` (the old "one photo over the whole slide") becomes `WIDE`; the others `AUTO`.

## Consequences
- \+ Brands control their slide without touching the carousel's look or motion; the automatic slide stays the default.
- \+ No new table, no new endpoint, no new dependency; uploads reuse `POST /api/images` (≤ 5 MB, magic bytes).
- − The size rule can be skipped by a client that calls the API directly; a small photo then only looks soft — accepted (the browser check is UX, the DB keeps the address rules).
- − Two more columns on `brand_profiles` (`data-model.md` §2.2 should list `hero_photo_url`, `hero_photo_url_2`, `hero_mode`).
- The cabinet block «Банер на головній» on `/brand/profile` replaces the old «Фото для банера» URL field and has its own «Зберегти»; the profile form no longer sends the hero fields (the server keeps them).

## Related stories
US-22.1 (brand profile), US-08.2 (brands in the catalogue); ADR-0007 (images), ADR-0015 (`GET /api/brands`).
