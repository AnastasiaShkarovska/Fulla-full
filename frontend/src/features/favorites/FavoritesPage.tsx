import { favoritesTexts as t, forYouTexts } from "../../shared/messages";
import { useFavoritesLimit } from "../../shared/favoritesLimit";
import { useMemo, useState, type KeyboardEvent } from "react";
import { useSearchParams } from "react-router";
import { useFeed } from "../../shared/feedQuery";
import {
  favoriteList,
  type ProductList,
  useProductList,
  withCurrentDetails,
} from "../../shared/productLists";
import { withDemoFallback } from "../feed/demoFeed";
import { SavedProducts } from "../../shared/SavedProducts/SavedProducts";
import { FavoritesUpsell } from "../../shared/FavoritesUpsell";
import { ForYou } from "./ForYou";
import { usePriceDrops } from "../../shared/priceDrops";
import { PriceDropNote, PriceDropToggle } from "./PriceDrops";
import { tabAfterKey, tabOf, withTab, type FavoritesTab } from "./forYouRules";
import styles from "./FavoritesPage.module.css";

/**
 * «Очистити все»: every saved product leaves the list the same way as with its own «✕»
 * (`remove`): a guest's list changes in this browser, a buyer's removals go to the server too
 * (shared/favoritesSync.ts).
 */
export function clearFavorites(list: Pick<ProductList, "read" | "remove">) {
  for (const item of list.read()) list.remove(item.id);
}

/** The id of a tab and of its panel. */
export const tabId = (tab: FavoritesTab) => `favorites-tab-${tab}`;
export const panelId = (tab: FavoritesTab) => `favorites-panel-${tab}`;

/**
 * /favorites: two tabs, «Обране · N» (the list) and «Для тебе» (the rows of recommendations,
 * ?tab=for-you). The tab is in the URL, so «Назад» and a copied link keep it.
 */
export function FavoritesPage() {
  const [params, setParams] = useSearchParams();
  const tab = tabOf(params);
  const saved = useProductList(favoriteList);
  const select = (next: FavoritesTab, focus: boolean) => {
    if (next !== tab) setParams(withTab(params, next));
    if (focus) document.getElementById(tabId(next))?.focus();
  };
  return (
    <div className={styles.page}>
      <FavoritesTabsView tab={tab} count={saved.length} onSelect={select} />
      <div
        role="tabpanel"
        id={panelId(tab)}
        aria-labelledby={tabId(tab)}
        className={styles.panel}
      >
        {tab === "favorites" ? <FavoritesList /> : <ForYou />}
      </div>
    </div>
  );
}

/**
 * Hook-free markup of the tabs (the tests call it in node): role tablist, the selected tab is
 * the only one in the Tab order; ←/→, Home and End move between them (and select).
 */
export function FavoritesTabsView({
  tab,
  count,
  onSelect,
}: {
  tab: FavoritesTab;
  count: number;
  /** `focus`: moved by a key, the focus follows. */
  onSelect: (tab: FavoritesTab, focus: boolean) => void;
}) {
  const tabs: { key: FavoritesTab; text: string }[] = [
    { key: "favorites", text: forYouTexts.favoritesTab(count) },
    { key: "for-you", text: forYouTexts.forYouTab },
  ];
  const onKeyDown = (event: KeyboardEvent) => {
    const next = tabAfterKey(event.key, tab);
    if (next === null) return;
    event.preventDefault();
    onSelect(next, true);
  };
  return (
    <div
      role="tablist"
      aria-label={forYouTexts.tabsLabel}
      className={styles.tabs}
      onKeyDown={onKeyDown}
    >
      {tabs.map(({ key, text }) => (
        <button
          key={key}
          type="button"
          role="tab"
          id={tabId(key)}
          aria-selected={key === tab}
          aria-controls={key === tab ? panelId(key) : undefined}
          tabIndex={key === tab ? 0 : -1}
          className={styles.tab}
          data-tab={key}
          onClick={() => onSelect(key, false)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/**
 * «Вподобане» (/favorites): the one list of liked products — likes from the swipe feed and
 * hearts from the catalogue, each product once. Stored in this browser only; sizes and the
 * other details come from the feed, so the stock badge is current.
 */
function FavoritesList() {
  const saved = useProductList(favoriteList);
  // The same (cached) feed query as / and /feed: current sizes for the badge and the card.
  const feed = useFeed();
  const items = useMemo(
    () =>
      withCurrentDetails(
        saved,
        withDemoFallback(feed.data?.items, feed.isError, import.meta.env.DEV)
          .items,
      ),
    [saved, feed.data, feed.isError],
  );
  const { limit, tier } = useFavoritesLimit();
  // «Вподобане подешевшало»: «Подешевшало: K речей» filters the grid to them.
  const drops = usePriceDrops();
  const [onlyDropped, setOnlyDropped] = useState(false);
  const dropped = useMemo(() => new Set(drops.keys()), [drops]);
  const filtered = onlyDropped && dropped.size > 0;

  return (
    <SavedProducts
      titleId="favorites-title"
      title={t.title}
      items={items}
      emptyText={t.empty}
      emptyLinks={[
        { to: "/feed", text: t.toFeed },
        { to: "/", text: t.toCatalog },
      ]}
      listLabel={t.listLabel}
      removeLabel={t.removeLabel}
      onRemove={(id) => favoriteList.remove(id)}
      onClearAll={() => clearFavorites(favoriteList)}
      limit={limit}
      limitHint={<FavoritesUpsell tier={tier} />}
      aboveGrid={
        <PriceDropToggle
          count={dropped.size}
          on={filtered}
          onToggle={() => setOnlyDropped(!filtered)}
        />
      }
      only={filtered ? dropped : null}
      itemNote={(item) => <PriceDropNote drop={drops.get(item.id)} />}
    />
  );
}
