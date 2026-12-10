-- «Твій стиль» on /account/style: a logged-in buyer's optional style preferences, used only to
-- order the swipe feed and «Усі товари» for them (a soft boost, never a filter). At most one row
-- per buyer (the buyer is the key); every list may be empty. The allowed values (brand keys of
-- GET /api/brands, the colour keys of the «Колір» filter, the style / fit / occasion keys, the
-- size labels and the category keys) are checked by StylePreferencesService, not here, so a new
-- brand or colour needs no migration. A guest keeps the same in localStorage only.

CREATE TABLE buyer_style_preferences (
    buyer_id        uuid        NOT NULL,
    brands          text[]      NOT NULL DEFAULT '{}',
    colors          text[]      NOT NULL DEFAULT '{}',
    disliked_colors text[]      NOT NULL DEFAULT '{}',
    styles          text[]      NOT NULL DEFAULT '{}',
    top_sizes       text[]      NOT NULL DEFAULT '{}',
    bottom_sizes    text[]      NOT NULL DEFAULT '{}',
    categories      text[]      NOT NULL DEFAULT '{}',
    fits            text[]      NOT NULL DEFAULT '{}',
    occasions       text[]      NOT NULL DEFAULT '{}',
    budget_min_uah  integer,
    budget_max_uah  integer,
    -- «Персональна стрічка» on /feed: false = the feed in its usual order, the choices kept.
    personal_feed   boolean     NOT NULL DEFAULT true,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT buyer_style_preferences_pk PRIMARY KEY (buyer_id),
    CONSTRAINT buyer_style_preferences_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT buyer_style_preferences_budget_min CHECK (budget_min_uah IS NULL OR budget_min_uah >= 0),
    CONSTRAINT buyer_style_preferences_budget_max CHECK (budget_max_uah IS NULL OR budget_max_uah > 0),
    CONSTRAINT buyer_style_preferences_budget_order
        CHECK (budget_min_uah IS NULL OR budget_max_uah IS NULL OR budget_min_uah <= budget_max_uah),
    CONSTRAINT buyer_style_preferences_brands_count CHECK (cardinality(brands) <= 50)
);
