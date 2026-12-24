import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyDocumentTitle } from "../../shared/documentTitle";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import {
  ACCOUNT_TABS,
  accountEditOf,
  accountPath,
  accountTabAfterKey,
  accountTabOf,
} from "../../shared/accountTabs";
import type { BuyerMe } from "../../api/types";
import { BuyerHeaderView } from "../../shared/BuyerHeader";
import { createProductList } from "../../shared/productLists";
import { buyerRouteDecision } from "../../shared/RequireBuyer";
import { memoryStorage } from "../../shared/testStorage";
import {
  createPendingStore,
  forgetLocalFavorites,
} from "../../shared/favoritesSync";
import { buyerProfileTexts, orderStatusTexts } from "../../shared/messages";
import { AccountView } from "./AccountPage";
import { AccountOverview, type AccountOverviewProps } from "./AccountOverview";
import { orderStatus, orderStep } from "./orderProgress";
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

/** The element of a role; a tab by its name (its id ends with it). */
function findRole(
  node: ReactNode,
  role: string,
  name = "",
): ReactElement<AnyProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findRole(child, role, name);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement<AnyProps>(node)) return undefined;
  if (node.props.role === role && String(node.props.id ?? "").endsWith(name))
    return node;
  return findRole(node.props.children, role, name);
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

  const frame = (props: Partial<Parameters<typeof AccountView>[0]> = {}) =>
    renderToString(
      <MemoryRouter>
        <AccountView
          buyer={buyer}
          favoritesCount={0}
          busy={false}
          error={null}
          onLogout={noop}
          {...props}
        />
      </MemoryRouter>,
    ).replaceAll("<!-- -->", "");

  it("the header: the small avatar (44px) → the wardrobe, «Привіт, <ім'я>» as the only h1, the email", () => {
    const html = frame({ greetingName: "Софіє", hedgehogName: "Фунтик" });
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1 id="account-title"[^>]*>Привіт, Софіє<\/h1>/);
    expect(html).toContain('width="44"');
    expect(html).toMatch(/_contact_[^"]*">sofia@mail\.com<\/p>/);
    const avatar =
      /<a(?=[^>]*href="\/account\/hedgehog")(?=[^>]*aria-label="Відкрити гардероб їжачка")(?=[^>]*title="Фунтик")[^>]*>(.*?)<\/a>/.exec(
        html,
      );
    expect(avatar?.[1]).toMatch(/<img[^>]*hedgehog/);
    expect(frame({ buyer: { ...buyer, email: null, phone: "+380671234567" } }))
      // A phone account shows its phone.
      .toMatch(/_contact_[^"]*">\+380671234567<\/p>/);
  });

  it("three numbers, each a link: «Вподобане», the orders' tab, the bonuses", () => {
    const html = frame({ favoritesCount: 7, ordersCount: 2, bonusesUah: 150 });
    const stat = (href: string) =>
      new RegExp(`<a class="[^"]*_stat_[^"]*" href="${href}"[^>]*>(.*?)</a>`)
        .exec(html)?.[1]
        ?.replace(/<[^>]*>/g, "");
    expect(stat("/favorites")).toBe("7 вподобань");
    expect(stat("/account\\?tab=orders")).toBe("2 замовлення");
    expect(stat("/info/bonuses")).toBe("150 ₴ бонусів");
    // No bonus account: «скоро»; a number that is not known is never a false 0.
    expect(frame()).toContain(">скоро</strong>");
    expect(frame({ ordersCount: null })).toContain(">—</strong>");
  });

  it("the gold pill «FULLA+» only while FULLA+ is active", () => {
    expect(frame({ plusActive: true })).toMatch(
      /<a class="[^"]*_plusBadge_[^"]*" href="\/plus"[^>]*>FULLA\+<\/a>/,
    );
    expect(frame()).not.toContain("FULLA+");
  });

  it("products that did not fit after login are said over the tab", () => {
    expect(
      frame({ notice: buyerProfileTexts.favoritesSkipped(3, 120) }),
    ).toMatch(
      /role="status"[^>]*>3 товари не вмістилися у Вподобане: можна зберегти до 120/,
    );
  });

  it("the tabs: role=tablist, one selected and in the tab order, the panel named by it", () => {
    const html = frame({ tab: "returns", questionsUnread: 2 });
    const tabs = [
      ...html.matchAll(/<button[^>]*role="tab"[^>]*>(.*?)<\/button>/g),
    ];
    expect(tabs.map((m) => m[1]!.replace(/<.*/, ""))).toEqual([
      "Огляд",
      "Замовлення",
      "Повернення",
      "Питання",
      "Дані",
    ]);
    expect(html).toMatch(/role="tablist" aria-label="Розділи кабінету"/);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(tabs[2]![0]).toMatch(/aria-selected="true"[^>]*tabindex="0"/i);
    expect(tabs[3]![0]).toMatch(/aria-label="[^"]*2[^"]*">2<\/span>/);
    expect(html).toMatch(
      /role="tabpanel" aria-labelledby="account-tab-returns"/,
    );
    // «Вийти» after the tabs, outside the tablist.
    expect(html).toMatch(
      /Дані<\/button><\/div><button[^>]*_logout_[^>]*>Вийти<\/button><\/div>/,
    );
  });

  it("a click and the arrow keys choose a tab", () => {
    const onTab = vi.fn();
    const tree = AccountView({
      buyer,
      favoritesCount: 0,
      busy: false,
      error: null,
      onLogout: noop,
      onTab,
    });
    const html = renderToString(<MemoryRouter>{tree}</MemoryRouter>);
    expect(html).toContain('id="account-tab-overview"');
    expect(accountTabAfterKey("ArrowRight", "overview")).toBe("orders");
    expect(accountTabAfterKey("ArrowLeft", "overview")).toBe("details");
    expect(accountTabAfterKey("End", "orders")).toBe("details");
    expect(accountTabAfterKey("Home", "orders")).toBe("overview");
    expect(accountTabAfterKey("a", "orders")).toBeNull();
    const list = findRole(tree, "tablist");
    vi.stubGlobal("document", { getElementById: () => null });
    (list?.props.onKeyDown as (event: unknown) => void)({
      key: "ArrowRight",
      preventDefault: noop,
    });
    expect(onTab).toHaveBeenLastCalledWith("orders");
    (findRole(tree, "tab", "questions")?.props.onClick as () => void)();
    expect(onTab).toHaveBeenLastCalledWith("questions");
  });

  it("?tab: «Огляд» without it and for an unknown one; ?edit opens a card of «Дані»", () => {
    const of = (search: string) => accountTabOf(new URLSearchParams(search));
    expect(of("")).toBe("overview");
    expect(of("tab=nope")).toBe("overview");
    for (const tab of ACCOUNT_TABS) {
      expect(of(accountPath(tab).split("?")[1] ?? "")).toBe(tab);
    }
    expect(accountPath("overview")).toBe("/account");
    expect(accountPath("details", "delivery")).toBe(
      "/account?tab=details&edit=delivery",
    );
    expect(accountEditOf(new URLSearchParams("edit=delivery"))).toBe(
      "delivery",
    );
    expect(accountEditOf(new URLSearchParams("edit=x"))).toBeNull();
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

describe("/account: the title of the browser tab", () => {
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

describe("/account: «Огляд»", () => {
  const view = (props: Partial<AccountOverviewProps> = {}) =>
    renderToString(
      <MemoryRouter>
        <AccountOverview
          orders={[]}
          favoritesCount={2}
          favoritesLimit={120}
          name="Софія"
          phone={{ text: "+380671234567" }}
          delivery={{ text: "Нова Пошта, відділення №12, Київ" }}
          plusActive={null}
          tryOnPath="/feed"
          {...props}
        />
      </MemoryRouter>,
    ).replaceAll("<!-- -->", "");
  const card = (html: string, id: string) =>
    new RegExp(
      `<section[^>]*aria-labelledby="${id}"[^>]*>[\\s\\S]*?</section>`,
    ).exec(html)?.[0] ?? "";
  const order = (
    brands: OrderSummary["brands"],
    over: Partial<OrderSummary> = {},
  ): OrderSummary => ({
    number: "F-1",
    createdAt: "2026-12-01T10:00:00Z",
    paymentMethod: "CARD",
    paymentStatus: "PAID",
    totalUah: 2400,
    itemCount: 2,
    brands,
    ...over,
  });

  it("no orders: «Ще жодного замовлення» and «До стрічки →», also without checkout", () => {
    for (const orders of [[], "off"] as const) {
      const html = card(view({ orders }), "account-orders");
      expect(html).toContain("Ще жодного замовлення");
      expect(html).toMatch(/<a[^>]*href="\/feed"[^>]*>До стрічки<span/);
      expect(html).not.toContain("<ol");
    }
  });

  it("loading and a failed load are not «no orders»", () => {
    expect(card(view({ orders: "loading" }), "account-orders")).toContain(
      'role="status"',
    );
    const failed = card(view({ orders: "error" }), "account-orders");
    expect(failed).toContain('role="alert"');
    expect(failed).not.toContain("Ще жодного замовлення");
  });

  it("the latest order: photo, №, sum, brand, how many things, status, three steps, «Відстежити →»", () => {
    const html = card(
      view({
        orders: [
          order([{ brandName: "Mint", status: "SHIPPED" }]),
          order([{ brandName: "Gunia", status: "DELIVERED" }]),
        ],
        orderPhotos: ["https://cdn.example.com/a.jpg"],
      }),
      "account-orders",
    );
    expect(html).toContain('src="https://cdn.example.com/a.jpg"');
    expect(html).toContain("№ F-1");
    expect(html).toContain("2400 грн");
    expect(html).toMatch(/>Mint · 2 [^<]+</);
    expect(html).toMatch(/data-step="2">Відправлено</);
    expect(
      [...html.matchAll(/<li[^>]*data-done="(\w+)"[^>]*>([^<]*)</g)].map(
        (m) => [m[2], m[1]],
      ),
    ).toEqual([
      ["Оформлено", "true"],
      ["Відправлено", "true"],
      ["Отримано", "false"],
    ]);
    expect(html).toMatch(/href="\/account\/orders\/F-1"[^>]*>Відстежити<span/);
    expect(html).not.toContain("Gunia");
  });

  it("an unpaid order says so; a paid one does not", () => {
    const brands: OrderSummary["brands"] = [
      { brandName: "Mint", status: "NEW" },
    ];
    const failed = orderStatusTexts.payment.FAILED;
    expect(
      view({ orders: [order(brands, { paymentStatus: "FAILED" })] }),
    ).toContain(failed);
    expect(view({ orders: [order(brands)] })).not.toContain(
      orderStatusTexts.payment.PAID,
    );
  });

  it("the step is that of the brand furthest behind; all cancelled: no steps", () => {
    const a = "A";
    expect(orderStep(order([{ brandName: a, status: "CONFIRMED" }]))).toBe(1);
    expect(
      orderStep(
        order([
          { brandName: a, status: "DELIVERED" },
          { brandName: "B", status: "SHIPPED" },
          { brandName: "C", status: "CANCELLED" },
        ]),
      ),
    ).toBe(2);
    const cancelled = order([{ brandName: a, status: "CANCELLED" }]);
    expect(orderStep(cancelled)).toBe(0);
    expect(view({ orders: [cancelled] })).not.toContain("<ol");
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

  it("«Вподобане · N з <ліміт>»: the last photos, newest first as given, «Усі вподобані →»", () => {
    const html = card(
      view({
        favoritesCount: 150,
        favoritesLimit: 220,
        latestFavorites: [
          { id: "b", name: "Сукня", photoUrl: "https://cdn.example.com/b.jpg" },
          { id: "a", name: "Светр", photoUrl: "https://cdn.example.com/a.jpg" },
        ],
      }),
      "account-favorites",
    );
    expect(html).toContain("Вподобане · 150 з 220");
    expect(html.match(/<img /g)).toHaveLength(2);
    expect(html.indexOf('alt="Сукня"')).toBeLessThan(
      html.indexOf('alt="Светр"'),
    );
    expect(html).toMatch(/href="\/favorites"[^>]*>Усі вподобані<span/);
    expect(card(view(), "account-favorites")).not.toContain("<ul");
  });

  it("«Мої дані»: an empty value is a green «+ Додати» that opens its form, never «Не вказано»", () => {
    const html = view({ phone: null, delivery: null });
    const data = card(html, "account-data");
    expect(data).toContain("<dt>Імʼя</dt><dd>Софія</dd>");
    expect(data).toMatch(
      /<dt>Телефон<\/dt><dd><a(?=[^>]*_add_)(?=[^>]*href="\/account\?tab=details&amp;edit=personal")[^>]*>\+ Додати<\/a>/,
    );
    expect(data).toMatch(
      /<dt>Доставка<\/dt><dd><a[^>]*href="\/account\?tab=details&amp;edit=delivery"[^>]*>\+ Додати<\/a>/,
    );
    expect(html).not.toContain("Не вказано");
    const filled = card(view(), "account-data");
    expect(filled).toContain("<dd>+380671234567</dd>");
    expect(filled).not.toContain("Додати");
    // Not loaded yet: neither a value nor «+ Додати».
    expect(
      card(view({ delivery: "loading", phone: "loading" }), "account-data"),
    ).not.toContain("Додати");
  });

  it("no phone: one banner over the cards; none with a phone or while it is loading", () => {
    const banner = "Додай телефон — щоб курʼєр міг звʼязатися з тобою";
    const html = view({ phone: null });
    expect(html.indexOf(banner)).toBeGreaterThan(-1);
    expect(html.indexOf(banner)).toBeLessThan(html.indexOf("<section"));
    expect(view()).not.toContain(banner);
    expect(view({ phone: "loading" })).not.toContain(banner);
  });

  it("FULLA+: active → the dark card with «Приміряти зараз»; off → «Спробувати FULLA+»; unknown → no card", () => {
    const on = card(view({ plusActive: true }), "account-plus");
    expect(on).toMatch(/_plusActive_/);
    expect(on).toContain("FULLA+ · активна");
    expect(on).toContain("Приміряй речі на собі перед покупкою");
    expect(on).toMatch(/href="\/feed"[^>]*>Приміряти зараз</);
    const off = card(view({ plusActive: false }), "account-plus");
    expect(off).not.toMatch(/_plusActive_/);
    expect(off).toMatch(/href="\/plus"[^>]*>Спробувати FULLA\+</);
    expect(card(view(), "account-plus")).toBe("");
  });
});

describe("/account: «Дані»", () => {
  it("holds every former card and «Налаштування» (ThemeAccountBlock, the shared switcher)", () => {
    const source = readFileSync(
      "src/features/account/AccountDetails.tsx",
      "utf8",
    );
    for (const block of [
      "PersonalSection",
      "DeliveryProfileBlock",
      "PasswordForm",
      "StyleAccountBlock",
      "MeasurementsAccountBlock",
      "PlusAccountBlock",
      "ThemeAccountBlock",
    ]) {
      expect(source).toContain(`<${block}`);
    }
    expect(
      readFileSync("src/features/account/ThemeAccountBlock.tsx", "utf8"),
    ).toContain("<ThemeSwitcher />");
  });
});
