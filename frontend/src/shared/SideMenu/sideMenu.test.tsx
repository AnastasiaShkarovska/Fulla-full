import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { InfoPage, InfoPageView } from "../../features/info/InfoPage";
import { appConfigQueryKey } from "../appConfig";
import {
  commonTexts,
  discountTexts,
  INFO_MENU_SLUGS,
  INFO_SLUGS,
  infoTexts,
  sideMenuTexts as t,
  themeTexts,
} from "../messages";
import { ThemeSwitcherView } from "../theme/ThemeSwitcher";
import { OPEN_CATALOG_EVENT, requestCatalogMenu } from "../catalogMenu";
import {
  FOR_YOU_PATH,
  isLinkClick,
  ORDERS_PATH,
  SideMenuButton,
  SideMenuView,
  type SideMenuViewProps,
  visibleInfoSlugs,
} from "./SideMenu";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

function findAll(
  node: ReactNode,
  match: (element: ReactElement<AnyProps>) => boolean,
): ReactElement<AnyProps>[] {
  if (Array.isArray(node))
    return node.flatMap((child) => findAll(child, match));
  if (!isValidElement<AnyProps>(node)) return [];
  const here = match(node) ? [node] : [];
  return [...here, ...findAll(node.props.children, match)];
}

const base: SideMenuViewProps = {
  id: "m",
  onClose: () => {},
  onCatalog: () => {},
  buyerName: null,
  plusActive: false,
  favoritesCount: 0,
  cartCount: 0,
};

function html(props: Partial<SideMenuViewProps> = {}): string {
  return renderToString(
    <MemoryRouter>
      <SideMenuView {...base} {...props} />
    </MemoryRouter>,
  );
}

/** The menu's own element tree (its function called; Link etc. not entered). */
function tree(props: Partial<SideMenuViewProps> = {}): ReactNode {
  return SideMenuView({ ...base, ...props });
}

const dialogOf = (props: Partial<SideMenuViewProps>) =>
  findAll(tree(props), (el) => el.type === "dialog")[0];

/** A fake click target: inside a link or not. */
const target = (inLink: boolean) => ({
  closest: (selector: string) => (inLink && selector === "a[href]" ? {} : null),
});

describe("☰ «Меню»", () => {
  it("is a button with aria-label, aria-expanded and aria-controls", () => {
    const button = renderToString(
      <SideMenuButton open={false} controls="side-menu" onOpen={() => {}} />,
    );
    expect(button).toContain('aria-label="Меню"');
    expect(button).toContain('aria-expanded="false"');
    expect(button).toContain('aria-controls="side-menu"');
  });

  it("stands left of the FULLA logo in the header, on every screen", () => {
    const header = readFileSync("src/shared/BuyerHeader.tsx", "utf8");
    const menu = header.indexOf("<SideMenu");
    expect(menu).toBeGreaterThan(-1);
    expect(menu).toBeLessThan(header.indexOf("className={styles.logo}"));
  });
});

