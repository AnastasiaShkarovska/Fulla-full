import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Ref,
} from "react";
import { Link, useSearchParams } from "react-router";
import { isFeedLoading, useFeed } from "../../shared/feedQuery";
import { useHeaderFilters } from "../../shared/headerFilters";
import { FiltersBar } from "../../shared/FiltersBar/FiltersBar";
import type { FeedCard } from "../../api/types";
import { errorMessage } from "../../shared/errors";
import {
  SparkleIcon,
  CloseIcon,
  HeartIcon,
  QuestionIcon,
  UndoIcon,
} from "../../shared/icons";
import { catalogTexts as ct, feedTexts as t } from "../../shared/messages";
import { oneCardPerModel } from "../../shared/modelColors";
import { OpenProductCard } from "../../shared/ProductCard/ProductCard";
import { useColorChoice } from "../../shared/useColorChoice";
import {
  reportBrokenPhoto,
  useBrokenPhotoIds,
  withoutBrokenPhotos,
} from "../../shared/brokenPhotos";
import {
  showFavoritesLimit,
  useFavoritesLimit,
} from "../../shared/favoritesLimit";
import { addToFavorites, favoriteList } from "../../shared/productLists";
import {
  brandOptions,
  collectionOptions,
  filterCatalog,
  filterChips,
  filtersKey,
  priceRangeOf,
  sizeOptions,
  colorOptions,
  withoutColorFilter,
  withoutSeasonFilter,
  storeBadge,
  withSelectedSizes,
  type PriceRange,
} from "../catalog/catalog";
import {
  selectionIn,
  selectionToString,
  useCitySelection,
} from "../../shared/cities";
import { RestoreFiltersToast } from "../catalog/RestoreFiltersToast";
import { FilterPanel } from "../catalog/FilterPanel";
import { restoreLabel, withFilters } from "../catalog/filterState";
import { useCatalogFilters } from "../catalog/useCatalogFilters";
import catalogStyles from "../catalog/CatalogPage.module.css";
import { demoPictureNumber, withDemoFallback } from "./demoFeed";
import { HintDialog } from "./HintDialog";
import { SwipeGuideButton, SwipeGuideDialog } from "./SwipeGuideDialog";
import { LuckyBanner, useLuckySwipe } from "./LuckyBanner";
import { usePlatformDiscounts } from "../../shared/appConfig";
import { useQuickCart } from "../../shared/cart/QuickCart";
import { SectionOffer, SectionStep } from "./SectionStep";
import { offerStepFirst, stepParams } from "./sectionChoice";
import {
  saveSectionChoice,
  sectionCategories,
  type SectionChoice,
} from "../../shared/genders";
import { useSection } from "../../shared/useSection";
import { feedCommandForKey, openBrandSite } from "./keyboard";
import { MAX_IN_A_ROW, scoresAfterSwipe } from "./brandAffinity";
import {
  forgetViewed,
  loadBrandScores,
  loadFeedProgress,
  loadSwipeMemory,
  loadViewedAt,
  mergeViewed,
  saveBrandScores,
  saveFeedProgress,
  saveSwipeMemory,
} from "./session";
import { CollectionCard, CollectionDialog } from "./CollectionCard";
import { buildCollection, type FeedCollection } from "./feedCollections";
import type { CardReason } from "./feedRules";
import {
  forgetSwipe,
  sendSwipe,
  syncSwipes,
  useFeedSignals,
} from "./feedSignals";
import { isNew, popularityFrom } from "./freshness";
import { seasonOf, seasonalProfile } from "./season";
import { SEASONS, seasonCounts } from "../../shared/seasons";
import { REASON_ORDER, type DeckEntry, type RankContext } from "./smartDeck";
import {
  collectionDue,
  recordCollection,
  recordSwipe,
  surpriseDue,
} from "./swipeMemory";
import {
  canUndo,
  deckAfterUndo,
  emptyUndoHistory,
  pushUndo,
  undoEntries,
  undoLast,
} from "./undo";
import { arrangeFeed } from "./shuffle";
import { arrangePersonalDeck } from "./personalDeck";
import { feedBoosts, useRewards } from "../../shared/rewards";
import { chosenSortOf, sortProducts } from "../../shared/productSort";
import { brandKey } from "../catalog/catalog";
import { feedRankingTexts, styleTexts } from "../../shared/messages";
import { useSession } from "../../shared/session";
import {
  isEmptyStyle,
  isPersonalOn,
  useStylePreferences,
} from "../../shared/style/stylePreferences";
import { styleMatch } from "../../shared/style/styleRanking";
import { saveStyle } from "../../shared/style/styleSync";
import {
  feedBrandOptions,
  feedEndState,
  feedReducer,
  filteredQueue,
  pendingCards,
  swipeOutcome,
} from "./queue";
import { SwipeCard, type SwipeDirection } from "./SwipeCard";

import styles from "./FeedPage.module.css";
import { isNewArrivalsView } from "../../shared/newArrivals";

/** The feed query key; kept here for the tests and the cabinet (shared/feedQuery.ts). */
export { feedQueryKey } from "../../shared/feedQuery";

const PANEL_ID = "feed-filters";

/**
 * Swipe feed (US-08.1, US-08.2, US-09, US-10). Works anonymously, no forms in front (BR-03).
 * Filtered by the catalogue's filters (the same URL parameters, panel and chips as on /):
 * the queue is the unviewed cards that pass them; progress survives every filter change.
 */
