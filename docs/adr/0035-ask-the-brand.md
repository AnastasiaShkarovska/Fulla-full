# ADR-0035: «Запитати бренд» — a buyer's questions about a product

## Status
Proposed — 2026-12-18. Product request of the team. Uses the FULLA administrator of [ADR-0034](0034-returns-and-exchanges.md) for reports, the review patterns of product reviews (public reading, the brand's cabinet, «нове»), and the demo mail of [ADR-0029](0029-platform-checkout.md) (letters go to the backend log). Not behind the checkout flag: a question needs no order.

## Context
A buyer often can't decide without asking the brand about size, material, stock or delivery. Today the only way is the brand's own site. The team wants questions inside FULLA:
- a question is about **one product** and goes to **that product's brand** only;
- the buyer and the brand talk in a thread (a short chat), the buyer sees answers in «Мої питання»;
- a good answer can be shown to everyone on the product, so others don't ask again;
- the buyer stays anonymous to other buyers;
- abuse (spam, insults) is reported, not blocked by guessing: links and phone numbers are allowed.

## Options
1. **A «Написати бренду» link to the brand's e-mail.** \+ No code. − The buyer leaves FULLA; no answers for others; brand e-mails exposed.
2. **Questions as a kind of review** (one table, a flag). \+ Reuses the reviews. − A review has one text and one reply, a rating and one per buyer and product; a question is a thread with states. Mixing them breaks both rules.
3. **Own tables: a question thread and its messages, a public Q&A projection, reports to the administrator (chosen).** \+ Clear states and access rules, a public «Питання і відповіді» without the buyer's name. − Two more tables, a third cabinet page, an administrator screen.

## Decision

### Who and where
| Who | API | Sees |
|---|---|---|
| Buyer (registered, `ROLE_BUYER`) | `/api/questions/**` | Only own threads |
| Brand (`ROLE_BRAND`) | `/api/cabinet/questions/**` | Only threads about its own products |
| Everyone | `GET /api/products/{id}/qa` | Only threads the brand marked «показати всім», only the first question and the first answer |
| Administrator (`ROLE_ADMIN`, ADR-0034) | `/api/admin/question-reports/**` | Reports and the reported messages |

- Another account's thread or message is **404 `NOT_FOUND`**, never 403 (Q-04). A wrong account type is 403. A guest gets 401 and the page shows «Увійдіть, щоб запитати» (BR-03: asking is optional, the feed stays open to guests).
- The brand of a thread is a copy of the product's `brand_id` at creation; every list filters on its own column (INV-07). The owner always comes from the session.

### A thread
- Created by the buyer: `{ productId, topic, text }`; the product must be **published** (else 404).
- **Topics:** `SIZE` (розмір і заміри), `MATERIAL` (склад і догляд), `STOCK` (наявність), `DELIVERY` (доставка), `OTHER`.
- **Messages:** author `BUYER` | `BRAND`, text 1–1000 characters after trimming; control characters other than line breaks and tabs are removed.
- **No HTML.** Text is stored and returned as plain text in JSON; the frontend renders it as React text (escaped), never as HTML. Links and phone numbers are kept as written and are not turned into links.
- **States:**
  ```
  OPEN ──brand answers──► ANSWERED ──buyer writes again──► OPEN
    │                        │
    └──────brand «Закрити»───┴──────► CLOSED (final: nobody writes; the thread stays readable)
  ```
  Every transition is one conditional `UPDATE … WHERE id = :id AND <owner> AND status IN (…)` (ADR-0009); 0 rows → re-read for `NOT_FOUND` or `409 INVALID_STATE`.
- **«Показати всім на сторінці товару»** (`is_public`): only the brand switches it, only once the thread has a brand answer (else `409 INVALID_STATE`). A closed thread may stay public.
- **Rate limits** (counted in the DB, like reviews): 5 new questions an hour per buyer (`fulla.questions.max-questions-per-hour`), 30 follow-up messages an hour per buyer (`fulla.questions.max-messages-per-hour`). Above → `429 TOO_MANY_REQUESTS`.

### What the public sees
`GET /api/products/{id}/qa` → `{ count, items: [{ id, topic, question, askedBy, askedAt, answer, answeredAt }] }`, newest answer first, at most 50.
- `question` = the first buyer message, `answer` = the first brand message. A hidden message (see reports) removes the thread from the list.
- `askedBy` = the buyer's first name + the first letter of the last name («Олена К.»), the first name alone when there is one word, or «Покупець» (the frontend's text for `null`). Never the e-mail or phone.

### Notifications (as the site already does them)
- **Badges:** the cabinet menu «Питання» shows the number of `OPEN` threads; the buyer's «Мої питання» (side menu, the account page) shows threads with an unread brand answer (`buyer_unread`, cleared when the buyer opens the thread).
- **Demo mail** to the backend log, `[DEMO MAIL]`, after the commit: the brand on a new question, the buyer (if it has an e-mail) on an answer. Only the product name and a link, never the message text.
- **24 hours:** an `OPEN` thread waiting longer than 24 h since the buyer's first unanswered message (`waiting_since`) is `overdue: true` and highlighted in the cabinet, first in the list.

### Reports
- «Поскаржитися» on a message of **the other side** in one's own thread (buyer ↔ brand): `POST …/messages/{id}/report { reason? ≤ 500 }`. Reporting one's own message → `400 VALIDATION_FAILED`. Repeated reports by the same account are one report.
- The administrator sees them in the tab «Скарги на питання» (`/admin/questions`) with the message, the thread's product and brand, and decides: `DISMISS` (nothing changes) or `HIDE` (the message shows «Повідомлення приховано модератором» to both sides and leaves the public Q&A). Every open report of the message is resolved with it.
- Nothing is filtered automatically: links and phones pass; the administrator sees what was reported.

### Schema (`V20270107_1200__product_questions.sql`)
- `product_questions` (id, product_id, brand_id, buyer_id, topic, status, is_public, buyer_unread, waiting_since, created_at, updated_at).
- `question_messages` (id, question_id, author_type, text ≤ 1000, hidden_at, created_at).
- `question_reports` (id, message_id, reporter_type, reporter_id, reason, status, resolution, resolved_by, resolved_at, created_at; unique per message and reporter).
- Lowercase values in the DB, UPPER_CASE in JSON. No triggers, no `DELETE`. The buyer data kept stays within NFR-19: the question texts are the buyer's own messages to a brand, like reviews.

## Consequences
- **Simpler:** the buyer gets an answer without leaving FULLA; good answers help every other buyer; the brand handles questions in its cabinet.
- **Harder:** a third cabinet page and a new administrator screen; brands must answer (the 24 h highlight is the only nudge); the administrator must look at reports.
- **Postponed:** real e-mail and push notifications; attachments; the buyer closing a thread; automatic spam detection; an SLA statistic for brands; questions from guests.
