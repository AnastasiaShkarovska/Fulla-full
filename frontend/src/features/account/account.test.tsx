import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyDocumentTitle } from "../../shared/documentTitle";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import type { BuyerMe } from "../../api/types";
import { BuyerHeaderView } from "../../shared/BuyerHeader";
import { createProductList } from "../../shared/productLists";
import { buyerRouteDecision } from "../../shared/RequireBuyer";
import { memoryStorage } from "../../shared/testStorage";
import {
  createPendingStore,
  forgetLocalFavorites,
} from "../../shared/favoritesSync";
import { buyerProfileTexts } from "../../shared/messages";
import { AccountView, orderStatus } from "./AccountPage";
import type { OrderSummary } from "../../api/types";
import { isValidElement, type ReactElement, type ReactNode } from "react";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function findButton(
  node: ReactNode,
  text: string,
): ReactElement<AnyProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButton(child, text);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement<AnyProps>(node)) return undefined;
  if (node.type === "button" && node.props.children === text) return node;
  return findButton(node.props.children, text);
}

afterEach(() => vi.unstubAllGlobals());

const buyer: BuyerMe = {
  id: "b1",
  name: "Софія",
  email: "sofia@mail.com",
  phone: null,
  birthDate: null,
  createdAt: "2026-11-30T10:00:00Z",
};

const product = (id: string) => ({
  id,
  name: `Товар ${id}`,
  brandName: "Mint",
  priceUah: 1000,
  photoUrl: `https://cdn.example.com/${id}.jpg`,
  productUrl: `https://mint.ua/${id}`,
});

function listWith(...ids: string[]) {
  const storage = memoryStorage();
  const list = createProductList("test.favorites", () => storage);
  for (const id of ids) list.add(product(id));
  return list;
}

const noop = () => {};

function header(buyerName: string | null, pathname = "/") {
  return renderToString(
    <MemoryRouter>
      <BuyerHeaderView
        mode="full"
        enter={null}
        content={{
          pathname,
          city: { kind: "all" },
          onCity: noop,
          language: "UA",
          onLanguage: noop,
          newFavorites: 0,
          buyerName,
        }}
        reveal={false}
        panelId="p"
        fullHeight={128}
        barHeight={48}
        animating={false}
        reduceMotion
        onToggle={noop}
        onLogo={noop}
      />
    </MemoryRouter>,
  );
}

