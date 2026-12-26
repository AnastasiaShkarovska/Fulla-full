import { useMemo, useState, type ReactNode } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import type { FeedCard } from "../../api/types";
import { useDocumentTitle } from "../../shared/documentTitle";
import { useFavoritesLimit } from "../../shared/favoritesLimit";
import { sectionInUrl, withSection, type Section } from "../../shared/genders";
import { eventsTexts as t } from "../../shared/messages";
import { NotFoundPage } from "../../shared/NotFoundPage";
import { formatPrice } from "../../shared/price";
import { favoriteList, useProductList } from "../../shared/productLists";
import { ProductModal } from "../../shared/SavedProducts/ProductModal";
import catalogStyles from "../catalog/CatalogPage.module.css";
import { CatalogTile } from "../catalog/CatalogTile";
import {
  EVENT_KEYS,
  eventOf,
  eventOutfits,
  eventSelection,
  filterSelection,
  type EventGroupKey,
  type EventRule,
  type EventSelection,
} from "./eventRules";
import { EventFilters } from "./EventFilters";
import { filterInUrl, withFilter, type FilterChoice } from "./filterParams";
import { EventsMessage, useEventCards, type EventsStatus } from "./EventsPage";
import { EVENTS_PATH } from "./eventsPath";
import styles from "./Events.module.css";

/** Things of a row at first, and how many «Показати ще» adds: two rows on a laptop. */
const GROUP_STEP = 8;
const SECTION_CHOICES: readonly (Section | null)[] = [null, "women", "men"];

/** /events/:event: one event; an unknown one is a 404. */
export function EventPage() {
  const { event: key } = useParams();
  const event = eventOf(key);
  if (event === null) return <NotFoundPage />;
  // The key: another event starts from its first outfit and closed rows.
  return <OneEvent key={event.key} event={event} />;
}

function OneEvent({ event }: { event: EventRule }) {
  useDocumentTitle(`${t.events[event.key].name} — FULLA`);
  const [params, setParams] = useSearchParams();
  const section = sectionInUrl(params);
  const { cards, status, retry } = useEventCards();
  const [now] = useState(() => new Date());
  // Everything of the event in the section; the buyer's choice narrows it.
  const all = useMemo(
    () =>
      eventSelection(event, status === "success" ? cards : [], now, section),
    [event, cards, now, section, status],
  );
  const choice = useMemo(() => filterInUrl(params, all), [params, all]);
  const selection = useMemo(
    () => filterSelection(all, choice.filter),
    [all, choice],
  );
  const outfits = useMemo(
    () => eventOutfits(selection, all.cards),
    [selection, all],
  );
  const choose = (next: Partial<FilterChoice>) =>
    setParams(withFilter(params, next), {
      replace: true,
      preventScrollReset: true,
    });
  const [outfit, setOutfit] = useState(0);
  const [open, setOpen] = useState<FeedCard | null>(null);
  const favorites = useProductList(favoriteList);
  const favoriteIds = useMemo(
    () => new Set(favorites.map((item) => item.id)),
    [favorites],
  );
  const { limit } = useFavoritesLimit();
  return (
    <>
      <EventView
        status={status}
        selection={selection}
        filters={
          event.palette && all.groups.length > 0 ? (
            <EventFilters all={all} choice={choice} onChoose={choose} />
          ) : null
        }
        filtered={selection !== all}
        onReset={() => choose({ group: null, family: null, shades: [] })}
        section={section}
        sectionHref={(next) => `?${withSection(params, next).toString()}`}
        outfits={outfits}
        outfit={outfit}
        onNextOutfit={() => setOutfit((index) => index + 1)}
        favoriteIds={favoriteIds}
        favoritesLimit={limit}
        onOpen={setOpen}
        onRetry={retry}
      />
      <ProductModal product={open} onClose={() => setOpen(null)} />
    </>
  );
}

interface EventViewProps {
  status: EventsStatus;
  selection: EventSelection;
  /** «Що шукаєш» and «Кольорова гама» (EventFilters); null = an event without them. */
  filters?: ReactNode;
  /** A choice is on: nothing found then offers to drop it. */
  filtered?: boolean;
  onReset?: () => void;
  section: Section | null;
  sectionHref: (section: Section | null) => string;
  outfits: readonly (readonly FeedCard[])[];
  /** Which outfit is shown; it goes round. */
  outfit: number;
  onNextOutfit: () => void;
  favoriteIds: ReadonlySet<string>;
  favoritesLimit?: number;
  onOpen: (card: FeedCard) => void;
  onRetry: () => void;
}

