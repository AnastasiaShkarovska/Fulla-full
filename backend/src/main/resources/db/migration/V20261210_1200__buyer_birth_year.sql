-- Optional birth year of a registered buyer (ADR-0024), shown on /account as an age
-- («24 роки»). Only the year: no day or month. NULL = not given (the default; the field can be
-- cleared). The CHECK is a coarse guard: a CHECK must be immutable, so the moving upper bound
-- «current year − 13» is enforced by Bean Validation (@BirthYear) and the zod schema.
ALTER TABLE buyer_accounts
    ADD COLUMN birth_year smallint NULL
        CONSTRAINT buyer_accounts_birth_year_ck CHECK (birth_year BETWEEN 1920 AND 2100);
