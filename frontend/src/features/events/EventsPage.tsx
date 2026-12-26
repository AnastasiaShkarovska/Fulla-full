import { useMemo, useState } from "react";
import { Link } from "react-router";
import type { FeedCard } from "../../api/types";
import {
  useBrokenPhotoIds,
  withoutBrokenPhotos,
} from "../../shared/brokenPhotos";
import { useDocumentTitle } from "../../shared/documentTitle";
import { isFeedLoading, useFeed } from "../../shared/feedQuery";
import { useBlockingQuery } from "../../shared/HedgehogScreen/blockingLoad";
import { eventsTexts as t } from "../../shared/messages";
import { formatPrice } from "../../shared/price";
import { eventSelections, type EventSelection } from "./eventRules";
import { EVENTS_PATH } from "./eventsPath";
import styles from "./Events.module.css";

const NO_CARDS: readonly FeedCard[] = [];
/** Photos of the first event and of the others. */
const LEAD_PHOTOS = 3;
const TILE_PHOTOS = 2;

export type EventsStatus = "pending" | "error" | "success";

/** The whole catalogue without broken photos; «success» only once every page of it is here. */
export function useEventCards() {
  const feed = useFeed();
  useBlockingQuery(feed);
  const brokenPhotos = useBrokenPhotoIds();
  const items = feed.data?.items ?? NO_CARDS;
  const cards = useMemo(
    () => withoutBrokenPhotos(items, brokenPhotos),
    [items, brokenPhotos],
  );
  const status: EventsStatus =
    feed.status === "success" && isFeedLoading(feed.data)
      ? "pending"
      : feed.status;
  return { cards, status, retry: () => void feed.refetch() };
}

/** «Одяг на подію» (/events): every event with its photos; the one that is close comes first. */
export function EventsPage() {
  useDocumentTitle(`${t.menu} — FULLA`);
  const { cards, status, retry } = useEventCards();
  const [now] = useState(() => new Date());
  const selections = useMemo(
    () => (status === "success" ? eventSelections(cards, now) : []),
    [cards, now, status],
  );
  return <EventsView status={status} selections={selections} onRetry={retry} />;
}

/** Hook-free part of the page. */
export function EventsView({
  status,
  selections,
  onRetry,
}: {
  status: EventsStatus;
  selections: readonly EventSelection[];
  onRetry: () => void;
}) {
  const [lead, ...others] = selections;
  return (
    <section className={styles.page} aria-labelledby="events-title">
      <header className={styles.header}>
        <h1 id="events-title" className={styles.title}>
          {t.title}
        </h1>
        <p className={styles.subtitle}>{t.subtitle}</p>
      </header>
      <EventsMessage
        status={status}
        empty={selections.length === 0}
        onRetry={onRetry}
      />
      {lead !== undefined && <LeadEvent selection={lead} />}
      {others.length > 0 && (
        <ul className={styles.tiles}>
          {others.map((selection) => (
            <li key={selection.event.key}>
              <EventTile selection={selection} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Loading, the error with «Спробувати ще раз», or nothing found; null when there are things. */
export function EventsMessage({
  status,
  empty,
  onRetry,
}: {
  status: EventsStatus;
  empty: boolean;
  onRetry: () => void;
}) {
  if (status === "pending") {
    return (
      <p className={styles.message} role="status">
        {t.loading}
      </p>
    );
  }
  if (status === "error") {
    return (
      <div className={styles.message}>
        <p role="alert">{t.error}</p>
        <button type="button" onClick={onRetry}>
          {t.retry}
        </button>
      </div>
    );
  }
  if (!empty) return null;
  return (
    <div className={styles.message}>
      <p>{t.empty}</p>
      <Link to="/" className={styles.textLink}>
        {t.emptyLink}
      </Link>
    </div>
  );
}

/** The covers of an event: the first thing of every row, then the second ones. */
function covers({ event, groups }: EventSelection, count: number): FeedCard[] {
  const chosen = (event.covers ?? []).flatMap(
    (key) => groups.find((group) => group.key === key) ?? [],
  );
  const rows = [
    ...chosen,
    ...groups.filter((group) => !chosen.includes(group)),
  ];
  const result: FeedCard[] = [];
  for (let i = 0; result.length < count && i < count; i++) {
    for (const row of rows) {
      const card = row.cards[i];
      if (card !== undefined && result.length < count) result.push(card);
    }
  }
  return result;
}

function summary({ cards }: EventSelection): string {
  return t.summary(
    cards.length,
    formatPrice(Math.min(...cards.map((card) => card.priceUah))),
  );
}

function Photos({ cards }: { cards: readonly FeedCard[] }) {
  return (
    <div className={styles.photos} aria-hidden="true">
      {cards.map((card) => (
        <img
          key={card.id}
          src={card.photoUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
        />
      ))}
    </div>
  );
}

function LeadEvent({ selection }: { selection: EventSelection }) {
  const { key } = selection.event;
  const text = t.events[key];
  return (
    <Link
      to={`${EVENTS_PATH}/${key}`}
      className={styles.lead}
      data-event={key}
      aria-label={t.openLabel(text.name)}
    >
      <div className={styles.leadText}>
        <h2 className={styles.leadTitle}>{text.name}</h2>
        <p>{text.lead}</p>
        <p className={styles.leadSummary}>{summary(selection)}</p>
        <span className={styles.leadButton}>{t.open}</span>
      </div>
      {/* Its first row is what the event is about: the shine for New Year. */}
      <Photos cards={selection.groups[0]!.cards.slice(0, LEAD_PHOTOS)} />
    </Link>
  );
}

function EventTile({ selection }: { selection: EventSelection }) {
  const { key } = selection.event;
  const text = t.events[key];
  return (
    <Link
      to={`${EVENTS_PATH}/${key}`}
      className={styles.tile}
      data-event={key}
      aria-label={t.openLabel(text.name)}
    >
      <Photos cards={covers(selection, TILE_PHOTOS)} />
      <h2 className={styles.tileTitle}>{text.name}</h2>
      <p className={styles.tileSummary}>{summary(selection)}</p>
    </Link>
  );
}
