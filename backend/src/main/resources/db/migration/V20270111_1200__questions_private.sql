-- Questions about a product are private between the buyer and the brand: the public
-- «Питання і відповіді» on the product page and its «Показати всім» switch are gone.
-- No row is deleted: every thread stays with its buyer, its brand and the administrator's
-- reports; the threads that were shown to everyone become private again. The column stays
-- (no DROP of data that may be needed for an audit); nothing reads or sets it any more.
UPDATE product_questions SET is_public = false WHERE is_public;

COMMENT ON COLUMN product_questions.is_public IS
    'Unused since V20270111_1200: questions are private (buyer, brand, administrator only); always false.';
