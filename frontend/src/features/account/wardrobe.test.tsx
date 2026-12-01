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
  birthYear: null,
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
    const link = /<a[^>]*href="\/account\/hedgehog"[^>]*>/.exec(html)?.[0];
    expect(link).toBeDefined();
    expect(link).toContain('aria-label="Гардероб їжачка"');
    expect(link).toContain('title="Гардероб їжачка"');
    // Inside the avatar block: the avatar and the link are the only children of one box,
    // and no other wardrobe link is left in the card's corner.
    expect(html).toMatch(
      /<div[^>]*><span[^>]*><img[^>]*alt="Аватар: їжачок"[^>]*\/><\/span><a[^>]*href="\/account\/hedgehog"[^>]*><svg[^>]*>.*?<\/svg><\/a><\/div>/,
    );
    expect(html.match(/href="\/account\/hedgehog"/g)).toHaveLength(1);
    // In the hero, before the greeting.
    expect(html.indexOf("/account/hedgehog")).toBeLessThan(
      html.indexOf("Привіт, Софія!"),
    );
  });

  it("the page: title, the big hedgehog, four item cards (aria-pressed), «Зняти все» and the way back", () => {
    const html = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={["beanie-hat", "scarf"]} />
      </MemoryRouter>,
    );
    expect(html).toMatch(/<h1[^>]*>Гардероб їжачка<\/h1>/);
    expect(html).toContain('alt="Аватар: їжачок у шарфі та шапці"');
    for (const [id, name, pressed] of [
      ["beanie-hat", "Шапка", true],
      ["scarf", "Шарф", true],
      ["hoodie-bear", "Худі-ведмедик", false],
      ["hoodie-frog", "Худі-жабка", false],
    ] as const) {
      expect(html).toMatch(
        new RegExp(
          `<button[^>]*aria-pressed="${pressed}"[^>]*data-item="${id}"[^>]*>.*?${name}.*?</button>`,
        ),
      );
    }
    expect(html.match(/>Вдягнено</g)).toHaveLength(2);
    // no price while everything is free
    expect(html).not.toContain("грн");
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Зняти все<\/button>/);
    expect(html).toMatch(/<p[^>]*role="status"[^>]*aria-live="polite"/);
    expect(html).toMatch(/<a[^>]*href="\/account"[^>]*>Назад до кабінету<\/a>/);
  });

  it("«Зняти все» is off when nothing is worn and calls its action otherwise", () => {
    const empty = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView items={[]} />
      </MemoryRouter>,
    );
    expect(empty).toMatch(/<button[^>]*disabled=""[^>]*>Зняти все<\/button>/);

    const onTakeOffAll = vi.fn();
    const onToggle = vi.fn();
    const tree = HedgehogWardrobeView({
      items: ["scarf"],
      onTakeOffAll,
      onToggle,
    });
    findButton(tree, "Зняти все")?.props.onClick?.();
    expect(onTakeOffAll).toHaveBeenCalledOnce();
    findButton(tree, "Худі-жабка")?.props.onClick?.();
    expect(onToggle).toHaveBeenCalledWith("hoodie-frog");
  });

  it("the aria-live line and a failed save are shown", () => {
    const html = renderToString(
      <MemoryRouter>
        <HedgehogWardrobeView
          items={["hoodie-bear"]}
          message="Шапку знято: під капюшон вона не влазить"
          saveFailed
        />
      </MemoryRouter>,
    );
    expect(html).toMatch(
      /role="status"[^>]*>Шапку знято: під капюшон вона не влазить<\/p>/,
    );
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
    expect(html).not.toContain("Гардероб їжачка</h1>");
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
        <HedgehogWardrobeView items={["scarf"]} />
      </MemoryRouter>,
    );
    expect(html).not.toContain("Налаштувати посадку");
    expect(html).not.toContain("fit-editor");
    expect(existsSync(new URL("./FitEditor.tsx", import.meta.url))).toBe(false);
    expect(html).toMatch(
      /data-item="scarf"[^>]*style="left:37%;top:51%;width:46%;transform:rotate\(-10deg\)"/,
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
