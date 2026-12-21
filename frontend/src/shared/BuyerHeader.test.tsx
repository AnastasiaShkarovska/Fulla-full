import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { Link, MemoryRouter } from "react-router";
import { CompactBarView, HeaderToggle, isBarToggleClick } from "./BuyerHeader";
import { headerTexts as t } from "./messages";
import { SideMenuView, type SideMenuViewProps } from "./SideMenu/SideMenu";
import { headerReducer, INITIAL_HEADER_STATE } from "./headerState";

type AnyProps = Record<string, unknown> & { children?: ReactNode };

/** All elements of a tree returned by a hook-free component, depth first. */
function elements(node: ReactNode): ReactElement<AnyProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement<AnyProps>(node)) return [];
  return [node, ...elements(node.props.children)];
}

function bar() {
  const onToggle = vi.fn();
  const onLogo = vi.fn();
  const tree = CompactBarView({ onToggle, onLogo });
  const all = elements(tree);
  const root = all[0];
  const logo = all.find((element) => element.type === Link);
  if (!root || !logo) throw new Error("bar markup changed");
  return { root, logo, onToggle, onLogo };
}

/** The arrow of the shell (one element for the bar and the expanded header). */
function arrow(expanded: boolean) {
  const onToggle = vi.fn();
  const button = HeaderToggle({ expanded, panelId: "header-panel", onToggle });
  return { arrow: button, onToggle };
}

/** A click event whose target is (or is inside) `tag`, as the bar's onClick sees it. */
function clickOn(tag: "div" | "a" | "button") {
  return {
    target: {
      closest: (selector: string) =>
        tag !== "div" && selector.includes(tag) ? {} : null,
    },
  };
}

