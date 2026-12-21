-- ADR-0037: brand rewards. Written only by ua.fulla.rewards (scheduled jobs and the
-- administrator); values are lower case in the DB and UPPER_CASE in JSON. No triggers, no DELETE.

-- 1. The daily snapshot of a brand: its level, badges and the numbers behind them. One row per
--    brand and Kyiv day; a second run of the same day replaces it (ON CONFLICT).
CREATE TABLE brand_rewards (
    id                    uuid         NOT NULL DEFAULT gen_random_uuid(),
    brand_id              uuid         NOT NULL,
    period                date         NOT NULL,
    tier                  varchar(10)  NOT NULL,
    badges                varchar(20)[] NOT NULL DEFAULT '{}',
    completed_orders_90d  integer      NOT NULL,
    verified_reviews      integer      NOT NULL,
    rating_average        numeric(3,2),
    shipped_fast          integer      NOT NULL,
    shipping_sample       integer      NOT NULL,
    reply_median_hours    numeric(8,2),
    reply_sample          integer      NOT NULL,
    returned_items_90d    integer      NOT NULL,
    sold_items_90d        integer      NOT NULL,
    computed_at           timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT brand_rewards_pk PRIMARY KEY (id),
    CONSTRAINT brand_rewards_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    CONSTRAINT brand_rewards_one_per_day UNIQUE (brand_id, period),
    CONSTRAINT brand_rewards_tier CHECK (tier IN ('new', 'silver', 'gold')),
    CONSTRAINT brand_rewards_badges CHECK (
        badges <@ ARRAY['buyers_favorite', 'fast_shipping', 'fast_replies', 'few_returns']::varchar(20)[]),
    CONSTRAINT brand_rewards_numbers CHECK (completed_orders_90d >= 0 AND verified_reviews >= 0
        AND shipped_fast BETWEEN 0 AND shipping_sample AND reply_sample >= 0
        AND returned_items_90d >= 0 AND sold_items_90d >= 0)
);

CREATE INDEX brand_rewards_period_idx ON brand_rewards (period DESC);

-- 2. «Бренд тижня»: one per week (starts Monday 00:00 Kyiv, lasts 5 days); the numbers it won
--    with; the administrator may end it early with a reason.
CREATE TABLE brand_of_week (
    id               uuid         NOT NULL DEFAULT gen_random_uuid(),
    brand_id         uuid         NOT NULL,
    starts_at        timestamptz  NOT NULL,
    ends_at          timestamptz  NOT NULL,
    completed_orders integer      NOT NULL,
    items            integer      NOT NULL,
    amount_uah       integer      NOT NULL,
    reviews          integer      NOT NULL,
    revoked_at       timestamptz,
    revoke_reason    varchar(500),
    revoked_by       uuid,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT brand_of_week_pk PRIMARY KEY (id),
    CONSTRAINT brand_of_week_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    CONSTRAINT brand_of_week_revoked_by_fk FOREIGN KEY (revoked_by) REFERENCES admin_accounts (id),
    CONSTRAINT brand_of_week_one_per_week UNIQUE (starts_at),
    CONSTRAINT brand_of_week_period CHECK (ends_at > starts_at),
    CONSTRAINT brand_of_week_numbers CHECK (completed_orders > 0 AND items > 0 AND amount_uah >= 0 AND reviews >= 0),
    CONSTRAINT brand_of_week_revoke_together CHECK (
        (revoked_at IS NULL) = (revoke_reason IS NULL) AND (revoked_at IS NULL) = (revoked_by IS NULL))
);

CREATE INDEX brand_of_week_brand_idx ON brand_of_week (brand_id, starts_at DESC);

-- 3. The administrator's manual removals: a badge or the level stays removed until `until`
--    (through the daily recounts); BRAND_OF_WEEK also bars the brand from winning until then.
CREATE TABLE brand_reward_revocations (
    id         uuid         NOT NULL DEFAULT gen_random_uuid(),
    brand_id   uuid         NOT NULL,
    reward     varchar(20)  NOT NULL,
    reason     varchar(500) NOT NULL,
    admin_id   uuid         NOT NULL,
    created_at timestamptz  NOT NULL DEFAULT now(),
    until      timestamptz  NOT NULL,
    CONSTRAINT brand_reward_revocations_pk PRIMARY KEY (id),
    CONSTRAINT brand_reward_revocations_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    CONSTRAINT brand_reward_revocations_admin_fk FOREIGN KEY (admin_id) REFERENCES admin_accounts (id),
    CONSTRAINT brand_reward_revocations_reward CHECK (reward IN ('buyers_favorite', 'fast_shipping', 'fast_replies',
        'few_returns', 'tier', 'brand_of_week')),
    CONSTRAINT brand_reward_revocations_reason CHECK (char_length(btrim(reason)) BETWEEN 1 AND 500),
    CONSTRAINT brand_reward_revocations_until CHECK (until > created_at)
);

CREATE INDEX brand_reward_revocations_brand_idx ON brand_reward_revocations (brand_id, until DESC);
