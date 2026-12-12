-- «Тема сайту» of a logged-in buyer (GET / PATCH /api/me/settings): auto = as the system
-- (prefers-color-scheme), light, dark, or eye («Для очей», a warm low-contrast paper theme). A
-- guest keeps the same in localStorage only (fulla-theme); after login the server's value wins.
ALTER TABLE buyer_accounts
    ADD COLUMN theme varchar(8) NOT NULL DEFAULT 'auto',
    ADD CONSTRAINT buyer_accounts_theme CHECK (theme IN ('auto', 'light', 'dark', 'eye'));
