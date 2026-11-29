-- Clothing categories (ADR-0019): one fixed key per card from the list in data-model.md §2.3.
-- Every existing card starts as 'other'; the Java migration V20261203_1210 then fills them from
-- the product name (CategoryClassifier). The next import refines imported cards with the
-- source's own category data.
--
-- category_set_manually: the brand chose the category in the cabinet form. Imports never change
-- such a category. Only cards of an account brand can have it (demo cards have no owner to set it).
ALTER TABLE products
    ADD COLUMN category              varchar(20) NOT NULL DEFAULT 'other',
    ADD COLUMN category_set_manually boolean     NOT NULL DEFAULT false,
    ADD CONSTRAINT products_category_known CHECK (category IN (
        'tops', 'shirts', 'knitwear', 'dresses', 'skirts', 'trousers', 'shorts', 'jackets',
        'outerwear', 'suits', 'jumpsuits', 'home', 'other')),
    ADD CONSTRAINT products_category_manual_brand_only
        CHECK (NOT category_set_manually OR brand_id IS NOT NULL);
