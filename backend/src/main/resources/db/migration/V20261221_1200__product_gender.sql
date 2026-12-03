-- Who a card is for: 'women', 'men' or 'unisex' (the «Жіноче» / «Чоловіче» sections of the
-- catalogue and the feed; a unisex card is in both). Every existing card starts as 'unisex';
-- the Java migration V20261221_1210 then guesses imported cards from their name and product
-- URL (GenderClassifier), and the next import refines them with the source's category data.
-- Hand-made cards stay unisex until the brand picks «Для кого» in the cabinet form.
--
-- gender_set_manually: the brand chose it in the cabinet form; imports never change it.
ALTER TABLE products
    ADD COLUMN gender              varchar(10) NOT NULL DEFAULT 'unisex',
    ADD COLUMN gender_set_manually boolean     NOT NULL DEFAULT false,
    ADD CONSTRAINT products_gender_known CHECK (gender IN ('women', 'men', 'unisex')),
    ADD CONSTRAINT products_gender_manual_brand_only
        CHECK (NOT gender_set_manually OR brand_id IS NOT NULL);
