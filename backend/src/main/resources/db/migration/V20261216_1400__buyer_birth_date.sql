-- Date of birth instead of the birth year (ADR-0027, replaces the column of ADR-0024).
-- Optional: NULL = not given. The CHECK is the fixed lower bound; "not in the future" moves
-- every day, so it is enforced by Bean Validation (@BirthDate) and the zod schema.
ALTER TABLE buyer_accounts
    ADD COLUMN birth_date date NULL
        CONSTRAINT buyer_accounts_birth_date_ck CHECK (birth_date >= DATE '1900-01-01');

-- A year saved before becomes the 1st of January of that year (its age stays the same or is
-- one year more until the buyer corrects the day).
UPDATE buyer_accounts
SET birth_date = make_date(birth_year, 1, 1)
WHERE birth_year IS NOT NULL;

ALTER TABLE buyer_accounts DROP COLUMN birth_year;