describe("header: the hedgehog for a logged-in buyer", () => {
  it("shows the avatar linking to /account, «Мій кабінет»", () => {
    const html = header("Софія");
    const link =
      html.match(/<a[^>]*href="\/account"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
    expect(link).toContain('aria-label="Мій кабінет"');
    expect(link).toContain('title="Мій кабінет"');
    expect(link).not.toContain("aria-current");
    expect(link).toMatch(/<img[^>]*src="[^"]*hedgehog-avatar\.png"/);
    expect(link).not.toContain(".webp");
    expect(html).not.toContain('href="/login"');
  });

  it("marks the avatar as the current page on /account, and as active inside the cabinet", () => {
    const avatarLink = (pathname: string) =>
      header("Софія", pathname).match(/<a[^>]*href="\/account"[^>]*>/)?.[0] ??
      "";
    expect(avatarLink("/account")).toContain('aria-current="page"');
    expect(avatarLink("/account/hedgehog")).toContain('aria-current="true"');
    expect(avatarLink("/account/profile")).toContain('aria-current="true"');
    expect(avatarLink("/feed")).not.toContain("aria-current");
  });

  it("shows the person icon linking to /login, «Увійти», for a guest", () => {
    const html = header(null);
    const link = html.match(/<a[^>]*href="\/login"[^>]*>/)?.[0] ?? "";
    expect(link).toContain('aria-label="Увійти"');
    expect(html).not.toContain("hedgehog-avatar");
  });
});

describe("/account", () => {
  it("only for a logged-in buyer; otherwise to /login", () => {
    expect(buyerRouteDecision({ isPending: true, isLoggedIn: false })).toBe(
      "loading",
    );
    expect(buyerRouteDecision({ isPending: false, isLoggedIn: false })).toBe(
      "login",
    );
    expect(buyerRouteDecision({ isPending: false, isLoggedIn: true })).toBe(
      "show",
    );
  });

  it("the greeting uses the name in the vocative when the page has it", () => {
    const html = renderToString(
      <MemoryRouter>
        <AccountView
          buyer={buyer}
          greetingName="Софіє"
          favoritesCount={0}
          skipped={0}
          busy={false}
          error={null}
          onLogout={noop}
        />
      </MemoryRouter>,
    );
    // A paragraph in the profile card, not a heading: the page's h1 comes after the card.
    expect(html).toMatch(/<p class="[^"]*_hello_[^"]*">Привіт, Софіє!<\/p>/);
    // «Особисті дані» still shows the name as entered.
    expect(html).toContain("<dd>Софія</dd>");
  });

  it("greets the buyer under the hedgehog (120px), with «Вподобане» N з 120 and «Вийти»", () => {
    const html = renderToString(
      <MemoryRouter>
        <AccountView
          buyer={buyer}
          favoritesCount={7}
          skipped={0}
          busy={false}
          error={null}
          onLogout={noop}
        />
      </MemoryRouter>,
    );
    expect(html).toContain('alt="Аватар: їжачок"');
    expect(html).toContain('width="120"');
    expect(html).toMatch(/_hello_[^"]*">Привіт, Софія!<\/p>/);
    // The email in grey right under the greeting.
    expect(html).toMatch(/_contact_[^"]*">sofia@mail\.com<\/p>/);
    // The big number, then «з 120» in grey.
    expect(html).toMatch(
      /_bigNumber_[^"]*">7<\/span> <span[^>]*>з 120<\/span>/,
    );
    expect(html).toMatch(
      /<a[^>]*href="\/favorites"[^>]*>Перейти у вподобане<span aria-hidden="true"> →<\/span><\/a>/,
    );
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Вийти<\/button>/);
    expect(html).not.toContain('role="status"');
  });

  it("with FULLA+ the server's limit: «Вподобане» N з 220", () => {
    const html = renderToString(
      <MemoryRouter>
        <AccountView
          buyer={{ ...buyer, favoritesLimit: 220 }}
          favoritesCount={150}
          skipped={2}
          busy={false}
          error={null}
          onLogout={noop}
        />
      </MemoryRouter>,
    );
    expect(html).toMatch(/>150<\/span> <span[^>]*>з 220</);
    expect(html).toContain("можна зберегти до 220");
  });

  it("shows the phone of a phone account and how many products did not fit", () => {
    const html = renderToString(
      <MemoryRouter>
        <AccountView
          buyer={{ ...buyer, email: null, phone: "+380671234567" }}
          favoritesCount={120}
          skipped={3}
          busy={false}
          error={null}
          onLogout={noop}
        />
      </MemoryRouter>,
    );
    // In the profile card instead of the email, and in «Особисті дані».
    expect(html).toMatch(/_contact_[^"]*">\+380671234567<\/p>/);
    expect(html).toContain("<dd>+380671234567</dd>");
    expect(html).toMatch(
      /role="status"[^>]*>3 товари не вмістилися у Вподобане: можна зберегти до 120/,
    );
  });
});

describe("logout", () => {
  it("asks first: «Ви точно хочете вийти з профілю?»", () => {
    expect(buyerProfileTexts.logoutConfirmTitle).toBe(
      "Ви точно хочете вийти з профілю?",
    );
    const onLogout = vi.fn();
    const tree = AccountView({
      buyer,
      favoritesCount: 0,
      skipped: 0,
      busy: false,
      error: null,
      onLogout,
    });
    const button = findButton(tree, "Вийти");
    (button?.props.onClick as () => void)();
    expect(onLogout).toHaveBeenCalledTimes(1);
  });

  it("empties the local «Вподобане» and its queue (it stays on the server)", () => {
    const list = listWith("a", "b");
    const storage = memoryStorage();
    const pending = createPendingStore(() => storage);
    pending.add("b");
    forgetLocalFavorites(list, pending);
    expect(list.read()).toEqual([]);
    expect(pending.read()).toEqual({ adds: [], removes: [] });
  });
});

describe("/account: clearly the buyer's cabinet", () => {
  const html = renderToString(
    <MemoryRouter>
      <AccountView
        buyer={buyer}
        favoritesCount={0}
        skipped={0}
        busy={false}
        error={null}
        onLogout={noop}
      />
    </MemoryRouter>,
  );

  it("the page's only h1 is «Мій кабінет», over the cards; no heading before it", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1 id="account-title"[^>]*>Мій кабінет<\/h1>/);
    expect(html).toContain('aria-labelledby="account-title"');
    // The profile card (avatar, greeting) comes first, without headings of its own: the
    // headings go h1 → h2 (the cards).
    expect(html).toMatch(/aria-labelledby="account-title"><aside/);
    expect(html.indexOf('alt="Аватар: їжачок"')).toBeLessThan(
      html.indexOf("<h1"),
    );
    expect(html.indexOf("<h2")).toBeGreaterThan(html.indexOf("</h1>"));
    expect(html.slice(0, html.indexOf("<h1"))).not.toMatch(/<h[2-6][\s>]/);
  });

  it("the profile card's menu: a nav to the cards and pages, «Профіль» active by default", () => {
    expect(html).toMatch(/<nav class="[^"]*" aria-label="Розділи кабінету">/);
    const nav = /<nav[\s\S]*?<\/nav>/.exec(html)?.[0] ?? "";
    expect(nav).toMatch(
      /<a href="#account-personal-card"[^>]*aria-current="location"[^>]*>[\s\S]*?Профіль<\/a>/,
    );
    expect(nav).toMatch(/href="\/favorites"[^>]*>[\s\S]*?Вподобане<\/a>/);
    // No orders card (null) and no delivery block: no items for them.
    expect(nav).not.toContain("Мої замовлення");
    expect(nav).not.toContain("Доставка");
    expect(html).toContain('id="account-personal-card"');
  });

  it("the menu marks «Доставка» when the page was opened at its card", () => {
    const at = renderToString(
      <MemoryRouter>
        <AccountView
          buyer={buyer}
          favoritesCount={0}
          skipped={0}
          busy={false}
          error={null}
          onLogout={noop}
          orders={[]}
          activeSection="#account-delivery-card"
          delivery={<section>доставка</section>}
        />
      </MemoryRouter>,
    );
    const nav = /<nav[\s\S]*?<\/nav>/.exec(at)?.[0] ?? "";
    expect(nav).toMatch(
      /href="#account-delivery-card"[^>]*aria-current="location"[^>]*>[\s\S]*?Доставка/,
    );
    expect(nav).not.toMatch(/href="#account-personal-card"[^>]*aria-current/);
    expect(nav).toMatch(/href="\/account\/orders"[^>]*>[\s\S]*?Мої замовлення/);
    expect(at).toMatch(
      /<div id="account-delivery-card"[^>]*><section>доставка/,
    );
  });

  it("a click anywhere on the avatar opens the wardrobe, like the hanger (no nested links)", () => {
    const worn = renderToString(
      <MemoryRouter>
        <AccountView
          buyer={buyer}
          favoritesCount={0}
          skipped={0}
          busy={false}
          error={null}
          onLogout={noop}
          avatarItems={["crown", "sunglasses"]}
        />
      </MemoryRouter>,
    );
    for (const page of [html, worn]) {
      // The whole avatar (circle, hedgehog, every layer) sits inside one link to the wardrobe.
      const avatarLink =
        /<a(?=[^>]*href="\/account\/hedgehog")[^>]*aria-label="Відкрити гардероб їжачка"[^>]*>(.*?)<\/a>/.exec(
          page,
        );
      expect(avatarLink).not.toBeNull();
      const inner = avatarLink?.[1] ?? "";
      expect(inner).toMatch(/<img[^>]*hedgehog/);
      expect(inner).not.toContain("<a");
      // The hanger stays a separate link to the same page: two links, none inside the other.
      expect(page.match(/href="\/account\/hedgehog"/g)).toHaveLength(2);
      expect(page).toContain('aria-label="Гардероб їжачка"');
    }
    expect(buyerProfileTexts.openWardrobe).toBe("Відкрити гардероб їжачка");
  });

  it("no «Профіль покупця» caption above the avatar", () => {
    expect(html).not.toContain("Профіль покупця");
    expect(buyerProfileTexts).not.toHaveProperty("buyerProfileCaption");
  });

  it("«Мій кабінет» is on the left, deep gold, on one line, and larger from the tablet breakpoint", () => {
    const css = readFileSync(
      decodeURIComponent(
        new URL("./AccountPage.module.css", import.meta.url).pathname,
      ),
      "utf8",
    );
    const heading = /\n\.pageHeading\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(heading).toMatch(/text-align:\s*left;/);
    expect(heading).toMatch(/white-space:\s*nowrap;/);
    expect(heading).toMatch(/color:\s*var\(--account-heading-color\);/);
    expect(heading).toMatch(/font-size:\s*var\(--font-size-lg\);/);
    expect(css).toMatch(
      /@media \(min-width: 768px\) \{\s*\.pageHeading \{\s*font-size: var\(--font-size-xl\);/,
    );
  });

  it("the tab title is «Мій кабінет — FULLA» (wardrobe: «Гардероб їжачка — FULLA»)", () => {
    expect(buyerProfileTexts.pageTitle).toBe("Мій кабінет — FULLA");
    expect(buyerProfileTexts.wardrobePageTitle).toBe("Гардероб їжачка — FULLA");
    const doc = { title: "FULLA" };
    const restore = applyDocumentTitle(buyerProfileTexts.pageTitle, doc);
    expect(doc.title).toBe("Мій кабінет — FULLA");
    restore();
    expect(doc.title).toBe("FULLA");
  });

  it("AccountPage and the wardrobe page set their titles through useDocumentTitle", () => {
    const read = (path: string) =>
      readFileSync(
        decodeURIComponent(new URL(path, import.meta.url).pathname),
        "utf8",
      );
    expect(read("./AccountPage.tsx")).toContain(
      "useDocumentTitle(t.pageTitle)",
    );
    expect(read("./HedgehogWardrobePage.tsx")).toContain(
      "useDocumentTitle(t.wardrobePageTitle)",
    );
  });
});

describe("/account: the cards", () => {
  const view = (props: Partial<Parameters<typeof AccountView>[0]> = {}) =>
    renderToString(
      <MemoryRouter>
        <AccountView
          buyer={buyer}
          favoritesCount={2}
          skipped={0}
          busy={false}
          error={null}
          onLogout={noop}
          {...props}
        />
      </MemoryRouter>,
    );
  const card = (html: string, id: string) =>
    new RegExp(
      `<section[^>]*aria-labelledby="${id}"[^>]*>[\\s\\S]*?</section>`,
    ).exec(html)?.[0] ?? "";
  const order = (brands: OrderSummary["brands"]): OrderSummary =>
    ({
      number: "F-1",
      createdAt: "2026-12-01T10:00:00Z",
      paymentMethod: "CARD",
      paymentStatus: "PAID",
      totalUah: 2400,
      itemCount: 2,
      brands,
    }) as OrderSummary;

  it("ThemeAccountBlock (unused on /account) is the shared three-choice switcher, no own hint", () => {
    const source = readFileSync(
      "src/features/account/ThemeAccountBlock.tsx",
      "utf8",
    );
    expect(source).toContain("<ThemeSwitcher />");
    expect(source).not.toContain("hint");
    expect(source).not.toContain("light");
  });

  it("no «Налаштування» card: the site theme is chosen in the side menu (☰) only", () => {
    const source = readFileSync("src/features/account/AccountPage.tsx", "utf8");
    expect(source).not.toContain("ThemeAccountBlock");
    expect(source).not.toContain("ThemeSwitcher");
    const html = view({ style: <section aria-labelledby="account-style" /> });
    expect(html).not.toContain("account-settings");
    expect(html).not.toContain("Тема сайту");
    expect(html).not.toContain(">Налаштування<");
    const css = readFileSync(
      "src/features/account/AccountPage.module.css",
      "utf8",
    );
    // The last row: one card under the other, each as tall as its content.
    expect(css).toMatch(
      /\.rowStack \{[^}]*grid-template-columns: minmax\(0, 1fr\);[^}]*align-items: start;/,
    );
  });

  it("«Вподобане»: the photos of the last liked products, newest first as given", () => {
    const html = view({
      latestFavorites: [
        { id: "b", name: "Сукня", photoUrl: "https://cdn.example.com/b.jpg" },
        { id: "a", name: "Светр", photoUrl: "https://cdn.example.com/a.jpg" },
      ],
    });
    const favorites = card(html, "account-favorites");
    expect(favorites.match(/<img /g)).toHaveLength(2);
    expect(favorites.indexOf('alt="Сукня"')).toBeLessThan(
      favorites.indexOf('alt="Светр"'),
    );
    // No photos: no empty list.
    expect(card(view(), "account-favorites")).not.toContain("<ul");
  });

  it("«Мої замовлення»: not shown without the orders API (null)", () => {
    expect(view()).not.toContain("account-orders");
  });

  it("«Мої замовлення»: none yet → «Ще немає замовлень» and the way to the catalogue", () => {
    const orders = card(view({ orders: [] }), "account-orders");
    expect(orders).toContain("Ще немає замовлень");
    expect(orders).toMatch(/<a[^>]*href="\/"[^>]*>До каталогу/);
  });

  it("«Мої замовлення»: the count, the latest one's status, «Усі замовлення →»", () => {
    const orders = card(
      view({
        orders: [
          order([{ brandName: "Mint", status: "SHIPPED" }]),
          order([{ brandName: "Gunia", status: "DELIVERED" }]),
        ],
      }),
      "account-orders",
    );
    expect(orders).toMatch(/>2<\/span> <span[^>]*>замовлення<\/span>/);
    expect(orders).toContain("Останнє: Відправлено");
    expect(orders).toMatch(/href="\/account\/orders"[^>]*>Усі замовлення/);
    expect(card(view({ orders: "loading" }), "account-orders")).toContain(
      'role="status"',
    );
  });

  it("the status of an order: one when its brands agree, each brand's otherwise", () => {
    expect(
      orderStatus(
        order([
          { brandName: "A", status: "CONFIRMED" },
          { brandName: "B", status: "CONFIRMED" },
        ]),
      ),
    ).toBe("Підтверджено");
    expect(
      orderStatus(
        order([
          { brandName: "A", status: "SHIPPED" },
          { brandName: "B", status: "NEW" },
        ]),
      ),
    ).toBe("Відправлено · Очікує підтвердження бренду");
  });

  it("FULLA+ on: the gold label in the profile card and the card with «Керувати →»", () => {
    const html = view({ plusActive: true });
    expect(html).toMatch(
      /<span class="[^"]*_plusBadge_[^"]*">FULLA\+ · активна<\/span>/,
    );
    const plus = card(html, "account-plus");
    expect(plus).toMatch(/class="[^"]*_plusCard_/);
    expect(plus).toContain("Підписка FULLA+ активна");
    expect(plus).toContain("Приміряй одяг на себе");
    expect(plus).toMatch(/href="\/plus"[^>]*>Керувати/);
  });

  it("FULLA+ off: «Отримати FULLA+» links to /plus; unknown: no label and no card", () => {
    const off = view({ plusActive: false });
    expect(off).toMatch(/<a[^>]*href="\/plus"[^>]*>Отримати FULLA\+<\/a>/);
    expect(card(off, "account-plus")).toMatch(
      /href="\/plus"[^>]*>Підписатись на FULLA\+/,
    );
    const unknown = view();
    expect(unknown).not.toContain("Отримати FULLA+");
    expect(unknown).not.toContain("account-plus");
  });

  it("«Особисті дані»: the title on the left, a small «✎ Редагувати» link on the right", () => {
    const personal = card(view(), "account-personal");
    expect(personal).toMatch(
      /_cardHead_[^"]*"><h2 id="account-personal"[^>]*>Особисті дані<\/h2><a[^>]*class="[^"]*_editLink_[^"]*"[^>]*href="\/account\/profile"/,
    );
  });
});
