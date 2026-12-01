-- Brand feed import report (ADR-0017, addendum 2026-12-02): how many products the feed lists,
-- how many of them are in FULLA now, and why the rest were not imported. Confirmed by the product
-- owner before the migration (2026-12-02). Nothing is removed; the old counts stay.
ALTER TABLE brand_imports
    ADD COLUMN total_count          integer NOT NULL DEFAULT 0,
    ADD COLUMN imported_count       integer NOT NULL DEFAULT 0,
    ADD COLUMN skipped_not_clothing integer NOT NULL DEFAULT 0,
    ADD COLUMN skipped_sold_out     integer NOT NULL DEFAULT 0,
    ADD COLUMN skipped_not_uah      integer NOT NULL DEFAULT 0,
    ADD COLUMN skipped_no_photo     integer NOT NULL DEFAULT 0,
    ADD COLUMN skipped_other        integer NOT NULL DEFAULT 0,
    ADD CONSTRAINT brand_imports_report_counts CHECK (
        total_count >= 0 AND imported_count >= 0
        AND skipped_not_clothing >= 0 AND skipped_sold_out >= 0
        AND skipped_not_uah >= 0 AND skipped_no_photo >= 0
        AND skipped_other >= 0);