export function FeedPage() {
  const feed = useFeed();
  const { items: loadedItems, isDemo } = useMemo(
    () => withDemoFallback(feed.data?.items, feed.isError, import.meta.env.DEV),
    [feed.data, feed.isError],
  );
  // A new random order on every visit, made once when the cards arrive (not per render, not
  // per filter change); a refetch keeps the order of the cards already there (state adjusted
  // during render).
  const [arranged, setArranged] = useState<{
    source: readonly FeedCard[];
    items: readonly FeedCard[];
  }>(() => ({
    source: loadedItems,
    items: arrangeFeed([], loadedItems, Math.random),
  }));
  if (arranged.source !== loadedItems) {
    setArranged({
      source: loadedItems,
      items: arrangeFeed(arranged.items, loadedItems, Math.random),
    });
  }
  const items = arranged.items;

  // Progress survives leaving the page and reloading the tab (session.ts).
  const [progress, dispatch] = useReducer(feedReducer, undefined, () =>
    loadFeedProgress(),
  );
  useEffect(() => {
    saveFeedProgress(progress);
  }, [progress]);
  // The buyer's taste per brand (brandAffinity.ts), kept next to the progress.
  const [brandScores, setBrandScores] = useState(() => loadBrandScores());
  useEffect(() => {
    saveBrandScores(brandScores);
  }, [brandScores]);
  // Streaks, recent skips and what was seen (swipeMemory.ts, ADR-0031), kept next to them.
  const [memory, setMemory] = useState(() => loadSwipeMemory());
  useEffect(() => {
    saveSwipeMemory(memory);
  }, [memory]);
  const { limit: favoritesLimit } = useFavoritesLimit();

  // ---- The buyer's place (header): shops nearby first, the badge, «Лише бренди…» ----
  const city = useCitySelection();
  const cityKey = selectionToString(city);
  const place = selectionIn(city);

  // ---- Filters: the catalogue's, shared through the URL ----
  const allOptions = useMemo(() => brandOptions(items), [items]);
  const knownBrands = useMemo(
    () => (feed.isPending ? null : new Set(allOptions.map((o) => o.key))),
    [feed.isPending, allOptions],
  );
  // Sizes of the whole catalogue (viewed cards too): a chosen size is not "unknown" just
  // because its cards were all swiped already.
  const knownSizes = useMemo(
    () =>
      feed.isPending ? null : new Set(sizeOptions(items).map((o) => o.key)),
    [feed.isPending, items],
  );
  // «Залишилось N карток» is announced only after the buyer changes a filter.
  const [announce, setAnnounce] = useState(false);
  const onFiltersChange = useCallback(() => setAnnounce(true), []);
  const {
    filters,
    filterKey,
    activeCount,
    toRestore,
    toggleBrand,
    toggleNearby,
    toggleSize,
    toggleColor,
    toggleSeason,
    applyPrice: applyPriceRange,
    resetPrice,
    removeChip,
    resetAll,
    restore,
  } = useCatalogFilters({
    knownBrands,
    knownSizes,
    nearbyAvailable: city.kind !== "all",
    remember: true,
    onChange: onFiltersChange,
    // ?collection= of a collection that is not offered is dropped once the catalogue is in.
    collectionItems:
      !feed.isPending && !isFeedLoading(feed.data) ? items : null,
  });
  // ---- «Жіноче» / «Чоловіче» / «Все» (?gender=), then the section's categories ----
  // The remembered section applies to /feed too; the step is offered by itself only to a
  // buyer who has never chosen, and again from «Розділ: …» above the card.
  const [stepSearch, setStepSearch] = useSearchParams();
  // «Свайпати <бренд>» of the hero carousel (/feed?brand=<key>): only that brand's cards, so the
  // remembered section is not added and the section offer is not shown.
  const brandFeed = brandFeedOf(filters.brands);
  const { section, choice: sectionChoice } = useSection({
    applyRemembered: brandFeed === null,
  });
  // A buyer who has never chosen gets «Що показати?» above the card — the card stays there and
  // works (BR-03: nothing in front of the feed). A choice opens the categories step.
  const [offerOpen, setOfferOpen] = useState(
    () => brandFeed === null && offerStepFirst(sectionChoice, stepSearch),
  );
  /** The step in the card's place: false = closed, else where it starts (null = first screen). */
  const [step, setStep] = useState<false | { startAt: SectionChoice | null }>(
    false,
  );
  const stepOpen = step !== false;
  // «ЖІНОЧЕ» etc.: the page's section, or «Все» once chosen.
  const stepInitial = section ?? (sectionChoice === "all" ? "all" : null);

  // «Фільтри · N» of the row of chips over the card (shared/FiltersBar) opens this page's drawer.
  const { open: filtersOpen, close: closeFilterPanel } = useHeaderFilters(
    PANEL_ID,
    activeCount,
  );

  /** The card that was just decided and is flying off; the next one is already under it. */
  const [flying, setFlying] = useState<{
    card: FeedCard;
    direction: SwipeDirection;
  } | null>(null);

  // The queue follows the filters, but never while a card is flying off: the new queue
  // takes over once its animation has ended (state adjusted during render).
  const [queueFilters, setQueueFilters] = useState(filters);
  if (flying === null && filtersKey(queueFilters) !== filterKey) {
    setQueueFilters(filters);
  }
  // «Повернути попередню» (undo.ts, ADR-0021): the last decisions, in this page's memory only;
  // they belong to the queue's filters, so a filter change clears them.
  const queueFilterKey = filtersKey(queueFilters);
  const [undoHistory, setUndoHistory] = useState(() =>
    emptyUndoHistory(queueFilterKey),
  );
  const undoable = undoEntries(undoHistory, queueFilterKey);
  /** The card coming back after an undo, and the side it comes from. */
  const [returning, setReturning] = useState<{
    cardId: string;
    from: SwipeDirection;
  } | null>(null);
  /** Counts undos: a new <p> in the live region each time («Картку повернуто»). */
  const [undoCount, setUndoCount] = useState(0);
  const pendingAll = pendingCards(items, progress);
  // A card whose photo did not load leaves the queue: the next one is shown at once.
  const brokenPhotos = useBrokenPhotoIds();
  const queueItems = useMemo(
    () =>
      filterCatalog(
        withoutBrokenPhotos(items, brokenPhotos),
        queueFilters,
        city,
      ),
    // cityKey stands for the selection object, which is new on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, queueFilters, cityKey, brokenPhotos],
  );
  const itemsById = useMemo(
    () => new Map(items.map((card) => [card.id, card])),
    [items],
  );
  /** Brands of the last decided cards: one brand never fills MAX_IN_A_ROW+1 places in a row. */
  const recentKeys = useCallback(
    (viewedIds: readonly string[]): string[] =>
      viewedIds
        .slice(-MAX_IN_A_ROW)
        .map((id) => itemsById.get(id))
        .filter((card) => card !== undefined)
        .map((card) => brandKey(card.brandName)),
    [itemsById],
  );

  // The order of the swipe queue (brandAffinity.ts): liked brands more often, skipped ones
  // less. Drawn only when the queue itself changes (data, filters once the card has flown off,
  // the city) and after a decision — never per render or when the panel opens. The cards on
  // screen (the top one and the one under it) always keep their places (state adjusted during
  // render).
  // «Персональна стрічка» (shared/style): the buyer's style preferences reorder the deck after
  // the cards on screen — a soft boost, never a filter; a change of them redraws it.
  const stylePrefs = useStylePreferences();
  const isBuyer = useSession().data?.accountType === "BUYER";
  // «Щасливий свайп»: only for a logged-in buyer, never for a guest, and only while FULLA's own
  // discounts are on (ADR-0033): otherwise nothing is asked and no banner is shown.
  const platformDiscounts = usePlatformDiscounts();
  const { offer: luckyOffer, ask: askLucky } = useLuckySwipe(
    isBuyer && platformDiscounts,
  );
  // ADR-0031: the season / weather of the buyer's place and «Популярне» — one request per visit
  // and place (cached on the server), never per swipe.
  const signals = useFeedSignals(cityKey);
  const popularity = useMemo(() => popularityFrom(signals?.popular), [signals]);
  const seasonal = useMemo(
    () => seasonalProfile(signals, new Date()),
    [signals],
  );
  // ADR-0037: the brands' levels and the new-brand boost, a soft multiplier of their cards.
  const rewards = useRewards();
  const brandBoosts = useMemo(() => feedBoosts(rewards.data), [rewards.data]);
  const rankContext = useCallback(
    (scores: typeof brandScores, swipes: typeof memory): RankContext => ({
      now: Date.now(),
      scores,
      prefs: stylePrefs,
      seasonal,
      popularity,
      memory: swipes,
      brandBoosts,
    }),
    [stylePrefs, seasonal, popularity, brandBoosts],
  );
  // «Свайпати новинки» of the catalogue menu (/feed?new=true, ADR-0036): only the new arrivals,
  // the newest first publication first. An old /feed?sort=newest: every card, the newest first.
  const newestMode: "new" | "newest" | null = isNewArrivalsView(stepSearch)
    ? "new"
    : chosenSortOf(stepSearch) === "newest"
      ? "newest"
      : null;
  const [deck, setDeck] = useState<{
    source: readonly FeedCard[] | null;
    newest: "new" | "newest" | null;
    style: typeof stylePrefs | null;
    signals: typeof signals | null;
    ids: readonly string[];
    /** Why each card is there (ADR-0031 п. 9). */
    reasons: Readonly<Record<string, readonly CardReason[]>>;
  }>({
    source: null,
    newest: null,
    style: null,
    signals: null,
    ids: [],
    reasons: {},
  });
  if (
    deck.source !== queueItems ||
    deck.newest !== newestMode ||
    deck.style !== stylePrefs ||
    deck.signals !== (signals ?? null)
  ) {
    const unviewed = pendingCards(queueItems, progress);
    const onScreen = deck.ids
      .filter((id) => unviewed.some((card) => card.id === id))
      .slice(0, 2);
    setDeck({
      source: queueItems,
      newest: newestMode,
      style: stylePrefs,
      signals: signals ?? null,
      ...deckOf(
        newestMode !== null
          ? // The first feed page is small: until the whole catalogue is in, the newest
            // card may still come, so the top is not kept yet.
            newestDeck(
              unviewed,
              feed.isPending || isFeedLoading(feed.data) ? [] : onScreen,
              newestMode === "new",
            )
          : arrangePersonalDeck(
              unviewed,
              {
                head: onScreen,
                selection: city,
                random: Math.random,
                recentBrands: recentKeys(progress.viewedIds),
              },
              rankContext(brandScores, memory),
            ),
      ),
    });
  }
  /** A collection card on top of the deck (ADR-0031 п. 8), and the side it flies off to. */
  const [collection, setCollection] = useState<FeedCollection<FeedCard> | null>(
    null,
  );
  const [collectionExit, setCollectionExit] = useState<SwipeDirection | null>(
    null,
  );
  const [collectionOpen, setCollectionOpen] = useState(false);
  // «Двічі натисніть на картку — одразу в кошик».
  const quickCart = useQuickCart();
  /**
   * The collection just liked or skipped, so «Повернути» brings IT back (not the card before
   * it): the collection, the memory and progress before it, and the products it added to
   * «Вподобане». null after the next card's decision.
   */
  const [lastCollection, setLastCollection] = useState<{
    collection: FeedCollection<FeedCard>;
    memory: typeof memory;
    progress: typeof progress;
    added: string[];
  } | null>(null);
  const pending = useMemo(() => {
    const queueById = new Map(queueItems.map((card) => [card.id, card]));
    const inDeck = new Set(deck.ids);
    // One card per model (queue.ts pendingCards): a colour liked or skipped decides its model.
    return oneCardPerModel([
      ...pendingCards(
        deck.ids
          .map((id) => queueById.get(id))
          .filter((card) => card !== undefined),
        progress,
        queueItems,
      ),
      // Never lose a card: one the deck doesn't know yet goes last.
      ...pendingCards(queueItems, progress).filter(
        (card) => !inDeck.has(card.id),
      ),
    ]);
  }, [deck.ids, queueItems, progress]);
  const deckTop = pending[0] ?? null;
  // Colour switching on the top card: like, skip, «Додати в кошик» and «Приміряти» act on
  // the colour shown (shared/useColorChoice.ts).
  const { shown: current, choose: chooseColor } = useColorChoice(deckTop);
  // Only while that card is still on top: a card gone from the queue never blocks the page.
  const isReturning = returning !== null && returning.cardId === current?.id;
  /** Unviewed cards under the filters as they are now: the drawer's «Показати N товарів». */
  const resultCount = filteredQueue(items, filters, progress, city).length;
  const [flipped, setFlipped] = useState(false);
  // Opens only by the «?» button, never on its own.
  const [hintOpen, setHintOpen] = useState(false);
  // «Як працює свайп-стрічка»: the window and the button that opened it (focus goes back there).
  const [guideOpen, setGuideOpen] = useState(false);
  const guideOpener = useRef<HTMLButtonElement | null>(null);
  const openGuide = (button: HTMLButtonElement) => {
    guideOpener.current = button;
    setGuideOpen(true);
  };

  /** Like or skip of the current card: swipe, buttons and keys all end here (BR-11). */
  const decide = useCallback(
    (direction: SwipeDirection): boolean => {
      // While a card is flying off nothing else is accepted (US-10 S2); the reducer also
      // ignores a second decision for the same ID.
      if (flying !== null || current === null || isReturning) return false;
      // «Вподобане» full: the like is refused, the card stays (it snaps back) and the dialog
      // explains why; a skip always works.
      const outcome = swipeOutcome(
        progress,
        favoriteList.read(),
        current.id,
        direction,
        favoritesLimit,
      );
      if (outcome.blocked) {
        showFavoritesLimit();
        return false;
      }
      // The reducer ignores a second decision on the same card: nothing changes then.
      if (outcome.progress === progress) return false;
      const nextScores = scoresAfterSwipe(
        brandScores,
        progress,
        outcome,
        current,
        direction,
      );
      let nextMemory = recordSwipe(
        memory,
        current,
        direction === "right" ? "like" : "skip",
      );
      // The card under this one is already visible: it becomes the top card, only the rest
      // of the queue is drawn again with the new scores (without the model of this one).
      const rest = pending.filter(
        (card) =>
          card.id !== current.id &&
          card.id !== deckTop?.id &&
          (current.modelKey === undefined ||
            card.modelKey !== current.modelKey),
      );
      // A collection about every 25 cards (п. 8); none when fewer than 3 products fit.
      let nextCollection: FeedCollection<FeedCard> | null = null;
      if (collectionDue(nextMemory)) {
        nextCollection = buildCollection(
          rest,
          rankContext(nextScores, nextMemory),
        );
        if (nextCollection === null) {
          nextMemory = { ...nextMemory, sinceCollection: 0 };
        }
      }
      setDeck({
        source: queueItems,
        newest: newestMode,
        style: stylePrefs,
        signals: signals ?? null,
        ...deckOf(
          newestMode !== null
            ? newestDeck(rest, [], newestMode === "new")
            : arrangePersonalDeck(
                rest,
                {
                  // After 10 «Не сьогодні» in a row the very next card is a surprise (п. 7).
                  head:
                    rest[0] === undefined || surpriseDue(nextMemory)
                      ? []
                      : [rest[0].id],
                  selection: city,
                  random: Math.random,
                  recentBrands: recentKeys(outcome.progress.viewedIds),
                },
                rankContext(nextScores, nextMemory),
              ),
        ),
      });
      setBrandScores(nextScores);
      setMemory(nextMemory);
      setCollection(nextCollection);
      setLastCollection(null);
      // A buyer's swipes are kept on the server for 14 days (п. 3).
      if (isBuyer) sendSwipe(current.id, Date.now());
      // «Щасливий свайп» (buyers only): the server may give an offer for the next card (the
      // one under this one, which comes on top now).
      const next = pending.find(
        (card) => card.id !== current.id && card.id !== deckTop?.id,
      );
      if (isBuyer && next !== undefined) askLucky(next.id);
      dispatch({
        type: direction === "right" ? "like" : "skip",
        id: current.id,
      });
      // A like (swipe right or «Сподобалось») goes to the one «Вподобане» (localStorage).
      const favorite =
        direction === "right"
          ? addToFavorites(current, favoriteList, favoritesLimit)
          : null;
      // Remembered for «Повернути попередню» with the state before it (a blocked like never
      // gets here).
      setUndoHistory((history) =>
        pushUndo(history, queueFilterKey, {
          cardId: current.id,
          direction,
          addedToFavorites: favorite === "added",
          progressBefore: progress,
          scoresBefore: brandScores,
          memoryBefore: memory,
        }),
      );
      setFlying({ card: current, direction });
      return true;
    },
    [
      current,
      flying,
      isReturning,
      progress,
      favoritesLimit,
      brandScores,
      memory,
      pending,
      deckTop,
      queueItems,
      queueFilterKey,
      city,
      recentKeys,
      stylePrefs,
      signals,
      rankContext,
      newestMode,
      isBuyer,
      askLucky,
    ],
  );

  const collectionShown = collection !== null && flying === null;

  /**
   * A swipe or button on the collection card: «Сподобалось» adds its products to «Вподобане»
   * (as far as the limit lets; the dialog explains a refusal) and counts them as liked;
   * «Не сьогодні» only skips the collection. Either way the count of п. 8 starts again.
   */
  const decideCollection = useCallback(
    (direction: SwipeDirection): boolean => {
      if (collection === null || collectionExit !== null) return false;
      const added: string[] = [];
      if (direction === "right") {
        for (const item of collection.items) {
          const already = favoriteList.has(item.id);
          const result = addToFavorites(item, favoriteList, favoritesLimit);
          if (result === "limit") {
            showFavoritesLimit();
            break;
          }
          if (!already) added.push(item.id);
          dispatch({ type: "like", id: item.id });
          if (isBuyer) sendSwipe(item.id, Date.now());
        }
      }
      setLastCollection({ collection, memory, progress, added });
      setMemory((previous) => recordCollection(previous));
      setCollectionExit(direction);
      return true;
    },
    [collection, collectionExit, favoritesLimit, isBuyer, memory, progress],
  );
  const handleCollectionExited = useCallback(() => {
    setCollection(null);
    setCollectionExit(null);
  }, []);
  /** Every like / skip of the page: the collection card while it is on top, else the card. */
  const act = useCallback(
    (direction: SwipeDirection): boolean =>
      collectionShown ? decideCollection(direction) : decide(direction),
    [collectionShown, decideCollection, decide],
  );

  // A buyer's swipes of the last 14 days: this browser's and the server's, once per visit.
  useEffect(() => {
    if (!isBuyer) return;
    let cancelled = false;
    syncSwipes(loadViewedAt())
      .then((items) => {
        if (cancelled) return;
        const viewedIds = mergeViewed(items);
        dispatch({ type: "merge", viewedIds });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isBuyer]);

  const undoBlocked =
    flying !== null ||
    isReturning ||
    filtersOpen ||
    hintOpen ||
    guideOpen ||
    stepOpen ||
    collection !== null;
  // Right after a collection the undo brings the collection back.
  const undoAllowed =
    lastCollection !== null
      ? !undoBlocked
      : canUndo(undoable, {
          flying: flying !== null,
          returning: isReturning,
          panelOpen: undoBlocked,
        });

  /**
   * «Повернути попередню»: the last decided card comes back on top (from the side it was swiped
   * to), the card on top goes right under it, the rest keeps its order. Progress, brand scores
   * and «Вподобане» (only if that swipe added the product) are as before the decision.
   * Ignored while a card flies off or comes back (double press).
   */
  const undo = useCallback(() => {
    if (!undoAllowed) return;
    if (lastCollection !== null) {
      // The collection comes back on top, as before its decision.
      for (const id of lastCollection.added) {
        favoriteList.remove(id);
        if (isBuyer) forgetSwipe(id);
      }
      dispatch({ type: "restore", progress: lastCollection.progress });
      setMemory(lastCollection.memory);
      setCollectionExit(null);
      setCollection(lastCollection.collection);
      setLastCollection(null);
      setUndoCount((count) => count + 1);
      return;
    }
    const result = undoLast(undoHistory, queueFilterKey, {
      favorites: favoriteList,
      forgetViewed: (cardId) => forgetViewed(cardId),
    });
    if (result === null) return;
    const { entry } = result;
    setUndoHistory(result.history);
    dispatch({ type: "restore", progress: result.progress });
    setBrandScores(result.scores);
    if (result.memory !== undefined) setMemory(result.memory);
    if (isBuyer) forgetSwipe(entry.cardId);
    setDeck((previous) => ({
      ...previous,
      ids: deckAfterUndo(
        pending.map((card) => card.id),
        entry.cardId,
      ),
    }));
    setFlipped(false);
    setReturning({ cardId: entry.cardId, from: entry.direction });
    setUndoCount((count) => count + 1);
  }, [
    undoAllowed,
    undoHistory,
    queueFilterKey,
    pending,
    isBuyer,
    lastCollection,
  ]);

  const handleEntered = useCallback(() => setReturning(null), []);

  // After a press of the button the focus stays on it, also when the page switched from
  // «Ви переглянули всі…» back to the card (a new button element there).
  const undoRef = useRef<HTMLButtonElement>(null);
  const refocusUndo = useRef(false);
  useEffect(() => {
    if (!refocusUndo.current) return;
    refocusUndo.current = false;
    undoRef.current?.focus();
  }, [undoCount]);

  const handleExited = useCallback(() => {
    setFlying(null);
    setFlipped(false);
  }, [setFlipped]);

  // Keyboard: ← not today, → like, space flips. Latest handlers via a ref.
  const keyHandlers = useRef({
    decide: act,
    flip: () => setFlipped((value) => !value),
    open: () => openBrandSite(current),
    undo,
    hasCard: current !== null && flying === null,
  });
  useEffect(() => {
    keyHandlers.current = {
      decide: act,
      flip: () => setFlipped((value) => !value),
      // «O»: the current card's product page, like «На сайт бренду» (withUtm, new tab).
      open: () => openBrandSite(current),
      // Backspace / Ctrl+Z: the same as the button (also on «Ви переглянули всі…»).
      undo,
      hasCard: current !== null && flying === null,
    };
  });
  const canAct =
    !hintOpen && !guideOpen && !filtersOpen && !stepOpen && !collectionOpen;
  useEffect(() => {
    if (!canAct) return;
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target instanceof HTMLElement ? event.target : null;
      const command = feedCommandForKey({
        key: event.key,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        shiftKey: event.shiftKey,
        targetTag: target?.tagName,
        targetEditable: target?.isContentEditable,
        targetNoSwipe: target?.closest("[data-no-swipe]") != null,
        code: event.code,
      });
      if (command === null) return;
      if (command === "undo") {
        event.preventDefault();
        keyHandlers.current.undo();
        return;
      }
      if (!keyHandlers.current.hasCard) return;
      event.preventDefault();
      if (command === "open") keyHandlers.current.open();
      else if (command === "flip") keyHandlers.current.flip();
      else keyHandlers.current.decide(command === "like" ? "right" : "left");
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canAct]);

  /** ✕, Escape, the backdrop or «Показати N товарів»: the focus returns to «Фільтри». */
  const closeFilters = closeFilterPanel;

  /** «Показати …» of the price group applies and closes the drawer. */
  const applyPrice = useCallback(
    (range: PriceRange) => {
      if (!applyPriceRange(range, true)) closeFilters();
    },
    [applyPriceRange, closeFilters],
  );

  const loaded = !feed.isPending && !(feed.isError && !isDemo);
  // ADR-0020: a ?collection= of the one chosen brand gets its chip with the collection's name.
  const chosenBrand =
    filters.brands.length === 1 ? filters.brands[0] : undefined;
  const chips = loaded
    ? filterChips(
        filters,
        allOptions,
        city,
        chosenBrand === undefined ? [] : collectionOptions(items, chosenBrand),
      )
    : [];
  // A new <p> per filter state, so the same number is announced again after another change.
  // While the drawer (a modal dialog) is open, the region lives inside it.
  const announcement = (
    <div className={catalogStyles.visuallyHidden} aria-live="polite">
      {announce && loaded && <p key={filterKey}>{t.cardsLeft(resultCount)}</p>}
    </div>
  );

  // Top of the deck: the flying card, else the current one. Under it: the next card.
  const top = flying?.card ?? current;
  // Under the collection card: nothing while it is on top (a product card of another shape
  // peeking out read as «two cards»); once it flies off the product card is on top under it.
  const under =
    flying !== null
      ? current
      : collectionShown && collectionExit === null
        ? null
        : (pending[1] ?? null);
  const actionsDisabled =
    current === null ||
    flying !== null ||
    isReturning ||
    collectionExit !== null;
  const undoButton = (
    <UndoButton
      buttonRef={undoRef}
      disabled={!undoAllowed}
      nothingToUndo={undoable.length === 0}
      onUndo={() => {
        refocusUndo.current = true;
        undo();
      }}
    />
  );

  /** Demo cards show a grey «Картинка N» stub; real cards keep their photo. */
  const photoStub = (card: FeedCard): string | undefined => {
    if (!isDemo) return undefined;
    const number = demoPictureNumber(card.id);
    return number === null ? undefined : t.demoPicture(number);
  };

  // The brand of /feed?brand=<key> as the catalogue spells it, in capitals («ANDRE TAN»).
  const brandFeedName =
    brandFeed === null
      ? null
      : (
          allOptions.find((option) => option.key === brandFeed)?.label ??
          brandFeed
        ).toLocaleUpperCase("uk");

  // «?»: a small tooltip on hover and keyboard focus, the instruction on click.
  const personalToggle = () =>
    void saveStyle(
      { ...stylePrefs, personalFeed: !stylePrefs.personalFeed },
      isBuyer,
    ).catch(() => undefined);
  const hintButton = (
    <span className={styles.hintWrap}>
      {/* Laptop: «Персональна стрічка» left of «?», one line (PersonalRow hides its own). */}
      <span className={styles.personalAboveHint}>
        <PersonalButton
          empty={isEmptyStyle(stylePrefs)}
          on={stylePrefs.personalFeed}
          onToggle={personalToggle}
        />
      </span>
      <span className={styles.hintItem}>
        <button
          type="button"
          className={styles.hintButton}
          aria-label={t.hintOpen}
          aria-haspopup="dialog"
          onClick={() => setHintOpen(true)}
        >
          <QuestionIcon />
        </button>
        {/* Shown on hover and on keyboard focus; the button already has the same aria-label. */}
        <span className={styles.hintTooltip} aria-hidden="true">
          {t.hintOpen}
        </span>
      </span>
      {/* «Як працює свайп-стрічка», third in the row (✦ ? 👆). On a phone and tablet beside a
          card it sits next to ✦ above the card (PersonalRow) instead. */}
      <SwipeGuideButton onOpen={openGuide} className={styles.guideAboveHint} />
    </span>
  );

  let content;
  // The swipe stage is on the page (not a status, an end state or the step before swiping).
  let cardShown = false;
  // No card to show yet, but more pages of the feed are on their way: wait for them rather than
  // say «all viewed» or «nothing passes the filters» too early (shared/feedQuery.ts).
  if (feed.isPending || (top === null && isFeedLoading(feed.data))) {
    content = <p className={styles.status}>{t.loading}</p>;
  } else if (feed.isError && !isDemo) {
    content = (
      <div className={styles.status}>
        <p role="alert">{errorMessage(feed.error)}</p>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={() => feed.refetch()}
        >
          {t.retry}
        </button>
      </div>
    );
  } else if (top === null && brandFeedName !== null && activeCount === 1) {
    // /feed?brand=<key> and nothing else: the brand's cards are all viewed.
    content = (
      <div className={styles.empty}>
        <p className={styles.emptyTitle}>{t.brandViewed(brandFeedName)}</p>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={resetAll}
        >
          {t.swipeAll}
        </button>
        <Link to="/" className={styles.primaryLink}>
          {t.toHome}
        </Link>
        {undoable.length > 0 && undoButton}
      </div>
    );
  } else if (
    top === null &&
    feedEndState(pendingAll.length, pending.length, activeCount) === "filtered"
  ) {
    // Unviewed cards exist, but none passes the filters.
    content = (
      <div className={styles.empty}>
        <p className={styles.emptyTitle}>{t.filtersEmpty}</p>
        <button
          type="button"
          className={styles.secondaryButton}
          onClick={resetAll}
        >
          {t.resetFilters}
        </button>
        <Link to={withFilters("/", filters)} className={styles.primaryLink}>
          {t.toCatalog}
        </Link>
      </div>
    );
  } else if (top === null) {
    // Everything viewed, or no published cards at all (US-08.1 S2, CL).
    content = (
      <div className={styles.empty}>
        <p className={styles.emptyTitle}>{t.allViewed}</p>
        <Link to="/favorites" className={styles.primaryLink}>
          {t.toFavorites}
        </Link>
        {/* The last card can still come back (ADR-0021). */}
        {undoable.length > 0 && undoButton}
      </div>
    );
  } else {
    cardShown = true;
    content = (
      <div className={styles.stage}>
        <div
          className={styles.deck}
          role="region"
          aria-label={t.cardRegion}
          // Hide the next card while the top one is flipped or turning; show it at once when
          // the top card flies off (the flip resets only after that). FeedPage.module.css.
          data-flipped={flipped && flying === null}
          data-flying={flying !== null}
        >
          {under !== null && (
            <div
              key={under.id}
              className={styles.underCard}
              aria-hidden="true"
              inert
            >
              {/* The same fields as on top; inert, so it does nothing. */}
              <OpenProductCard
                card={under}
                flipped={false}
                photoStub={photoStub(under)}
                storeBadge={storeBadge(under, city)}
                // Its photo loads before it comes on top: a broken one never gets there.
                onPhotoError={() => reportBrokenPhoto(under.id)}
              />
            </div>
          )}
          {/* The product card is already in place under a collection that flies off, so it
              does not mount (and jump) once the collection is gone. */}
          {(!collectionShown || collectionExit !== null) && (
            <SwipeCard
              // One key for every colour of a model: switching the colour keeps the card in place.
              key={top.modelKey ?? top.id}
              card={top}
              onSelectColor={flying === null ? chooseColor : undefined}
              exit={flying?.direction ?? null}
              onSwipe={decide}
              onExited={handleExited}
              flipped={flipped}
              onFlippedChange={setFlipped}
              onDoubleTap={() => quickCart.start(top)}
              photoStub={photoStub(top)}
              storeBadge={storeBadge(top, city)}
              onPhotoError={() => reportBrokenPhoto(top.id)}
              enterFrom={isReturning ? returning.from : null}
              onEntered={handleEntered}
            />
          )}
          {/* «Щасливий свайп»: over the card it is for, outside the shared card. */}
          {flying === null && !collectionShown && platformDiscounts && (
            <LuckyBanner offer={luckyOffer} cardId={current?.id ?? null} />
          )}
          {collectionShown && (
            <CollectionCard
              // Not the count of collections: it grows at the decision, and a new key would
              // mount a second card that flies off after the first («two cards»).
              key={`collection-${collection.theme}-${collection.items
                .map((item) => item.id)
                .join(",")}`}
              theme={collection.theme}
              items={collection.items}
              exit={collectionExit}
              onSwipe={(direction) => void decideCollection(direction)}
              onExited={handleCollectionExited}
              onOpen={() => setCollectionOpen(true)}
            />
          )}
        </div>

        {/* Beside the card where there is room, under it on a phone and tablet.
            «Не сьогодні» left, «Сподобалось» right — the same sides as the swipes. */}
        <button
          type="button"
          className={`${styles.actionButton} ${styles.skipButton}`}
          aria-label={
            collectionShown ? feedRankingTexts.collectionSkipLabel : t.skipLabel
          }
          disabled={actionsDisabled}
          onClick={() => act("left")}
        >
          <span className={styles.actionCircle}>
            <CloseIcon className={styles.actionIcon} />
          </span>
          <span className={styles.actionText}>{t.skip}</span>
        </button>
        {/* «Повернути попередню»: small, in its own column between the two (ADR-0021). */}
        {undoButton}
        {/* «?»: next to «Повернути попередню» on a phone and tablet, at the top of the
            «Сподобалось» column on a laptop; never over the card. */}
        {hintButton}
        <button
          type="button"
          className={`${styles.actionButton} ${styles.likeButton}`}
          aria-label={
            collectionShown ? feedRankingTexts.collectionLikeLabel : t.likeLabel
          }
          disabled={actionsDisabled}
          onClick={() => act("right")}
        >
          <span className={styles.actionCircle}>
            <HeartIcon className={styles.actionIcon} />
          </span>
          <span className={styles.actionText}>{t.like}</span>
        </button>
      </div>
    );
  }

  // The step before swiping takes the card's place (sectionChoice.ts).
  if (step !== false) {
    cardShown = false;
    content = (
      <SectionStep
        startAt={step.startAt}
        categoriesOf={(chosen) =>
          sectionCategories(withoutBrokenPhotos(items, brokenPhotos), chosen)
        }
        initialChoice={stepInitial}
        initialCategories={filters.categories}
        onStart={(chosen, categories) => {
          saveSectionChoice(chosen);
          setStepSearch((current) => stepParams(current, chosen, categories));
          setStep(false);
          setOfferOpen(false);
          onFiltersChange();
        }}
      />
    );
  }

  return (
    <section
      className={styles.page}
      aria-labelledby="feed-title"
      // «Що показати?» above the card: the card's height leaves room for it (FeedPage.module.css).
      data-offer={(offerOpen && !stepOpen) || undefined}
    >
      <h1 id="feed-title" className={styles.visuallyHidden}>
        {t.title}
      </h1>
      {/* With a card, «?» is in the stage beside it (no row of its own above the card). */}
      {!cardShown && <div className={styles.topBar}>{hintButton}</div>}

      {/* The row of filter chips over the card: «Фільтри · N» says how many are on (the
          chips themselves live in the panel, «Застосовані фільтри»); its height is counted in
          the card's (--feed-filters). Remembered filters are offered back by a short toast. */}
      <FiltersBar
        panelId={PANEL_ID}
        count={activeCount}
        className={styles.filtersBar}
      />
      <RestoreFiltersToast
        filters={toRestore}
        label={toRestore === null ? "" : restoreLabel(toRestore, allOptions)}
        ready={loaded}
        onRestore={restore}
      />
      {!filtersOpen && announcement}

      {brandFeed !== null && brandFeedName !== null && !stepOpen && (
        <BrandOnlyPlaque
          name={brandFeedName}
          onRemove={() => toggleBrand(brandFeed)}
        />
      )}

      {offerOpen && !stepOpen && (
        <SectionOffer
          onChoose={(chosen) => {
            setOfferOpen(false);
            setStep({ startAt: chosen });
          }}
        />
      )}

      {cardShown && top !== null && (
        <PersonalRow
          matched={
            isPersonalOn(stylePrefs) &&
            styleMatch(top, stylePrefs, undefined, brandKey).matched
          }
          reasons={collectionShown ? [] : (deck.reasons[top.id] ?? [])}
          empty={isEmptyStyle(stylePrefs)}
          on={stylePrefs.personalFeed}
          onToggle={personalToggle}
          onGuide={openGuide}
          onHint={() => setHintOpen(true)}
        />
      )}

      {content}

      {filtersOpen && (
        <FilterPanel
          id={PANEL_ID}
          // No side column on /feed: a drawer over the page on every size.
          isDrawer
          side="left"
          onClose={closeFilters}
          appliedPrice={priceRangeOf(filters)}
          onApplyPrice={applyPrice}
          onResetPrice={resetPrice}
          brandOptions={
            feed.isPending
              ? null
              : feedBrandOptions(pendingAll, allOptions, filters.brands)
          }
          selectedBrands={filters.brands}
          onToggleBrand={toggleBrand}
          nearby={
            place === null
              ? null
              : {
                  label: ct.nearbySwitchPlace(place),
                  on: filters.nearby === true,
                  onToggle: toggleNearby,
                }
          }
          // Like the brands: counted over the unviewed cards.
          sizeOptions={
            feed.isPending
              ? null
              : withSelectedSizes(sizeOptions(pendingAll), filters.sizes)
          }
          selectedSizes={filters.sizes}
          onToggleSize={toggleSize}
          // Like the sizes: over the unviewed cards, under the other filters.
          color={{
            options: feed.isPending
              ? null
              : colorOptions(
                  filterCatalog(pendingAll, withoutColorFilter(filters), city),
                  filters.colors ?? [],
                ),
            selected: filters.colors ?? [],
            onToggle: toggleColor,
          }}
          // «Сезон» only narrows the deck; the ranking by season and weather stays.
          season={{
            options: feed.isPending
              ? null
              : seasonOptionsOf(
                  filterCatalog(pendingAll, withoutSeasonFilter(filters), city),
                ),
            selected: filters.seasons ?? [],
            current: seasonOf(new Date()),
            onToggle: toggleSeason,
          }}
          onResetAll={resetAll}
          applied={{ chips, onRemove: removeChip }}
          resultCount={resultCount}
          resultsPending={feed.isPending}
          announcement={announcement}
        />
      )}

      {collectionOpen && collection !== null && (
        <CollectionDialog
          theme={collection.theme}
          items={collection.items}
          favoritesLimit={favoritesLimit}
          onClose={() => setCollectionOpen(false)}
        />
      )}

      <UndoNotice count={undoCount} />

      <HintDialog open={hintOpen} onClose={() => setHintOpen(false)} />
      <SwipeGuideDialog
        open={guideOpen}
        onClose={() => setGuideOpen(false)}
        opener={guideOpener}
      />
      {quickCart.view}
    </section>
  );
}

/** The one brand of /feed?brand=<key>; null without it or with several brands. */
export function brandFeedOf(brands: readonly string[]): string | null {
  return brands.length === 1 ? brands[0]! : null;
}

/** «Бренд: ANDRE TAN ×» over the card: × takes the brand away and the whole feed comes back. */
export function BrandOnlyPlaque({
  name,
  onRemove,
}: {
  name: string;
  onRemove: () => void;
}) {
  return (
    <p className={styles.brandOnly}>
      <span>{t.brandOnly(name)}</span>
      <button
        type="button"
        className={styles.brandOnlyRemove}
        aria-label={t.brandOnlyRemove(name)}
        onClick={onRemove}
      >
        <CloseIcon className={styles.brandOnlyIcon} />
      </button>
    </p>
  );
}

interface UndoButtonProps {
  buttonRef?: Ref<HTMLButtonElement>;
  /** Nothing to undo, a card in flight, or a panel / dialog open. */
  disabled: boolean;
  /** No decision to take back yet (the first card, or all of them returned). */
  nothingToUndo: boolean;
  onUndo: () => void;
}

/**
 * «Повернути попередню» (ADR-0021): in the family of «Не сьогодні» / «Сподобалось» — a round
 * button with a thin frame and its caption «Повернути» under it, a little smaller. Centred
 * under the card on a laptop, between ✕ and ♡ on a phone. Always there: unavailable it is grey
 * (aria-disabled rather than `disabled`, so the focus stays on it after the last undo).
 */
export function UndoButton({
  buttonRef,
  disabled,
  nothingToUndo,
  onUndo,
}: UndoButtonProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={styles.undoButton}
      aria-label={t.undo}
      aria-disabled={disabled}
      title={nothingToUndo ? t.undoNothing : t.undoTitle}
      onClick={() => {
        if (!disabled) onUndo();
      }}
    >
      <span className={styles.undoCircle}>
        <UndoIcon className={styles.undoIcon} />
      </span>
      <span className={styles.undoText} aria-hidden="true">
        {t.undoShort}
      </span>
    </button>
  );
}

/** «Картку повернуто» (aria-live) after every undo: a new <p> each time, so it is read again. */
export function UndoNotice({ count }: { count: number }) {
  return (
    <div className={catalogStyles.visuallyHidden} aria-live="polite">
      {count > 0 && <p key={count}>{t.undone}</p>}
    </div>
  );
}

/**
 * Above the card, in the page's wrapper (never inside the shared card, CLAUDE.md §5.5): «Під
 * тебе» when the card on top matches the buyer's style, and the «Персональна стрічка» switch —
 * or «Налаштувати» (/account/style) while nothing is chosen.
 */
function PersonalRow({
  matched,
  reasons,
  empty,
  on,
  onToggle,
  onGuide,
  onHint,
}: {
  matched: boolean;
  /** Why the card is there (ADR-0031 п. 9), from the deck. */
  reasons: readonly CardReason[];
  empty: boolean;
  on: boolean;
  onToggle: () => void;
  onGuide: (button: HTMLButtonElement) => void;
  /** «?» (the instruction): on a phone and tablet it stands here, between ✦ and 👆. */
  onHint: () => void;
}) {
  const hints = reasonHints(reasons, matched);
  return (
    <div className={styles.personalRow}>
      <span className={styles.reasons}>
        {matched && <span className={styles.forYou}>{styleTexts.forYou}</span>}
        {hints.map((reason) => (
          <span
            key={reason}
            className={styles.reason}
            aria-label={feedRankingTexts.reasonLabel(
              feedRankingTexts.reasons[reason],
            )}
          >
            {feedRankingTexts.reasons[reason]}
          </span>
        ))}
      </span>
      <span className={styles.personalInRow}>
        <PersonalButton empty={empty} on={on} onToggle={onToggle} />
        <span className={styles.hintItem}>
          <button
            type="button"
            className={styles.hintButton}
            aria-label={t.hintOpen}
            aria-haspopup="dialog"
            onClick={onHint}
          >
            <QuestionIcon />
          </button>
          <span className={styles.hintTooltip} aria-hidden="true">
            {t.hintOpen}
          </span>
        </span>
        <SwipeGuideButton onOpen={onGuide} />
      </span>
    </div>
  );
}

/**
 * «Персональна стрічка» as a round button beside the card (like «?»): olive when it is on. A
 * press opens a small panel: the on/off switch (once the style is filled in) and
 * «Налаштувати стрічку →» (/account/style). Esc or a click outside closes it.
 */
function PersonalButton({
  empty,
  on,
  onToggle,
}: {
  empty: boolean;
  on: boolean;
  onToggle: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const active = on && !empty;
  return (
    <div ref={wrapRef} className={styles.personalWrap}>
      <button
        type="button"
        className={styles.personalButton}
        data-on={active}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={styleTexts.personalButtonLabel(active)}
        title={styleTexts.personalFeed}
        onClick={() => setOpen((value) => !value)}
      >
        <SparkleIcon />
      </button>
      {/* Like «?»: on hover and keyboard focus, not while the panel is open. */}
      {!open && (
        <span className={styles.hintTooltip} aria-hidden="true">
          {styleTexts.personalTooltip}
        </span>
      )}
      {open && (
        <div id={panelId} className={styles.personalPanel} role="group">
          <p className={styles.personalPanelTitle}>{styleTexts.personalFeed}</p>
          {empty ? (
            <p className={styles.personalPanelText}>
              {styleTexts.personalPanelEmpty}
            </p>
          ) : (
            <button
              type="button"
              role="switch"
              aria-checked={on}
              className={styles.personalSwitch}
              onClick={onToggle}
            >
              <span className={styles.switchTrack} aria-hidden="true">
                <span className={styles.switchThumb} />
              </span>
              {on ? styleTexts.personalOn : styleTexts.personalOff}
            </button>
          )}
          <Link
            to="/account/style"
            className={styles.personalSetup}
            onClick={() => setOpen(false)}
          >
            {styleTexts.personalPanelSetup}
          </Link>
        </div>
      )}
    </div>
  );
}

/** The deck's IDs and reasons from the drawn entries. */
/**
 * «Свайпати новинки» (?new=true, ADR-0036): only the unviewed cards that are new (the server's
 * isNew), the newest FIRST publication first — a republished card is not new. An old link with
 * ?sort=newest (`newOnly` false): every card by publishedAt, the newest first. Either in place of
 * the personal mix; the cards already on screen keep their places at the top.
 */
export function newestDeck<T extends FeedCard>(
  cards: readonly T[],
  onScreen: readonly string[] = [],
  newOnly = false,
): DeckEntry<T>[] {
  const head = onScreen
    .map((id) => cards.find((card) => card.id === id))
    .filter((card) => card !== undefined);
  const others = cards.filter((card) => !onScreen.includes(card.id));
  const rest = newOnly
    ? others
        .filter((card) => isNew(card, Date.now()))
        .sort(
          (a, b) =>
            Date.parse(b.firstPublishedAt ?? "") -
              Date.parse(a.firstPublishedAt ?? "") || a.id.localeCompare(b.id),
        )
    : sortProducts(others, "newest");
  return [...head, ...rest].map((card) => ({
    card,
    kind: "use",
    // No «Новинка» hint on every card: only freshness.ts decides which cards are new.
    reasons: [],
  }));
}

function deckOf(entries: readonly DeckEntry<FeedCard>[]): {
  ids: string[];
  reasons: Record<string, readonly CardReason[]>;
} {
  const reasons: Record<string, readonly CardReason[]> = {};
  for (const entry of entries) reasons[entry.card.id] = entry.reasons;
  return { ids: entries.map((entry) => entry.card.id), reasons };
}

/**
 * The small hints over the card (ADR-0031 п. 9), besides «Під тебе»: at most two (one next to
 * «Під тебе»), in REASON_ORDER.
 */
export function reasonHints(
  reasons: readonly CardReason[],
  matched: boolean,
): CardReason[] {
  return REASON_ORDER.filter(
    (reason) => reason !== "forYou" && reasons.includes(reason),
  ).slice(0, matched ? 1 : 2);
}

/** «Сезон» of the filter panel: each season's cards (all-season cards count in every one). */
function seasonOptionsOf(cards: readonly { name: string }[]) {
  const counts = seasonCounts(cards);
  return SEASONS.map((key) => ({ key, count: counts[key] }));
}
