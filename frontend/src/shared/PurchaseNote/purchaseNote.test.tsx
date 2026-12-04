import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AccountView } from "../../features/account/AccountPage";
import { FavoritesPage } from "../../features/favorites/FavoritesPage";
import { purchaseNoteTexts as t } from "../messages.uk";
import { ProductModalView } from "../SavedProducts/ProductModal";
import { PurchaseNote } from "./PurchaseNote";

// «FULLA не продає товари»: the hint is on /account and on /favorites; never under the product
// modal (the card's back has «Перейти на сайт бренду»).

describe("PurchaseNote", () => {
  it("the texts", () => {
    expect(t.full).toBe(
      "FULLA не продає товари. Щоб купити річ, перейдіть на сайт бренду — кнопка «На сайт бренду» в картці товару.",
    );
  });

  it("small text with an aria-hidden «i»: the icon is not read, the text is", () => {
    const html = renderToString(<PurchaseNote />);
    expect(html).toMatch(/^<p[^>]*>/);
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain(`<span>${t.full}</span>`);
  });
});

describe("where the hint is", () => {
  it("/account: in «Вподобане», right under «Перейти у вподобане»", () => {
    const html = renderToString(
      <MemoryRouter>
        <AccountView
          buyer={{
            id: "b-1",
            name: "Софія",
            email: "sofia@mail.com",
            phone: null,
            birthDate: null,
            createdAt: "2026-11-30T10:00:00Z",
          }}
          favoritesCount={3}
          skipped={0}
          busy={false}
          error={null}
          onLogout={() => undefined}
        />
      </MemoryRouter>,
    );
    const block =
      /<section[^>]*aria-labelledby="account-favorites"[^>]*>[\s\S]*?<\/section>/.exec(
        html,
      )?.[0] ?? "";
    expect(block).toMatch(
      new RegExp(`href="/favorites"[^>]*>[^<]*</a><p[^>]*>[\\s\\S]*?${t.full}`),
    );
  });

  it("/favorites: right under the page title", () => {
    const html = renderToString(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <FavoritesPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    // The title's row (title and «Очистити все») ends, then the hint.
    expect(html).toMatch(new RegExp(`</h1></div><p[^>]*>[\\s\\S]*?${t.full}`));
  });

  it("the product modal: no hint under the card (the back has «Перейти на сайт бренду»)", () => {
    const html = renderToString(
      <ProductModalView
        product={{
          id: "a",
          name: "Сукня льняна",
          brandName: "Бренд А",
          priceUah: 2400,
          photoUrl: "https://example.com/a.jpg",
          productUrl: "https://brand-a.example/dress",
        }}
        onClose={() => undefined}
        titleId="t"
        reduceMotion
      />,
    );
    expect(html).toContain("Перейти на сайт бренду");
    expect(html).not.toContain("Покупка — на сайті бренду");
    expect(html).not.toContain(t.full);
  });
});
