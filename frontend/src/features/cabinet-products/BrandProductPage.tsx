import { useParams } from "react-router";
import { ProductRating } from "../cabinet-reviews/BrandReviewsPage";
import { EditProductForm } from "./EditProductForm";
import { NewProductForm } from "./NewProductForm";
import { StockEditor } from "./StockEditor";
import { TailoringEditor } from "./TailoringEditor";

// `/brand/products/new` creates a card, any other id edits one (overview Q-09).
export function BrandProductPage() {
  const { id } = useParams();
  if (id === undefined || id === "new") return <NewProductForm />;
  return (
    <>
      {/* «★ 4.6 · 12 відгуків» → the product's reviews in /brand/reviews. */}
      <ProductRating productId={id} />
      <EditProductForm id={id} />
      {/* ADR-0029: stock per size, only while checkout is on. */}
      <StockEditor productId={id} />
      {/* «Пошиття під мірки» (api.md §2.8): also only while checkout is on. */}
      <TailoringEditor productId={id} />
    </>
  );
}