export function EventView({
  status,
  selection,
  filters = null,
  filtered = false,
  onReset,
  section,
  sectionHref,
  outfits,
  outfit,
  onNextOutfit,
  favoriteIds,
  favoritesLimit,
  onOpen,
  onRetry,
}: EventViewProps) {
  const current = selection.event.key;
  const text = t.events[current];
  const query = section === null ? "" : `?gender=${section}`;
  const shownOutfit =
    outfits.length > 0 ? outfits[outfit % outfits.length] : undefined;
  return (
    <div className={styles.page}>
      <nav className={styles.switch} aria-label={t.switchLabel}>
        <ul>
          <li>
            <Link to={EVENTS_PATH}>{t.all}</Link>
          </li>
          {EVENT_KEYS.map((key) => (
            <li key={key}>
              <Link
                to={`${EVENTS_PATH}/${key}${query}`}
                aria-current={key === current ? "page" : undefined}
              >
                {t.events[key].name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <section
        className={styles.hero}
        aria-labelledby="event-title"
        data-with-outfit={shownOutfit === undefined ? undefined : ""}
      >
        <div className={styles.heroText}>
          <h1 id="event-title" className={styles.heroTitle}>
            {text.name}
          </h1>
          <p className={styles.heroLead}>{text.lead}</p>
          <p className={styles.tip}>{text.tip}</p>
          <ul className={styles.sections} aria-label={t.sectionsLabel}>
            {SECTION_CHOICES.map((choice) => (
              <li key={choice ?? "all"}>
                <Link
                  to={sectionHref(choice)}
                  replace
                  preventScrollReset
                  aria-current={choice === section ? "true" : undefined}
                >
                  {t.sections[choice ?? "all"]}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        {shownOutfit !== undefined && (
          <Outfit
            cards={shownOutfit}
            onOpen={onOpen}
            onNext={outfits.length > 1 ? onNextOutfit : null}
          />
        )}
      </section>

      {filters}

      {filtered && selection.groups.length === 0 ? (
        <div className={styles.message} role="status">
          <p>{t.emptyFilter}</p>
          <button type="button" className={styles.more} onClick={onReset}>
            {t.reset}
          </button>
        </div>
      ) : (
        <EventsMessage
          status={status}
          empty={selection.groups.length === 0}
          onRetry={onRetry}
        />
      )}
      {selection.groups.map((group) => (
        <Group
          // Another section or filter: the row is short again.
          key={`${group.key}-${section ?? "all"}-${selection.cards.length}`}
          name={group.key}
          cards={group.cards}
          favoriteIds={favoriteIds}
          favoritesLimit={favoritesLimit}
          onOpen={onOpen}
        />
      ))}
    </div>
  );
}

/** «Готовий образ»: 2–3 things worn together, their price and the next outfit. */
function Outfit({
  cards,
  onOpen,
  onNext,
}: {
  cards: readonly FeedCard[];
  onOpen: (card: FeedCard) => void;
  onNext: (() => void) | null;
}) {
  const total = cards.reduce((sum, card) => sum + card.priceUah, 0);
  return (
    <div className={styles.outfit} data-outfit="">
      <ul className={styles.outfitThings}>
        {cards.map((card) => (
          <li key={card.id}>
            <button
              type="button"
              className={styles.outfitThing}
              aria-label={t.thingLabel(card.name, formatPrice(card.priceUah))}
              onClick={() => onOpen(card)}
            >
              <img
                src={card.photoUrl}
                alt=""
                decoding="async"
                referrerPolicy="no-referrer"
              />
              <span className={styles.outfitName}>{card.name}</span>
              <span>{formatPrice(card.priceUah)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className={styles.outfitFoot}>
        <p>
          <span>{t.outfit}</span> <b>{formatPrice(total)}</b>
        </p>
        {onNext !== null && (
          <button type="button" className={styles.next} onClick={onNext}>
            {t.nextOutfit}
          </button>
        )}
      </div>
    </div>
  );
}

function Group({
  name,
  cards,
  favoriteIds,
  favoritesLimit,
  onOpen,
}: {
  name: EventGroupKey;
  cards: readonly FeedCard[];
  favoriteIds: ReadonlySet<string>;
  favoritesLimit?: number;
  onOpen: (card: FeedCard) => void;
}) {
  const [shown, setShown] = useState(GROUP_STEP);
  const id = `event-${name}`;
  return (
    <section className={styles.group} aria-labelledby={id} data-group={name}>
      <h2 id={id} className={styles.groupTitle}>
        {t.groups[name]}
        <span className={catalogStyles.count}>{cards.length}</span>
      </h2>
      <ul className={catalogStyles.grid}>
        {cards.slice(0, shown).map((card, index) => (
          <li key={card.id}>
            <CatalogTile
              card={card}
              isFavorite={favoriteIds.has(card.id)}
              index={index}
              onOpen={onOpen}
              favoritesLimit={favoritesLimit}
            />
          </li>
        ))}
      </ul>
      {cards.length > shown && (
        <button
          type="button"
          className={styles.more}
          aria-label={t.moreLabel(t.groups[name])}
          onClick={() => setShown((count) => count + GROUP_STEP)}
        >
          {t.more}
        </button>
      )}
    </section>
  );
}
