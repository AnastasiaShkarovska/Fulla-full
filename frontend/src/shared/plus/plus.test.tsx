import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../api/client";
import type { FeedCard, SubscriptionStatus } from "../../api/types";
import { buyerMeQueryKey } from "../buyerSession";
import { messages, plusTexts as t } from "../messages";
import { OpenProductCard } from "../ProductCard/ProductCard";
import { sessionQueryKey } from "../session";
import {
  photoFileProblem,
  photoForm,
  requestTryOn,
  subscriptionQueryKey,
  tryOnAction,
  tryOnPhotoUrl,
  TRY_ON_PHOTO_MAX_BYTES,
} from "./plusApi";
import { TryOnButtonView, TryOnDialogView } from "./TryOn";
import { createTryOnResults, showThing } from "./tryOnResults";
import {
  tryOnCaption,
  tryOnErrorMessage,
  tryOnErrorState,
  tryOnMode,
} from "./tryOnState";

// FULLA+ and the virtual try-on (ADR-0030) on the client: who sees «Приміряти», the checks
// before an upload, the «Примірка» window and its errors.

const card: FeedCard = {
  id: "p1",
  name: "Сукня льняна",
  brandName: "Lileya",
  priceUah: 2400,
  photoUrl: "https://img.example/p1.jpg",
  productUrl: "https://lileya.example/dress",
};

const status = (
  patch: Partial<SubscriptionStatus> = {},
): SubscriptionStatus => ({
  active: true,
  demo: true,
  startedAt: "2026-12-10T10:00:00Z",
  tryOnPhotoUploadedAt: "2026-12-10T11:00:00Z",
  ...patch,
});

afterEach(() => vi.unstubAllGlobals());

