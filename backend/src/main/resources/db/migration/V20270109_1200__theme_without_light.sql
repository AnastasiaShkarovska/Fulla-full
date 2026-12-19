-- «Тема сайту» has three choices now: auto | dark | eye. «Світла» is gone: «Авто» is the site's
-- light theme, dark only when the system asks for it (prefers-color-scheme). A buyer who saved
-- 'light' gets 'auto' (the same look), then the CHECK refuses 'light'.
UPDATE buyer_accounts SET theme = 'auto' WHERE theme = 'light';

ALTER TABLE buyer_accounts
    DROP CONSTRAINT buyer_accounts_theme,
    ADD CONSTRAINT buyer_accounts_theme CHECK (theme IN ('auto', 'dark', 'eye'));
