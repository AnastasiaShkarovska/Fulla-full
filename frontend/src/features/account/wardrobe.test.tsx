import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createStaticHandler,
  createStaticRouter,
  MemoryRouter,
  StaticRouterProvider,
  type RouteObject,
} from "react-router";
import type { BuyerMe } from "../../api/types";
import { routes } from "../../routes";
import { RequireBuyer } from "../../shared/RequireBuyer";
import { sessionQueryKey } from "../../shared/session";
import { AccountView } from "./AccountPage";
import { HedgehogWardrobeView } from "./HedgehogWardrobePage";

const buyer: BuyerMe = {
  id: "b1",
  name: "Софія",
  email: "sofia@mail.com",
  phone: null,
  birthDate: null,
  createdAt: "2026-11-30T10:00:00Z",
};

type AnyProps = Record<string, unknown> & {
  children?: ReactNode;
  onClick?: () => void;
};

/** The <button> whose text contains `text`, in a rendered element tree (no DOM). */
function findButton(
  node: ReactNode,
  text: string,
): ReactElement<AnyProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButton(child as ReactNode, text);
      if (found) return found;
    }
    return undefined;
  }
  if (!isValidElement<AnyProps>(node)) return undefined;
  if (
    node.type === "button" &&
    JSON.stringify(node.props.children).includes(text)
  ) {
    return node;
  }
  return findButton(node.props.children, text);
}

/** The route at `path` and the chain of its parents (outermost first). */
function findRoute(
  list: RouteObject[],
  path: string,
  parents: RouteObject[] = [],
): RouteObject[] | null {
  for (const route of list) {
    if (route.path === path) return [...parents, route];
    const found = route.children
      ? findRoute(route.children, path, [...parents, route])
      : null;
    if (found) return found;
  }
  return null;
}

/** The real route tree at `path`, rendered on the server for a guest (no DOM in the tests). */
async function renderAsGuest(path: string): Promise<string> {
  const handler = createStaticHandler(routes);
  const context = await handler.query(new Request(`http://localhost${path}`));
  if (context instanceof Response) throw new Error("unexpected redirect");
  const queryClient = new QueryClient();
  queryClient.setQueryData(sessionQueryKey, { accountType: null, email: null });
  return renderToString(
    <QueryClientProvider client={queryClient}>
      <StaticRouterProvider
        router={createStaticRouter(handler.dataRoutes, context)}
        context={context}
        hydrate={false}
      />
    </QueryClientProvider>,
  );
}

