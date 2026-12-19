import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import { Layout } from "./Layout";
import { cabinetHeaderTexts, headerTexts } from "./messages";
import { sessionQueryKey } from "./session";

// The brand cabinet's bar: the buyer's black header in its thin-bar form, with the same
// hedgehog and only the cabinet menu (no categories, filters, city/language or icons).

function renderAt(path: string): string {
  const client = new QueryClient();
  client.setQueryData(sessionQueryKey, {
    accountType: "BRAND",
    email: "info@lileya.ua",
  });
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/brand/*" element={<p>Сторінка кабінету</p>} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** The cabinet's <header> element. */
function header(html: string): string {
  return (
    html.match(/<header class="layout-header">[\s\S]*?<\/header>/)?.[0] ?? ""
  );
}

describe("the brand cabinet's header", () => {
  it("has the buyer header's hedgehog as the logo, linking to /brand", () => {
    const bar = header(renderAt("/brand"));
    expect(bar).not.toBe("");
    expect(bar).toMatch(
      /<a[^>]*aria-label="FULLA — кабінет бренду"[^>]*href="\/brand"|<a[^>]*href="\/brand"[^>]*aria-label="FULLA — кабінет бренду"/,
    );
    // The same image as the buyer's thin bar (shared/HedgehogIcon), decorative inside the link.
    expect(bar).toMatch(
      /<img class="layout-logo-image" src="[^"]*fulla-hedgehog-icon[^"]*"[^>]*alt=""/,
    );
    // No text «FULLA» logo any more.
    expect(bar).not.toMatch(/>FULLA</);
  });

  it("has the cabinet menu: Головна, Профіль, Товари and «Вийти»", () => {
    const bar = header(renderAt("/brand/products"));
    expect(bar).toMatch(/<nav[^>]*aria-label="Кабінет бренду"/);
    for (const [href, label] of [
      ["/brand", cabinetHeaderTexts.home],
      ["/brand/profile", cabinetHeaderTexts.profile],
      ["/brand/products", cabinetHeaderTexts.products],
    ]) {
      expect(bar).toMatch(
        new RegExp(`<a[^>]*href="${href}"[^>]*>${label}</a>`),
      );
    }
    expect(bar).toMatch(
      /<a aria-current="page"[^>]*href="\/brand\/products"[^>]*>Товари<\/a>/,
    );
    expect(bar).toMatch(
      /<button[^>]*class="layout-logout[^"]*"[^>]*>Вийти<\/button>/,
    );
  });

  it("has nothing else of the buyer header", () => {
    const html = renderAt("/brand");
    const bar = header(html);
    for (const text of [
      headerTexts.logoLabel,
      headerTexts.favorites,
      headerTexts.city,
      headerTexts.language,
    ]) {
      expect(html).not.toContain(text);
    }
    expect(html).not.toContain("fulla-logo");
    // Only the logo link, the three menu links, «Статистика» (ADR-0033), «Відгуки», «Питання»
    // (ADR-0035), «Нагороди» (ADR-0037) and «Вийти» («Замовлення» and «Оплата» only while
    // checkout is on).
    expect(bar.match(/<a /g)).toHaveLength(8);
    expect(bar).toContain('href="/brand/rewards"');
    expect(bar).toContain('href="/brand/stats"');
    expect(bar).not.toContain('href="/brand/payments"');
    expect(bar).toContain('href="/brand/reviews"');
    expect(bar).toContain('href="/brand/questions"');
    expect(bar.match(/<button /g)).toHaveLength(1);
    expect(bar).not.toContain("<svg");
  });
});

describe("the brand cabinet's header look (index.css)", () => {
  const css = readFileSync(
    decodeURIComponent(new URL("../index.css", import.meta.url).pathname),
    "utf8",
  );
  const rule = (selector: string) => {
    const start = css.indexOf(`\n${selector} {`);
    return start < 0 ? "" : css.slice(start, css.indexOf("}", start));
  };

  it("is the buyer header's black, as tall as its thin bar, sticky, with its shadow", () => {
    const bar = rule(".layout-header");
    expect(bar).toMatch(
      /background-color:\s*var\(--color-header-background\);/,
    );
    expect(bar).toMatch(/position:\s*sticky;/);
    expect(bar).toMatch(/top:\s*0;/);
    expect(bar).toMatch(/box-shadow:\s*var\(--shadow-md\);/);
    expect(rule(".layout-header-inner")).toMatch(
      /min-height:\s*var\(--header-compact-height\);/,
    );
    // The hedgehog has the thin bar's size (one token for both).
    expect(rule(".layout-logo-image")).toMatch(
      /width:\s*var\(--header-logo-icon-size\);/,
    );
    const buyer = readFileSync(
      decodeURIComponent(
        new URL("./BuyerHeader.module.css", import.meta.url).pathname,
      ),
      "utf8",
    );
    expect(buyer).toMatch(
      /--header-bar-logo-size:\s*var\(--header-logo-icon-size\);/,
    );
  });

  it("light menu text, gold active item, outlined gold «Вийти», gold focus ring", () => {
    expect(rule(".layout-nav a")).toMatch(/color:\s*var\(--color-on-header\);/);
    expect(rule('.layout-nav a[aria-current="page"]')).toMatch(
      /color:\s*var\(--color-gold\);[\s\S]*text-decoration-color:\s*var\(--color-gold\);/,
    );
    const logout = rule(".layout-nav .layout-logout");
    expect(logout).toMatch(/border-color:\s*var\(--color-gold\);/);
    expect(logout).toMatch(/background-color:\s*transparent;/);
    expect(logout).toMatch(/color:\s*var\(--color-gold\);/);
    expect(
      rule(
        ".layout-nav .layout-logout:hover:not(:disabled),\n.layout-nav .layout-logout:focus-visible:not(:disabled)",
      ),
    ).toMatch(/background-color:\s*var\(--color-gold-on-dark-hover\);/);
    expect(rule(".layout-header :focus-visible")).toMatch(
      /outline:\s*var\(--focus-ring-width\) solid var\(--color-gold\);/,
    );
  });

  it("uses only tokens: no raw colours in the bar's rules", () => {
    const start = css.indexOf("/* The brand cabinet's bar");
    const end = css.indexOf(
      "/* --bp-tablet: logo and navigation in one row. */",
    );
    expect(start).toBeGreaterThan(-1);
    expect(css.slice(start, end)).not.toMatch(/#[0-9a-f]{3,6}\b|rgb\(/i);
  });
});
