-- «Гардероб їжачка»: the name the registered buyer gave the hedgehog, stored next to its worn
-- items (avatar_items). NULL = no name. The service trims it and checks the rule (1–20
-- characters: Ukrainian and Latin letters, digits, space, hyphen, apostrophe) before every
-- write; the CHECK only keeps the length.
ALTER TABLE buyer_accounts
    ADD COLUMN hedgehog_name varchar(20)
        CHECK (char_length(hedgehog_name) BETWEEN 1 AND 20);
