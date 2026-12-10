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
import { buyerProfileTexts } from "../../shared/messages.uk";
import { AccountView } from "./AccountPage";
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
    expect(html).toMatch(/<h2[^>]*>Привіт, Софіє!<\/h2>/);
    // «Особисті дані» still shows the name as entered.
    expect(html).toContain("<dd>Софія</dd>");
  });

  it("greets the buyer under the big hedgehog, with «Вподобане» N з 120 and «Вийти»", () => {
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
    expect(html).toContain('width="140"');
    expect(html).toMatch(/<h2[^>]*>Привіт, Софія!<\/h2>/);
    expect(html).toContain("sofia@mail.com");
    expect(html).toContain("7 з 120");
    expect(html).toMatch(
      /<a[^>]*href="\/favorites"[^>]*>Перейти у вподобане<\/a>/,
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
    expect(html).toContain("150 з 220");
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
    expect(html).toContain("+380671234567");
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

  it("the page's only h1 is «Мій кабінет», above the card, naming the section", () => {
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1 id="account-title"[^>]*>Мій кабінет<\/h1>/);
    expect(html).toContain('aria-labelledby="account-title"');
    // Inside the card (card → hero → h1 first), above the avatar and the greeting.
    expect(html).toMatch(
      /aria-labelledby="account-title"><div[^>]*><div[^>]*><h1 id="account-title"/,
    );
    expect(html.indexOf("<h1")).toBeLessThan(
      html.indexOf('alt="Аватар: їжачок"'),
    );
    // Not over the hanger badge: the badge is in the avatar's own box, after the title.
    expect(html.indexOf("</h1>")).toBeLessThan(
      html.indexOf('href="/account/hedgehog"'),
    );
    expect(html.indexOf("<h1")).toBeLessThan(html.indexOf("Привіт, Софія!"));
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

  it("«Мій кабінет» is centred, deep gold, on one line, and larger from the tablet breakpoint", () => {
    const css = readFileSync(
      decodeURIComponent(
        new URL("./AccountPage.module.css", import.meta.url).pathname,
      ),
      "utf8",
    );
    const heading = /\n\.pageHeading\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(heading).toMatch(/text-align:\s*center;/);
    expect(heading).toMatch(/white-space:\s*nowrap;/);
    expect(heading).toMatch(/color:\s*var\(--color-gold-text\);/);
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
