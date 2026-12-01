-- Brand feed import (ADR-0017, addendum 2026-12-02 (2)): a Rozetka / Prom YML feed is read too;
-- its imports are recorded as method 'yml', so the cabinet can show «Формат: YML (Rozetka/Prom)».
-- Confirmed by the product owner before the migration (2026-12-02). Only the CHECK changes.
ALTER TABLE brand_imports DROP CONSTRAINT brand_imports_method;
ALTER TABLE brand_imports
    ADD CONSTRAINT brand_imports_method
        CHECK (method IS NULL OR method IN ('feed', 'yml', 'shopify', 'sitemap'));