describe("«Приміряти»: only with FULLA+ and a photo; otherwise the way to /plus", () => {
  it("decides by the session, the subscription and the photo", () => {
    const base = { isPending: false, isLoggedIn: true };
    expect(tryOnAction({ ...base, isPending: true, status: null })).toBe(
      "hidden",
    );
    expect(tryOnAction({ ...base, isLoggedIn: false, status: null })).toBe(
      "plus",
    );
    expect(tryOnAction({ ...base, status: status({ active: false }) })).toBe(
      "plus",
    );
    expect(
      tryOnAction({ ...base, status: status({ tryOnPhotoUploadedAt: null }) }),
    ).toBe("hidden");
    expect(tryOnAction({ ...base, status: status() })).toBe("open");
  });

  it("the button never starts a swipe and shows «FULLA+» when it leads to /plus", () => {
    const view = (action: "hidden" | "plus" | "open") =>
      renderToString(
        <TryOnButtonView action={action} name="Сукня" onPress={() => {}} />,
      );
    expect(view("hidden")).toBe("");
    expect(view("open")).toMatch(
      /<button[^>]*data-try-on="open"[^>]*data-no-swipe=""[^>]*aria-label="Приміряти: Сукня"/,
    );
    expect(view("open")).not.toContain(t.name);
    expect(view("plus")).toContain(">FULLA+</span>");
  });

  function openCard(session: "guest" | "buyer", plus?: SubscriptionStatus) {
    const client = new QueryClient();
    client.setQueryData(sessionQueryKey, {
      accountType: session === "guest" ? null : "BUYER",
      email: null,
    });
    if (session === "buyer") {
      client.setQueryData(buyerMeQueryKey, {
        id: "b1",
        name: "Софія",
        email: "s@example.com",
        phone: null,
      });
    }
    if (plus) client.setQueryData(subscriptionQueryKey, plus);
    return renderToString(
      <QueryClientProvider client={client}>
        <MemoryRouter>
          <OpenProductCard card={card} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  }

  it("on the open card: a guest is led to /plus, a buyer with a photo can try on", () => {
    expect(openCard("guest")).toContain('data-try-on="plus"');
    expect(openCard("buyer", status({ active: false }))).toContain(
      'data-try-on="plus"',
    );
    expect(openCard("buyer", status())).toContain('data-try-on="open"');
    expect(
      openCard("buyer", status({ tryOnPhotoUploadedAt: null })),
    ).not.toContain("data-try-on");
    // Above «ПЕРЕВЕРНУТИ».
    const html = openCard("buyer", status());
    expect(html.indexOf("data-try-on")).toBeLessThan(
      html.indexOf('data-side="front"'),
    );
  });
});

describe("the photo before the upload", () => {
  it("only JPG, PNG, WEBP up to 5 MB", () => {
    expect(photoFileProblem({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(photoFileProblem({ type: "image/webp", size: 1000 })).toBeNull();
    expect(
      photoFileProblem({ type: "image/png", size: TRY_ON_PHOTO_MAX_BYTES }),
    ).toBeNull();
    expect(
      photoFileProblem({ type: "image/png", size: TRY_ON_PHOTO_MAX_BYTES + 1 }),
    ).toBe("tooBig");
    expect(photoFileProblem({ type: "image/svg+xml", size: 10 })).toBe(
      "wrongType",
    );
    expect(photoFileProblem({ type: "image/gif", size: 10 })).toBe("wrongType");
  });

  it("the consent travels with the file", () => {
    const form = photoForm(new Blob(["x"]), true);
    expect(form.get("consent")).toBe("true");
    expect(form.get("file")).toBeInstanceOf(Blob);
    expect(photoForm(new Blob(["x"]), false).get("consent")).toBe("false");
  });

  it("the private photo is read from /api/me (the session), never from /api/images", () => {
    expect(tryOnPhotoUrl("2026-12-10T11:00:00Z")).toBe(
      "/api/me/try-on-photo?v=2026-12-10T11%3A00%3A00Z",
    );
  });
});

describe("«Примірка»", () => {
  const dialog = (state: Parameters<typeof TryOnDialogView>[0]["state"]) =>
    renderToString(
      <TryOnDialogView
        titleId="try-on"
        productName="Сукня"
        productPhotoUrl={card.photoUrl}
        photoUrl="/api/me/try-on-photo?v=1"
        state={state}
        onClose={() => {}}
        onRetry={() => {}}
      />,
    );

  it("the hedgehog title, only the product's photo (not the buyer's), folded tips and the wait", () => {
    const html = dialog({ kind: "loading" });
    expect(html).toMatch(/<h2[^>]*><img[^>]*>Приміряй річ на собі<\/h2>/);
    expect(html).not.toContain('src="/api/me/try-on-photo?v=1"');
    expect(html).toContain(`src="${card.photoUrl}"`);
    expect(html).toMatch(
      /role="status"[^>]*>.*Приміряємо… це може зайняти до хвилини/,
    );
    // The tips are folded (<details> without «open»), the summary invites a click.
    expect(html).toMatch(
      /<details class="[^"]*"><summary[^>]*>✨ 3 секрети ідеальної примірки<\/summary>/,
    );
    for (const tip of t.tips) expect(html).toContain(tip);
  });

  it("the picture with «Демо-примірка» only from the demo", () => {
    const html = dialog({ kind: "done", url: "blob:x", mode: "demo" });
    expect(html).toContain('src="blob:x"');
    expect(html).toContain("Демо-примірка");
    expect(html).not.toContain(t.tryOnAgain);
    // A real model: no «Демо-примірка», no retry.
    const real = dialog({ kind: "done", url: "blob:x", mode: "external" });
    expect(real).toContain('src="blob:x"');
    expect(real).not.toContain("Демо-примірка");
    expect(real).not.toContain(t.tryOnAgain);
    expect(
      tryOnCaption({ kind: "done", url: "blob:x", mode: "external" }),
    ).toBe(null);
  });

  it("a busy service: the demo stands in, a clear note and «Спробувати ще раз»", () => {
    const html = dialog({ kind: "done", url: "blob:x", mode: "fallback" });
    expect(html).toContain('src="blob:x"');
    expect(html).toMatch(
      /role="alert"[^>]*>Сервіс примірки зараз перевантажений/,
    );
    expect(html).toContain(t.tryOnAgain);
  });

  it("X-Try-On-Mode → the mode; unknown is the demo", () => {
    expect(tryOnMode("external")).toBe("external");
    expect(tryOnMode("fallback")).toBe("fallback");
    expect(tryOnMode("demo")).toBe("demo");
    expect(tryOnMode(null)).toBe("demo");
    expect(tryOnMode("other")).toBe("demo");
  });

  it("a clear error and «Спробувати ще раз»", () => {
    const html = dialog(tryOnErrorState(new ApiError(502, "TRY_ON_FAILED")));
    expect(html).toContain('role="alert"');
    expect(html).toContain("Не вдалося приміряти. Спробуйте ще раз");
    expect(html).toContain(t.tryOnAgain);
    expect(tryOnErrorMessage(new ApiError(409, "SUBSCRIPTION_REQUIRED"))).toBe(
      messages.SUBSCRIPTION_REQUIRED,
    );
    expect(tryOnErrorMessage(new ApiError(503, "SERVICE_UNAVAILABLE"))).toBe(
      messages.TRY_ON_FAILED,
    );
    expect(tryOnErrorMessage(new TypeError("network"))).toBe(
      messages.TRY_ON_FAILED,
    );
  });

  it("a kind of clothing no model handles: the clear note, no false picture, no retry", () => {
    const state = tryOnErrorState(
      new ApiError(409, "TRY_ON_GARMENT_UNSUPPORTED"),
    );
    expect(state).toEqual({
      kind: "error",
      message: "Примірка для цього типу одягу поки недоступна",
      canRetry: false,
    });
    const html = dialog(state);
    expect(html).toMatch(
      /role="alert"[^>]*>Примірка для цього типу одягу поки недоступна/,
    );
    expect(html).not.toContain(t.tryOnAgain);
    expect(html).not.toContain('src="blob:');
    // A busy or broken service may work next time: retry stays.
    expect(tryOnErrorState(new TypeError("network"))).toMatchObject({
      canRetry: true,
    });
  });

  it("«Доповни образ»: two figures one under the other, the main one first", () => {
    const html = renderToString(
      <TryOnDialogView
        titleId="try-on"
        productName="Сукня"
        productPhotoUrl={card.photoUrl}
        photoUrl="/api/me/try-on-photo?v=1"
        state={{ kind: "done", url: "blob:both", mode: "external" }}
        onClose={() => {}}
        onRetry={() => {}}
        addOn={{ name: "Жакет", photoUrl: "https://img.example/jacket.jpg" }}
        onRemoveAddOn={() => {}}
      />,
    );
    const figures = html.match(/data-thing="(main|addon)"/g);
    expect(figures).toEqual(['data-thing="main"', 'data-thing="addon"']);
    expect(html).toContain("1 · основна");
    expect(html).toContain("2 · доповнення");
    expect(html).toContain('aria-label="Прибрати доповнення"');
    // The picture on the right shows both; the tips stay under the figures.
    expect(html).toContain('alt="Примірка: Сукня + Жакет"');
    expect(html.indexOf("3 секрети ідеальної примірки")).toBeGreaterThan(
      html.indexOf('data-thing="addon"'),
    );
    // Without an addon: one figure and no badge.
    const one = dialog({ kind: "loading" });
    expect(one.match(/data-thing=/g)).toHaveLength(1);
    expect(one).not.toContain("1 · основна");
    expect(one).not.toContain("Прибрати доповнення");
  });

  it("«×» brings back the first thing alone: its picture from the cache, no request", async () => {
    const request = vi.fn(async (productId: string) => ({
      blob: new Blob([productId]),
      mode: "external" as string | null,
    }));
    const results = createTryOnResults(request, {
      create: (blob) => `blob:${blob.size}`,
      revoke: () => {},
    });
    await results.load("dress");
    await results.load("jacket", "dress");
    expect(request).toHaveBeenLastCalledWith(
      "jacket",
      expect.anything(),
      "dress",
    );
    expect(showThing(results, "dress")).toMatchObject({
      needsRequest: false,
      state: { kind: "done" },
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("«Приміряти» stays on a card of any kind: the state is shown in the window", () => {
    // The button depends on FULLA+ and the photo only, never on the product's category.
    expect(
      renderToString(
        <TryOnButtonView action="open" name="Костюм" onPress={() => {}} />,
      ),
    ).toContain(t.tryOn);
  });

  it("POST /api/try-on with the CSRF header; an error is the API's code", async () => {
    vi.stubGlobal("document", { cookie: "XSRF-TOKEN=t1" });
    vi.stubGlobal("location", {
      pathname: "/feed",
      search: "",
      assign: vi.fn(),
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(new Uint8Array([137, 80, 78, 71]), {
            status: 200,
            headers: { "Content-Type": "image/png", "X-Try-On-Mode": "demo" },
          }),
        ),
      ),
    );
    const result = await requestTryOn("p1");
    expect(result.mode).toBe("demo");
    expect(result.blob.size).toBe(4);
    const [path, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(path).toBe("/api/try-on");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe('{"productId":"p1"}');
    expect((init?.headers as Record<string, string>)["X-XSRF-TOKEN"]).toBe(
      "t1",
    );

    // «Доповни образ»: the addon with the first thing as baseProductId.
    await requestTryOn("p2", undefined, "p1");
    expect(vi.mocked(fetch).mock.calls[1]![1]?.body).toBe(
      '{"productId":"p2","baseProductId":"p1"}',
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: "TRY_ON_PHOTO_REQUIRED", message: "x" },
            }),
            { status: 409, headers: { "Content-Type": "application/json" } },
          ),
        ),
      ),
    );
    await expect(requestTryOn("p1")).rejects.toMatchObject({
      status: 409,
      code: "TRY_ON_PHOTO_REQUIRED",
    });
  });

  it("no session: the buyer goes to /login", async () => {
    const assign = vi.fn();
    vi.stubGlobal("document", { cookie: "" });
    vi.stubGlobal("location", { pathname: "/feed", search: "", assign });
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              error: { code: "UNAUTHENTICATED", message: "x" },
            }),
            { status: 401 },
          ),
        ),
      ),
    );
    await expect(requestTryOn("p1")).rejects.toBeInstanceOf(ApiError);
    expect(assign).toHaveBeenCalledWith("/login");
  });
});