describe("opening and closing", () => {
  it("✕ closes it", () => {
    const onClose = vi.fn();
    const close = findAll(
      tree({ onClose }),
      (el) => el.props["data-side-menu-close"] === "",
    )[0];
    (close?.props.onClick as () => void)();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Esc closes it through React state (the browser's own close is stopped)", () => {
    const onClose = vi.fn();
    const preventDefault = vi.fn();
    const onCancel = dialogOf({ onClose })?.props.onCancel as (
      e: unknown,
    ) => void;
    onCancel({ preventDefault, stopPropagation: () => {} });
    expect(preventDefault).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a click on the dimmed page closes it, a click inside does not", () => {
    const onClose = vi.fn();
    const onClick = dialogOf({ onClose })?.props.onClick as (
      e: unknown,
    ) => void;
    const self = { closest: () => null };
    onClick({
      target: target(false),
      currentTarget: self,
      stopPropagation: () => {},
    });
    expect(onClose).not.toHaveBeenCalled();
    onClick({ target: self, currentTarget: self, stopPropagation: () => {} });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("following any link closes it", () => {
    const onClose = vi.fn();
    const onClick = dialogOf({ onClose })?.props.onClick as (
      e: unknown,
    ) => void;
    onClick({
      target: target(true),
      currentTarget: {},
      stopPropagation: () => {},
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(isLinkClick(target(true))).toBe(true);
    expect(isLinkClick(target(false))).toBe(false);
    expect(isLinkClick(null)).toBe(false);
  });

  it("is a native modal dialog opened with openModal and lockPageScroll; the focus goes back to ☰", () => {
    const source = readFileSync("src/shared/SideMenu/SideMenu.tsx", "utf8");
    expect(source).toContain(
      "openModal(dialog, opener.current, closeRef.current)",
    );
    expect(source).toContain("lockPageScroll(document.body)");
    const css = readFileSync("src/shared/SideMenu/SideMenu.module.css", "utf8");
    expect(css).toContain("width: min(360px, 90vw)");
    expect(css).toContain("animation: slide-in 0.25s");
    expect(css).toMatch(
      /prefers-reduced-motion: reduce\)[^}]*\{[^}]*animation: none/,
    );
  });

  it("«⊞ Каталог» asks the header's catalogue menu to open", () => {
    const onCatalog = vi.fn();
    const button = findAll(
      tree({ onCatalog }),
      (el) => el.props["data-side-menu-catalog"] === "",
    )[0];
    (button?.props.onClick as () => void)();
    expect(onCatalog).toHaveBeenCalledTimes(1);
    const target = new EventTarget();
    expect(requestCatalogMenu(target)).toBe(false);
    target.addEventListener(OPEN_CATALOG_EVENT, (event) =>
      event.preventDefault(),
    );
    expect(requestCatalogMenu(target)).toBe(true);
  });
});

describe("guest and buyer", () => {
  it("a guest: the text and «Увійти» → /login; orders lead to /login", () => {
    const out = html();
    expect(out).toContain(t.guestText);
    expect(out).toMatch(/href="\/login"[^>]*>Увійти</);
    expect(out).not.toContain("Привіт,");
    expect(out).not.toContain(`href="${ORDERS_PATH}"`);
  });

  it("a buyer: the hedgehog and «Привіт, <ім'я>!» → /account; orders → /account/orders", () => {
    const out = html({ buyerName: "Софія", avatar: <span data-avatar="" /> });
    expect(out).toMatch(/href="\/account"[^>]*><span data-avatar="">/);
    expect(out).toContain("Привіт, Софія!");
    expect(out).not.toContain(">Увійти<");
    expect(out).toContain(`href="${ORDERS_PATH}"`);
  });

  it("FULLA+: the offer to a guest, «Активна» and «Керувати» with a subscription", () => {
    const offer = html();
    expect(offer).toContain(t.plusBadge);
    expect(offer).toContain(t.plusText);
    const active = html({ buyerName: "Софія", plusActive: true });
    expect(active).toContain(t.plusActive);
    expect(active).toContain(t.plusManage);
    expect(active).not.toContain(t.plusText);
  });
});

describe("counters", () => {
  it("«Вподобане» and «Кошик» show their counts; none at 0", () => {
    const out = html({ favoritesCount: 7, cartCount: 2 });
    expect(out).toContain('aria-label="Вподобане: 7"');
    expect(out).toContain('aria-label="Кошик: 2"');
    expect(out.match(/data-count=""/g)).toHaveLength(2);
    expect(html().match(/data-count=""/g)).toBeNull();
    expect(html({ favoritesCount: 120 })).toContain(">99+<");
  });

  it("no «Кошик» while checkout is off; «Бонусний рахунок» shows 0 ₴", () => {
    const out = html({ cartCount: null, platformDiscounts: true });
    expect(out).not.toContain('href="/cart"');
    expect(out).toContain(t.bonusAmount);
  });

  // ADR-0033: bonuses and the FULLA+ discount are FULLA's money, hidden while they are off.
  it("without FULLA's own discounts: no bonuses, no «Бонуси» page, no FULLA+ −5%", () => {
    for (const plusActive of [false, true]) {
      const out = html({ platformDiscounts: false, plusActive });
      expect(out).not.toContain('href="/info/bonuses"');
      expect(out).not.toContain(t.bonusAmount);
      expect(out).not.toContain(discountTexts.plusDiscount);
      expect(out).toContain('href="/plus"');
    }
    expect(html()).not.toContain('href="/info/bonuses"'); // off is the default
    expect(visibleInfoSlugs(false)).toHaveLength(7);
    expect(visibleInfoSlugs(true)).toEqual(INFO_MENU_SLUGS);
    expect(html({ platformDiscounts: true })).toContain(
      discountTexts.plusDiscount,
    );
  });
});

describe("links", () => {
  it("every row: favourites, cart, tracking, bonuses, «Для тебе», selling", () => {
    const out = html({ platformDiscounts: true });
    for (const href of [
      "/favorites",
      "/cart",
      "/info/tracking",
      "/info/bonuses",
      FOR_YOU_PATH,
      "/sell",
      "/advertise",
      "/plus",
    ]) {
      expect(out).toContain(`href="${href}"`);
    }
  });

  it("«Реклама на FULLA» comes right after «Продавати на FULLA»", () => {
    const out = html();
    const hrefs = [...out.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs[hrefs.indexOf("/sell") + 1]).toBe("/advertise");
    expect(out).toContain(t.advertise);
  });

  it("«Інформація»: all 8 placeholders lead to /info/*", () => {
    const out = html({ platformDiscounts: true });
    for (const slug of INFO_MENU_SLUGS) {
      expect(out).toContain(`href="/info/${slug}"`);
      expect(out).toContain(infoTexts.pages[slug].title);
    }
    expect(INFO_MENU_SLUGS).toHaveLength(8);
  });

  it("the app badges: «Скоро», not links (aria-disabled)", () => {
    const out = html();
    expect(out).toContain('aria-label="App Store — скоро"');
    expect(out).toContain('aria-label="Google Play — скоро"');
    expect(out.match(/aria-disabled="true"/g)).toHaveLength(2);
    expect(out).not.toMatch(/href="[^"]*(apple|google)/);
  });

  it("a nav with aria-label, the rows in lists", () => {
    const out = html();
    expect(out).toMatch(/<nav[^>]*aria-label="Головне меню"/);
    expect(out.match(/<ul/g)?.length).toBeGreaterThanOrEqual(4);
  });
});

/** A client whose GET /api/config is answered already. */
function clientWith(platformFundedDiscounts: boolean): QueryClient {
  const client = new QueryClient();
  client.setQueryData(appConfigQueryKey, {
    checkoutEnabled: true,
    platformFundedDiscounts,
  });
  return client;
}

describe("/info/:slug", () => {
  const page = (path: string, platformFundedDiscounts = true) =>
    renderToString(
      <QueryClientProvider client={clientWith(platformFundedDiscounts)}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/info/:slug" element={<InfoPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  // «Бонуси» shows the real account (or the rules) instead of a stub: its own test below.
  it.each(
    INFO_SLUGS.filter((slug) => slug !== "bonuses" && slug !== "returns"),
  )("%s: its title, its text and «Сторінка в розробці»", (slug) => {
    const out = page(`/info/${slug}`);
    const text = infoTexts.pages[slug];
    expect(out).toContain(`>${text.title}</h1>`);
    expect(out).toContain(text.body[0]?.replace(/'/g, "&#x27;") ?? "");
    expect(out).toContain(infoTexts.inProgress);
  });

  it("returns: the real rules and a link to /returns, no «Сторінка в розробці» (ADR-0034)", () => {
    const out = page("/info/returns");
    const text = infoTexts.pages.returns;
    expect(out).toContain(`>${text.title}</h1>`);
    for (const paragraph of text.body)
      expect(out).toContain(paragraph.replace(/'/g, "&#x27;"));
    expect(out).toContain('href="/returns"');
    expect(out).not.toContain(infoTexts.inProgress);
  });

  it("contacts: the placeholder email and «Київ, Україна»", () => {
    const out = renderToString(<InfoPageView slug="contacts" />);
    expect(out).toContain('href="mailto:hello@fulla.example"');
    expect(out).toContain("Київ, Україна");
  });

  it("bonuses: the 404 page while FULLA's own discounts are off (ADR-0033)", () => {
    const out = page("/info/bonuses", false);
    expect(out).toContain(`>${commonTexts.notFoundTitle}</h1>`);
    expect(out).not.toContain(`>${infoTexts.pages.bonuses.title}</h1>`);
  });

  it("bonuses: its title; a guest gets the rules and «Увійти», no stub", () => {
    const out = page("/info/bonuses");
    expect(out).toContain(`>${infoTexts.pages.bonuses.title}</h1>`);
    expect(out).not.toContain(infoTexts.inProgress);
    const guest = renderToString(
      <MemoryRouter>
        <InfoPageView slug="bonuses" />
      </MemoryRouter>,
    );
    expect(guest).toContain("3%");
    expect(guest).toContain("30%");
    expect(guest).toContain('href="/login"');
  });

  it("tracking: «Номер ТТН» and «Відстежити»", () => {
    const tracking = renderToString(<InfoPageView slug="tracking" />);
    expect(tracking).toContain(infoTexts.trackingLabel);
    expect(tracking).toContain(">Відстежити</button>");
    expect(tracking).toContain('role="status"');
  });

  it("an unknown slug is the 404 page", () => {
    expect(page("/info/nothing")).toContain("Сторінку не знайдено");
  });

  it("the route is in the app", () => {
    const routes = readFileSync("src/routes.tsx", "utf8");
    expect(routes).toContain('{ path: "/info/:slug", element: <InfoPage /> }');
  });
});

describe("«Тема сайту» in the side menu", () => {
  it("its own block, above «Інформація»", () => {
    const page = html({
      theme: <ThemeSwitcherView value="auto" onChange={() => undefined} />,
    });
    const themeAt = page.indexOf("data-side-menu-theme");
    expect(themeAt).toBeGreaterThan(-1);
    expect(page).toContain('role="radiogroup"');
    expect(page).toContain(themeTexts.choices.auto);
    expect(themeAt).toBeLessThan(page.indexOf(t.infoTitle));
  });

  it("the real menu passes the switcher", () => {
    const source = readFileSync("src/shared/SideMenu/SideMenu.tsx", "utf8");
    expect(source).toContain("theme={<ThemeSwitcher />}");
  });
});
