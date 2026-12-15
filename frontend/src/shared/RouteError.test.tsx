import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createStaticHandler,
  createStaticRouter,
  StaticRouterProvider,
  type RouteObject,
} from "react-router";
import { routes } from "../routes";
import { errorDetails } from "./RouteError";

/** The app's routes, with the page at `path` throwing when it is opened. */
function withThrowingPage(list: RouteObject[], path: string): RouteObject[] {
  return list.map((route) => {
    if (route.path === path) {
      return {
        ...route,
        loader: () => {
          throw new Error("boom");
        },
      } as RouteObject;
    }
    return route.children
      ? ({
          ...route,
          children: withThrowingPage(route.children, path),
        } as RouteObject)
      : route;
  });
}

/** Renders the real route tree at `url` on the server (no DOM in the tests). */
async function renderAt(path: string): Promise<string> {
  const handler = createStaticHandler(withThrowingPage(routes, path));
  const context = await handler.query(new Request(`http://localhost${path}`));
  if (context instanceof Response) throw new Error("unexpected redirect");
  const router = createStaticRouter(handler.dataRoutes, context);
  return renderToString(
    <QueryClientProvider client={new QueryClient()}>
      <StaticRouterProvider router={router} context={context} hydrate={false} />
    </QueryClientProvider>,
  );
}

describe("errorElement: a broken page shows the hedgehog's full-screen error", () => {
  it("a buyer page that throws: «Ой, їжачок заплутався в нитках» and «Спробувати ще»", async () => {
    const html = await renderAt("/favorites");
    expect(html).toMatch(/role="alertdialog" aria-modal="true"/);
    expect(html).toContain("Ой, їжачок заплутався в нитках");
    expect(html).toMatch(/<button[^>]*>Спробувати ще<\/button>/);
  });

  it("a cabinet page that throws: the same screen", async () => {
    const html = await renderAt("/brand");
    expect(html).toContain("Ой, їжачок заплутався в нитках");
  });
});

describe("errorDetails", () => {
  it("errorDetails is null outside development", () => {
    expect(errorDetails(new Error("boom"), false)).toBeNull();
    expect(errorDetails(new Error("boom"), true)).toContain("boom");
    expect(errorDetails({ status: 404, statusText: "Not Found" }, true)).toBe(
      "404 Not Found",
    );
  });
});
