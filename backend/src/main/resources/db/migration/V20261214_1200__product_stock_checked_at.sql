-- Low stock per size (ADR-0014, addendum 2026-12-02 (3)): when the demo import last read the
-- number of items left per size from the card's product page (Всі. Свої lists it only there,
-- «Залишилось 3 шт»). Each run checks the cards never checked first, then the oldest, within the
-- run's request budget. NULL = never checked: the card's quantities then follow its source only.
-- Confirmed by the product owner before the migration (2026-12-02). Not part of the API.
ALTER TABLE products
    ADD COLUMN stock_checked_at timestamptz NULL;
