import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { BrandCard } from "../../api/types";
import { cardFormSchema } from "../../shared/validation";
import { toCardFormErrors, toCreateProductRequest } from "./cardForm";
import { EditProductView } from "./EditProductForm";
import { NewProductForm } from "./NewProductForm";
import { toCardFormValues } from "./productList";
import { ApiError } from "../../api/client";

const draft: BrandCard = {
  id: "a",
  name: "Сукня міді",
  brandName: "Goldi",
  priceUah: 2400,
  photoUrl: "https://cdn.goldi.ua/a.jpg",
  productUrl: "https://goldi.ua/products/a",
  photoImageId: null,
  status: "DRAFT",
  publishedAt: null,
  createdAt: "2026-11-25T10:00:00Z",
  category: "dresses",
  gender: "UNISEX",
};

function render(node: ReactNode): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("«Для кого» in the card form", () => {
  it("is a required list of Жіноче / Чоловіче / Унісекс after the category", () => {
    for (const html of [
      render(<NewProductForm />),
      render(<EditProductView card={draft} />),
    ]) {
      const select =
        /<select id="card-gender"[^]*?<\/select>/.exec(html)?.[0] ?? "";
      expect(html).toContain('<label for="card-gender">Для кого</label>');
      expect(select).toContain('required=""');
      expect(select.match(/<option /g)).toHaveLength(3);
      expect(select).toContain('<option value="WOMEN">Жіноче</option>');
      expect(select).toContain('<option value="MEN">Чоловіче</option>');
      expect(select).toContain('<option value="UNISEX">Унісекс</option>');
      expect(html.indexOf("card-category")).toBeLessThan(
        html.indexOf("card-gender"),
      );
    }
  });

  it("starts an edit on the stored gender, or the one the name gives", () => {
    expect(toCardFormValues(draft).gender).toBe("UNISEX");
    expect(toCardFormValues({ ...draft, gender: undefined }).gender).toBe(
      "WOMEN",
    );
  });

  it("is sent with the card and accepts only the three values", () => {
    const values = { ...toCardFormValues(draft), gender: "MEN" as const };
    expect(toCreateProductRequest(values, null).gender).toBe("MEN");
    expect(cardFormSchema.safeParse(values).success).toBe(true);
    expect(
      cardFormSchema.safeParse({ ...values, gender: "KIDS" }).success,
    ).toBe(false);
  });

  it("shows the server's error under the field", () => {
    const error = new ApiError(400, "VALIDATION_FAILED", {
      gender: "VALIDATION_FAILED",
    });
    expect(toCardFormErrors(error).fields.gender).toBe("VALIDATION_FAILED");
  });
});