describe("buyer header: thin bar", () => {
  it("appears once the page scrolls past 80px", () => {
    const scrolled = headerReducer(INITIAL_HEADER_STATE, {
      type: "scroll",
      y: 600,
      maxY: 5000,
    });
    expect(scrolled.mode).toBe("compact");
    // The bar's own markup: the hedgehog icon (no text) and the arrow.
    const { logo } = bar();
    expect(logo.props["aria-label"]).toBe("FULLA — на головну");
    expect(renderToString(<MemoryRouter>{logo}</MemoryRouter>)).toMatch(
      /<img[^>]*src="[^"]*fulla-hedgehog-icon\.png"/,
    );
  });

  it("arrow: «Розгорнути меню», aria-expanded=false, controls the panel", () => {
    const { arrow: button } = arrow(false);
    expect(button.props["aria-label"]).toBe(t.compactExpand);
    expect(button.props["aria-label"]).toBe("Розгорнути меню");
    expect(button.props["aria-expanded"]).toBe(false);
    expect(button.props["aria-controls"]).toBe("header-panel");
    expect(button.props.type).toBe("button");
  });

  it("arrow when open: «Згорнути меню», aria-expanded=true", () => {
    const { arrow: button } = arrow(true);
    expect(button.props["aria-label"]).toBe("Згорнути меню");
    expect(button.props["aria-expanded"]).toBe(true);
    // the chevron turns up (CSS rotate) by this attribute
    expect(button.props["data-expanded"]).toBe(true);
  });

  it("a click on the arrow opens, and then closes, the header", () => {
    const { arrow: button, onToggle } = arrow(false);
    (button.props.onClick as (event: { detail: number }) => void)({
      detail: 1,
    });
    expect(onToggle).toHaveBeenCalledTimes(1);

    let state = headerReducer(INITIAL_HEADER_STATE, {
      type: "scroll",
      y: 600,
      maxY: 5000,
    });
    state = headerReducer(state, { type: "toggle", y: 600 });
    expect(state.mode).toBe("expanded");
    state = headerReducer(state, { type: "toggle", y: 600 });
    expect(state.mode).toBe("compact");
  });

  it("a click on the bar itself toggles; on the logo or the arrow it does not (twice)", () => {
    const { root, onToggle } = bar();
    const onClick = root.props.onClick as (event: unknown) => void;
    onClick(clickOn("div"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    onClick(clickOn("a"));
    onClick(clickOn("button"));
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(isBarToggleClick(null)).toBe(true);
  });

  it("the logo leads to / and scrolls to the top", () => {
    const { logo, onLogo } = bar();
    expect(logo.props.to).toBe("/");
    expect(logo.props["aria-label"]).toBe(t.logoLabel);
    (logo.props.onClick as () => void)();
    expect(onLogo).toHaveBeenCalledTimes(1);
  });

  it("Esc and another page close the expanded header", () => {
    const open = headerReducer(
      headerReducer(INITIAL_HEADER_STATE, {
        type: "scroll",
        y: 600,
        maxY: 5000,
      }),
      { type: "toggle", y: 0 },
    );
    // BuyerHeader dispatches `collapse` on Esc (closesOnKey) and on a pathname change.
    expect(headerReducer(open, { type: "collapse" }).mode).toBe("compact");
  });
});

const sideMenuBase: SideMenuViewProps = {
  id: "m",
  onClose: () => {},
  onCatalog: () => {},
  buyerName: "Оля",
  plusActive: false,
  favoritesCount: 0,
  cartCount: 0,
};

describe("FULLA+ is not in the header (the side menu ☰ and /account have it)", () => {
  it("no /plus link, no gold pill and no FULLA+ styles in the header", () => {
    const tsx = readFileSync("src/shared/BuyerHeader.tsx", "utf8");
    expect(tsx).not.toContain('to="/plus"');
    expect(tsx).not.toContain("PlusTryOnIcon");
    expect(tsx).not.toContain("FULLA+\n");
    const css = readFileSync("src/shared/BuyerHeader.module.css", "utf8");
    expect(css).not.toMatch(/\.plus(Top|InNav|Label)\b/);
    expect(css).not.toContain("--header-plus");
    expect(readFileSync("src/shared/tokens.css", "utf8")).not.toContain(
      "--header-plus",
    );
  });

  it("the side menu ☰ has FULLA+ (→ /plus), «FULLA+ · Активна» with a subscription", () => {
    const view = (plusActive: boolean) =>
      renderToString(
        <MemoryRouter>
          <SideMenuView {...sideMenuBase} plusActive={plusActive} />
        </MemoryRouter>,
      );
    expect(view(false)).toMatch(/<a[^>]*href="\/plus"[^>]*>[^]*?FULLA\+/);
    expect(view(true)).toContain("FULLA+ · Активна");
  });
});

describe("the header's colours", () => {
  const css = readFileSync("src/shared/BuyerHeader.module.css", "utf8");

  it("the gold-to-black fill everywhere the header is drawn", () => {
    expect(
      css.match(/background-image: var\(--header-gradient, none\);/g)?.length,
    ).toBe(2);
    const tokens = readFileSync("src/shared/tokens.css", "utf8");
    expect(tokens).toContain("--header-gradient: var(--header-bg);");
    expect(tokens).toContain(
      "--color-header-background: var(--header-bg-base);",
    );
    expect(tokens).not.toContain("linear-gradient(90deg, #1f2a1f");
    expect(readFileSync("src/shared/themes.css", "utf8")).not.toContain(
      "#172017",
    );
  });

  it("☰ is dark on the gold (hover a dark wash, a dark keyboard ring)", () => {
    expect(css).toMatch(
      /\.header \.sideMenuButton \{[^}]*color: var\(--header-on-gold\);/,
    );
    expect(css).toMatch(
      /\.header \.sideMenuButton\.sideMenuButton:hover \{\s*background-color: color-mix\(in srgb, var\(--header-on-gold\) 12%, transparent\);/,
    );
    expect(css).toMatch(
      /\.header \.sideMenuButton:focus-visible \{\s*outline: var\(--focus-ring-width\) solid var\(--header-on-gold\);/,
    );
  });

  it("the logo: a light shadow; no frame after a click, a rounded dark ring from the keyboard", () => {
    expect(css).toMatch(
      /\.logoImage \{[^}]*filter: drop-shadow\(0 1px 2px rgb\(0 0 0 \/ 0\.4\)\);/,
    );
    expect(css).toMatch(
      /\.header \.logo:focus:not\(:focus-visible\) \{\s*outline: none;/,
    );
    expect(css).toMatch(
      /\.header \.logo:focus-visible \{\s*border-radius: var\(--radius-md\);\s*outline: var\(--focus-ring-width\) solid var\(--header-on-gold\);/,
    );
    expect(css).not.toMatch(
      /\.logo:focus-visible[^{]*\{[^}]*--color-header-hover/,
    );
  });
});
