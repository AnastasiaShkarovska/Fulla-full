-- ADR-0035: «Запитати бренд» — a buyer's question threads about a product, answered by the
-- product's brand, a public Q&A the brand chooses, and reports to the FULLA administrator.
-- Values are lower case in the DB and UPPER_CASE in JSON. No triggers, no DELETE: every state
-- change is a conditional UPDATE in questions.QuestionRepository.

-- 1. A thread: one buyer, one product, that product's brand (a copy, so every list filters on
--    its own column, INV-07).
CREATE TABLE product_questions (
    id            uuid        NOT NULL DEFAULT gen_random_uuid(),
    product_id    uuid        NOT NULL,
    brand_id      uuid        NOT NULL,
    buyer_id      uuid        NOT NULL,
    topic         varchar(10) NOT NULL,
    status        varchar(10) NOT NULL DEFAULT 'open',
    is_public     boolean     NOT NULL DEFAULT false,
    -- A brand answer the buyer has not opened yet («Мої питання» badge).
    buyer_unread  boolean     NOT NULL DEFAULT false,
    -- Since when the buyer waits for an answer (the first unanswered buyer message); NULL when
    -- the last word is the brand's or the thread is closed. 24 h → highlighted in the cabinet.
    waiting_since timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    updated_at    timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT product_questions_pk PRIMARY KEY (id),
    CONSTRAINT product_questions_product_fk FOREIGN KEY (product_id) REFERENCES products (id),
    CONSTRAINT product_questions_brand_fk FOREIGN KEY (brand_id) REFERENCES brand_accounts (id),
    CONSTRAINT product_questions_buyer_fk FOREIGN KEY (buyer_id) REFERENCES buyer_accounts (id),
    CONSTRAINT product_questions_topic CHECK (topic IN ('size', 'material', 'stock', 'delivery', 'other')),
    CONSTRAINT product_questions_status CHECK (status IN ('open', 'answered', 'closed'))
);

CREATE INDEX product_questions_buyer_idx ON product_questions (buyer_id, updated_at DESC);
CREATE INDEX product_questions_brand_idx ON product_questions (brand_id, status, updated_at DESC);
CREATE INDEX product_questions_public_idx ON product_questions (product_id) WHERE is_public;

-- 2. The messages of a thread, in order. hidden_at: hidden by the administrator after a report.
CREATE TABLE question_messages (
    id          uuid          NOT NULL DEFAULT gen_random_uuid(),
    question_id uuid          NOT NULL,
    author_type varchar(5)    NOT NULL,
    text        varchar(1000) NOT NULL,
    hidden_at   timestamptz,
    created_at  timestamptz   NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT question_messages_pk PRIMARY KEY (id),
    CONSTRAINT question_messages_question_fk FOREIGN KEY (question_id) REFERENCES product_questions (id),
    CONSTRAINT question_messages_author CHECK (author_type IN ('buyer', 'brand')),
    CONSTRAINT question_messages_text CHECK (char_length(text) BETWEEN 1 AND 1000)
);

CREATE INDEX question_messages_question_idx ON question_messages (question_id, created_at);

-- 3. «Поскаржитися» on a message of the other side; one report per message and reporter.
CREATE TABLE question_reports (
    id            uuid         NOT NULL DEFAULT gen_random_uuid(),
    message_id    uuid         NOT NULL,
    reporter_type varchar(5)   NOT NULL,
    reporter_id   uuid         NOT NULL,
    reason        varchar(500),
    status        varchar(10)  NOT NULL DEFAULT 'open',
    resolution    varchar(10),
    resolved_by   uuid,
    resolved_at   timestamptz,
    created_at    timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT question_reports_pk PRIMARY KEY (id),
    CONSTRAINT question_reports_message_fk FOREIGN KEY (message_id) REFERENCES question_messages (id),
    CONSTRAINT question_reports_resolved_by_fk FOREIGN KEY (resolved_by) REFERENCES admin_accounts (id),
    CONSTRAINT question_reports_reporter CHECK (reporter_type IN ('buyer', 'brand')),
    CONSTRAINT question_reports_status CHECK (status IN ('open', 'resolved')),
    CONSTRAINT question_reports_resolution CHECK (
        (status = 'open' AND resolution IS NULL) OR (status = 'resolved' AND resolution IN ('dismissed', 'hidden'))),
    CONSTRAINT question_reports_once UNIQUE (message_id, reporter_type, reporter_id)
);

CREATE INDEX question_reports_status_idx ON question_reports (status, created_at DESC);
