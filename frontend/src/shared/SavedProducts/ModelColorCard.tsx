import { useLocation, useSearchParams } from "react-router";
import type { FeedCard } from "../../api/types";
import {
  colorStepState,
  PRODUCT_PARAM,
  withProduct,
} from "../../features/catalog/productParam";
import { modelColorsOf } from "../modelColors";
import { OpenProductCard } from "../ProductCard/ProductCard";
import { useColorChoice } from "../useColorChoice";

/**
 * The open card of the product modal for a colour of a model: the same OpenProductCard, its
 * colour circles show the other colours. Opened by ?product=<id> (the catalogue, search, the
 * cart), the colour is the address's: a click puts the colour's card there — a history entry
 * of its own when the card was opened from the page, so «Назад» shows the colour before and
 * «×» closes the card (productParam.ts colorStepState / closeAction). Otherwise («Вподобане»)
 * the colour is kept here.
 */
export function ModelColorCard({
  base,
  titleId,
}: {
  base: FeedCard;
  titleId: string;
}) {
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const urlId = params.get(PRODUCT_PARAM);
  const urlDriven =
    urlId !== null &&
    (urlId === base.id ||
      modelColorsOf(base).some((color) => color.productId === urlId));
  const { shown, choose, canShow } = useColorChoice(
    base,
    urlDriven ? urlId : null,
  );
  const select = (productId: string) => {
    if (!urlDriven) {
      choose(productId);
      return;
    }
    if (!canShow(productId)) return;
    const state = colorStepState(location.state);
    setParams(
      withProduct(params, productId),
      state === null ? { replace: true, state: location.state } : { state },
    );
  };
  return (
    <OpenProductCard
      card={shown ?? base}
      titleId={titleId}
      onSelectColor={select}
    />
  );
}
