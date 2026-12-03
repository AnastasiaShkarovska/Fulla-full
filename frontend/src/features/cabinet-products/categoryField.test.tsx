import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import type { ReactNode } from "react";
import type { BrandCard } from "../../api/types";
import { cardFormSchema } from "../../shared/validation";
import { EditProductView } from "./EditProductForm";
import { NewProductForm } from "./NewProductForm";
import { toCardFormValues } from "./productList";

const draft: BrandCard = {
  id: "a",
  name: "Сукня з льону",
  brandName: "Goldi",
  priceUah: 3100,
  photoUrl: "https://cdn.goldi.ua/a.jpg",
  productUrl: "https://goldi.ua/products/a",
  photoImageId: null,
  status: "DRAFT",
  publishedAt: null,
  createdAt: "2026-11-25T10:00:00Z",
  category: "jumpsuits",
};

function render(node: ReactNode): string {
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("«Категорія» in the card form (ADR-0019)", () => {
  it("is a required list of the 13 categories under the name, when creating and editing", () => {
    for (const html of [
      render(<NewProductForm />),
      render(<EditProductView card={draft} />),
    ]) {
      expect(html).toMatch(
        /<label for="card-category">Категорія<\/label><select id="card-category" required=""/,
      );
      // The options of «Категорія» only («Для кого» below has its own three).
      const categorySelect =
        /<select id="card-category"[^]*?<\/select>/.exec(html)?.[0] ?? "";
      expect(categorySelect.match(/<option /g)).toHaveLength(13);
      expect(html).toContain('<option value="dresses">Сукні</option>');
      expect(html).toContain('<option value="other">Інше</option>');
      expect(html.indexOf("card-name")).toBeLessThan(
        html.indexOf("card-category"),
      );
    }
    expect(render(<NewProductForm />)).toContain("Визначається за назвою");
  });

  it("starts an edit on the stored category, or the one the name gives", () => {
    expect(toCardFormValues(draft).category).toBe("jumpsuits");
    expect(toCardFormValues({ ...draft, category: undefined }).category).toBe(
      "dresses",
    );
  });

  it("accepts only keys of the list", () => {
    const values = {
      ...toCardFormValues(draft),
      photo: { file: null, url: draft.photoUrl },
    };
    expect(cardFormSchema.safeParse(values).success).toBe(true);
    const wrong = cardFormSchema.safeParse({ ...values, category: "hats" });
    expect(wrong.success).toBe(false);
    expect(wrong.error?.issues[0]?.message).toBe("VALIDATION_FAILED");
  });
});
