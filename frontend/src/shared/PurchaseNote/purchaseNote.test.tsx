import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { AccountView } from "../../features/account/AccountPage";
import { FavoritesPage } from "../../features/favorites/FavoritesPage";
import { purchaseNoteTexts as t } from "../messages.uk";
import { ProductModalView } from "../SavedProducts/ProductModal";
import { PurchaseNote } from "./PurchaseNote";

// «FULLA не продає товари»: the hint is on /account, on /favorites and, short, by the brand-site
// button of the full product card.

describe("PurchaseNote", () => {
  it("the texts", () => {
    expect(t.full).toBe(
      "FULLA не продає товари. Щоб купити річ, перейдіть на сайт бренду — кнопка «На сайт бренду» в картці товару.",
    );
    expect(t.short).toBe("Покупка — на сайті бренду");
  });

  it("small text with an aria-hidden «i»: the icon is not read, the text is", () => {
    const html = renderToString(<PurchaseNote />);
    expect(html).toMatch(/^<p[^>]*>/);
    expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(html).toContain(`<span>${t.full}</span>`);
    expect(renderToString(<PurchaseNote variant="short" />)).toContain(
      `<span>${t.short}</span>`,
    );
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
    expect(html).toMatch(new RegExp(`</h1><p[^>]*>[\\s\\S]*?${t.full}`));
  });

  it("the full product card: the short hint under the card (its «Перейти на сайт бренду»)", () => {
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
    // «Перейти на сайт бренду» is on the card; the hint right under the card.
    expect(html).toContain("Перейти на сайт бренду");
    expect(html).toMatch(
      new RegExp(
        `</article></div><p[^>]*data-tone="onDark"[^>]*>[\\s\\S]*?${t.short}`,
      ),
    );
  });

  it("no hint in the card without a link to the brand's site", () => {
    const html = renderToString(
      <ProductModalView
        product={{
          id: "a",
          name: "Сукня льняна",
          brandName: "Бренд А",
          priceUah: 2400,
          photoUrl: "https://example.com/a.jpg",
          productUrl: "javascript:alert(1)",
        }}
        onClose={() => undefined}
        titleId="t"
        reduceMotion
      />,
    );
    expect(html).not.toContain(t.short);
  });
});