describe("«Гардероб їжачка»", () => {
  it("/account has the hanger on the avatar, with its aria-label and tooltip, leading to /account/hedgehog", () => {
    const html = renderToString(
      <MemoryRouter>
        <AccountView
          buyer={buyer}
          favoritesCount={0}
          skipped={0}
          busy={false}
          error={null}
          onLogout={() => undefined}
        />
      </MemoryRouter>,
    );
    const link =
      /<a(?=[^>]*href="\/account\/hedgehog")(?=[^>]*title=)[^>]*>/.exec(
        html,
      )?.[0];
    expect(link).toBeDefined();
    expect(link).toContain('aria-label="Гардероб їжачка"');
    expect(link).toContain('title="Гардероб їжачка"');
    // Inside the avatar block: the avatar (itself a link to the wardrobe) and the hanger are
    // the only children of one box, and no other wardrobe link is left in the card's corner.
    expect(html).toMatch(
      /<div[^>]*><a[^>]*href="\/account\/hedgehog"[^>]*><span[^>]*><img[^>]*alt="Аватар: їжачок"[^>]*\/><\/span><\/a><a[^>]*href="\/account\/hedgehog"[^>]*><svg[^>]*>.*?<\/svg><\/a><\/div>/,
    );
    expect(html.match(/href="\/account\/hedgehog"/g)).toHaveLength(2);
    // In the hero, before the greeting.
    expect(html.indexOf("/account/hedgehog")).toBeLessThan(
      html.indexOf("Привіт, Софія!"),
    );
  });

  it("the page: title, the big hedgehog, twelve item cards (aria-pressed), «Зняти все» and the way back", () => {
    const html = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={["sunglasses", "crown"]} />
      </MemoryRouter>,
    );
    // no name: only «Гардероб»
    expect(html).toMatch(/<h1[^>]*><span[^>]*>Гардероб<\/span><\/h1>/);
    expect(html).toContain('alt="Аватар: їжачок у окулярах та короні"');
    const cards = [
      ["beanie-hat", "Шапка", false],
      ["bow", "Бантик", false],
      ["crown", "Корона", true],
      ["mushroom-hat", "Шапка-грибочок", false],
      ["wizard-hat", "Шапка мага", false],
      ["headphones", "Навушники", false],
      ["cap", "Кепка", false],
      ["sunglasses", "Окуляри", true],
      ["fulla-hedgehog-hoodie", "Худі FULLA", false],
      ["heart-glasses", "Окуляри-сердечка", false],
      ["scarf", "Шарф", false],
      ["coffee", "Кава", false],
      ["magic-wand", "Чарівна паличка", false],
      ["fulla-hedgehog-dino", "Динозаврик", false],
      ["fulla-hedgehog-bear-hoodie", "Худі Ведмедик", false],
      ["fulla-hedgehog-sneakers", "Кросівочки", false],
    ] as const;
    for (const [id, name, pressed] of cards) {
      expect(html).toMatch(
        new RegExp(
          `<button[^>]*aria-pressed="${pressed}"[^>]*data-item="${id}"[^>]*>.*?${name}.*?</button>`,
        ),
      );
    }
    // in this order, and nothing else (no bear or frog hoodies)
    const order = [...html.matchAll(/<button[^>]*data-item="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(order).toEqual(cards.map(([id]) => id));
    expect(html).not.toMatch(/hoodie-bear|hoodie-frog/);
    expect(html.match(/>Вдягнено</g)).toHaveLength(2);
    // no price while everything is free
    expect(html).not.toContain("грн");
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Зняти все<\/button>/);
    expect(html).toMatch(/<p[^>]*role="status"[^>]*aria-live="polite"/);
    expect(html).toMatch(/<a[^>]*href="\/account"[^>]*>Назад до кабінету<\/a>/);
  });

  it.each([
    ["headphones", "headphones-thumb.png", "headphones.png"],
    ["beanie-hat", "beanie-hat-thumb.png", "beanie-hat.png"],
    ["crown", "crown-thumb.png", "crown.png"],
    ["mushroom-hat", "mushroom-hat-thumb.png", "mushroom-hat.png"],
    ["bow", "bow-thumb.png", "bow.png"],
    ["heart-glasses", "heart-glasses-thumb.png", "heart-glasses.png"],
    ["scarf", "scarf-thumb.png", "scarf.png"],
    ["coffee", "coffee-thumb.png", "coffee.png"],
    ["magic-wand", "magic-wand-thumb.png", "magic-wand.png"],
  ])(
    "the %s card shows its own thumbnail, the layer on the hedgehog keeps its picture",
    (id, thumb, src) => {
      const html = renderToString(
        <MemoryRouter>
          <HedgehogWardrobeView items={[id]} />
        </MemoryRouter>,
      );
      const card = new RegExp(
        `<button[^>]*data-item="${id}"[^>]*>.*?</button>`,
      ).exec(html)?.[0];
      expect(card).toContain(`/${thumb}"`);
      expect(html).toMatch(
        new RegExp(`<img[^>]*src="[^"]*/${src}"[^>]*data-item="${id}"`),
      );
    },
  );

  it("items without a thumb keep their picture on the card", () => {
    const html = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={[]} />
      </MemoryRouter>,
    );
    const cap = /<button[^>]*data-item="cap"[^>]*>.*?<\/button>/.exec(
      html,
    )?.[0];
    expect(cap).toMatch(/<img[^>]*src="[^"]*\/cap\.png"/);
  });

  it.each([
    ["fulla-hedgehog-hoodie", "Аватар: їжачок у худі FULLA"],
    ["fulla-hedgehog-dino", "Аватар: їжачок у костюмі динозаврика"],
    ["fulla-hedgehog-bear-hoodie", "Аватар: їжачок у худі-ведмедику"],
    ["fulla-hedgehog-sneakers", "Аватар: їжачок у кросівочках"],
  ])(
    "the %s look: the same picture on its card and as the whole avatar, nothing drawn over it",
    (id, alt) => {
      const html = renderToString(
        <MemoryRouter>
          <HedgehogWardrobeView items={[id]} />
        </MemoryRouter>,
      );
      const card = new RegExp(
        `<button[^>]*data-item="${id}"[^>]*>.*?</button>`,
      ).exec(html)?.[0];
      expect(card).toMatch(/aria-pressed="true"/);
      expect(card).toMatch(new RegExp(`<img[^>]*src="[^"]*/${id}\\.png"`));
      expect(html).toContain(`alt="${alt}"`);
      expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
      // no layer over the look
      expect(html).not.toMatch(/<img[^>]*data-item=/);
    },
  );

  it("old IDs stored on the server (bear and frog hoodies) are not drawn and press no card", () => {
    const html = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={["hoodie-bear", "hoodie-frog", "bow"]} />
      </MemoryRouter>,
    );
    expect(html).toContain('alt="Аватар: їжачок у бантику"');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html).not.toContain('data-item="hoodie-bear"');
    expect(html).not.toContain('data-item="hoodie-frog"');
  });

  it("«Зняти все» is off when nothing is worn and calls its action otherwise", () => {
    const empty = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={[]} />
      </MemoryRouter>,
    );
    // Off, but still focusable for the keyboard: aria-disabled, not disabled.
    expect(empty).toMatch(
      /<button[^>]*aria-disabled="true"[^>]*>Зняти все<\/button>/,
    );
    expect(empty).not.toMatch(/<button[^>]*disabled=""[^>]*>Зняти все/);

    const onTakeOffAll = vi.fn();
    const onToggle = vi.fn();
    const tree = HedgehogWardrobeView({
      items: ["sunglasses"],
      onTakeOffAll,
      onToggle,
    });
    findButton(tree, "Зняти все")?.props.onClick?.();
    expect(onTakeOffAll).toHaveBeenCalledOnce();
    findButton(tree, "Шапка мага")?.props.onClick?.();
    expect(onToggle).toHaveBeenCalledWith("wizard-hat");
  });

  it("nothing worn: «Зняти все» has the hint (hover, keyboard focus), read by a screen reader", () => {
    const html = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={[]} />
      </MemoryRouter>,
    );
    expect(html).toMatch(
      /<button[^>]*aria-describedby="take-off-all-hint"[^>]*>Зняти все<\/button><span id="take-off-all-hint"[^>]*><span[^>]*>Їжачок поки без обновок, знімати нічого 🦔<\/span><\/span>/,
    );
    // A click does nothing.
    const onTakeOffAll = vi.fn();
    const off = findButton(
      HedgehogWardrobeView({ items: [], onTakeOffAll }),
      "Зняти все",
    );
    off?.props.onClick?.();
    expect(onTakeOffAll).not.toHaveBeenCalled();

    // Shown on hover and keyboard focus of the wrapper, after 150 ms; a plate with a tail;
    // on a phone (no hover) a small grey line under the button.
    const css = readFileSync(
      new URL("./HedgehogWardrobePage.module.css", import.meta.url),
      "utf8",
    );
    const rule = (selector: string) =>
      css.match(new RegExp(`${selector} \\{[^}]*\\}`))?.[0] ?? "";
    expect(rule("\\.takeOffAllHint")).toMatch(/opacity: 0;/);
    expect(rule("\\.takeOffAllHint")).toMatch(
      /translateY\(calc\(-100% - 3px \+ 4px\)\)/,
    );
    const plate = rule("\\.takeOffAllHintText");
    // Theme tokens (shared/themes.css); in the light theme #2e2e2b under #ffffff.
    expect(plate).toMatch(/background: var\(--color-flip-button\);/);
    expect(plate).toMatch(/color: var\(--color-on-primary\);/);
    expect(plate).toMatch(/font-size: 12px;/);
    expect(plate).toMatch(/padding: 6px 10px;/);
    expect(plate).toMatch(/border-radius: 6px;/);
    expect(plate).toMatch(/white-space: nowrap;/);
    expect(css).toMatch(
      /\.takeOffAllWrap:hover \.takeOffAllHint,\s*\.takeOffAllWrap:has\(\.takeOffAll:focus-visible\) \.takeOffAllHint \{[^}]*opacity: 1;[^}]*transition-delay: 150ms;/,
    );
    expect(css).toMatch(
      /\.takeOffAllHint::after \{[^}]*border-top-color: var\(--color-flip-button\);/,
    );
    expect(css).toMatch(/cursor: not-allowed;/);
    const phone = css.slice(css.indexOf("@media (hover: none)"));
    expect(phone).toMatch(/grid-area: 2 \/ 1;/);
    expect(phone).toMatch(/opacity: 1;/);
    expect(phone).toMatch(/color: var\(--color-text-subtle\);/);
    const tokens = readFileSync(
      new URL("../../shared/tokens.css", import.meta.url),
      "utf8",
    );
    expect(tokens).toMatch(/--color-flip-button: #2e2e2b;/);
    expect(tokens).toMatch(/--color-text-subtle: #8a8a85;/);
    expect(phone).toMatch(/content: none;/);
  });

  it("something worn: no hint, «Зняти все» works", () => {
    const html = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={["crown"]} />
      </MemoryRouter>,
    );
    expect(html).not.toContain("Їжачок поки без обновок");
    expect(html).not.toContain("aria-describedby");
    expect(html).not.toContain("aria-disabled");
    const onTakeOffAll = vi.fn();
    findButton(
      HedgehogWardrobeView({ items: ["crown"], onTakeOffAll }),
      "Зняти все",
    )?.props.onClick?.();
    expect(onTakeOffAll).toHaveBeenCalledOnce();
  });

  it("the aria-live line and a failed save are shown", () => {
    const html = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={[]} message="Усе знято" saveFailed />
      </MemoryRouter>,
    );
    expect(html).toMatch(/role="status"[^>]*>Усе знято<\/p>/);
    expect(html).toMatch(/role="alert"[^>]*>Не вдалося зберегти вбрання/);
  });

  it("/account/hedgehog is protected like /account (RequireBuyer)", () => {
    for (const path of ["/account", "/account/hedgehog"]) {
      const chain = findRoute(routes, path);
      expect(chain).not.toBeNull();
      const parent = chain?.[chain.length - 2];
      expect((parent?.element as { type?: unknown } | undefined)?.type).toBe(
        RequireBuyer,
      );
    }
  });

  it("a guest does not see the wardrobe (sent to the login page)", async () => {
    const html = await renderAsGuest("/account/hedgehog");
    expect(html).not.toContain('id="wardrobe-title"');
    expect(html).not.toContain("Зняти все");
  });
});

describe("/account/hedgehog without the fit editor, with a gold way back", () => {
  const css = readFileSync(
    new URL("./HedgehogWardrobePage.module.css", import.meta.url),
    "utf8",
  );

  it("no «Налаштувати посадку», no editor: the fits are only the catalogue's", () => {
    const html = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={["crown"]} />
      </MemoryRouter>,
    );
    expect(html).not.toContain("Налаштувати посадку");
    expect(html).not.toContain("fit-editor");
    expect(existsSync(new URL("./FitEditor.tsx", import.meta.url))).toBe(false);
    expect(html).toMatch(
      /data-item="crown"[^>]*style="left:48%;top:14%;width:30%;transform:rotate\(4deg\)"/,
    );
  });

  it("«Назад до кабінету» is the cabinet's gold button, like «Перейти у вподобане»", () => {
    expect(css).toMatch(
      /\.back\s*\{[^}]*composes:\s*goldLink from "\.\/AccountPage\.module\.css";/,
    );
    // Its focus ring comes from the gold button, not from the cards' rule.
    expect(css).not.toMatch(/\.back:focus-visible/);
  });
});
