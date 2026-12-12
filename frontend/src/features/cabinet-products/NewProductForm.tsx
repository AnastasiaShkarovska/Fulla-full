import { useNavigate } from "react-router";
import { brandCabinetTexts } from "../../shared/messages";
import { ProductForm } from "./ProductForm";
import { useCreateBrandProduct } from "./queries";

/** /brand/products/new: creates a Draft (US-25.1, US-26). */
export function NewProductForm() {
  const navigate = useNavigate();
  const createProduct = useCreateBrandProduct();
  return (
    <ProductForm
      title={brandCabinetTexts.newProduct}
      submitLabel={brandCabinetTexts.saveDraft}
      // The category and «Для кого» follow the name until the brand picks them (ADR-0019).
      guessCategoryFromName
      defaultValues={{
        name: "",
        category: "other",
        gender: "UNISEX",
        priceUah: "",
        photo: { file: null, url: "" },
        productUrl: "",
      }}
      onSave={async (values) => {
        await createProduct.mutateAsync(values);
        await navigate("/brand/products");
      }}
    />
  );
}
