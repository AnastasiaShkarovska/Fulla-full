import { favoritesTexts as t } from "../../shared/messages.uk";
import { useFavoritesLimit } from "../../shared/favoritesLimit";
import { useMemo } from "react";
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

/**
 * «Очистити все»: every saved product leaves the list the same way as with its own «✕»
 * (`remove`): a guest's list changes in this browser, a buyer's removals go to the server too
 * (shared/favoritesSync.ts).
 */
export function clearFavorites(list: Pick<ProductList, "read" | "remove">) {
  for (const item of list.read()) list.remove(item.id);
}

/**
 * «Вподобане» (/favorites): the one list of liked products — likes from the swipe feed and
 * hearts from the catalogue, each product once. Stored in this browser only; sizes and the
 * other details come from the feed, so the stock badge is current.
 */
export function FavoritesPage() {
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
    />
  );
}
