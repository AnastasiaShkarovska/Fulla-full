import { describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { FeedCard, FeedResponse } from "../../api/types";
import { feedQueryKey } from "../../shared/feedQuery";
import { feedTexts as t } from "../../shared/messages.uk";
import { FeedPage } from "./FeedPage";

const card = (id: string): FeedCard => ({
  id,
  name: `Сукня ${id}`,
  brandName: "Бренд",
  priceUah: 1000,
  photoUrl: "https://img.example/x.jpg",
  productUrl: "https://brand.example/x",
});

function renderFeed(data: FeedResponse, url = "/feed") {
  const client = new QueryClient();
  client.setQueryData(feedQueryKey, data);
  return renderToString(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[url]}>
        <FeedPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("the swipe feed while its pages arrive (shared/feedQuery.ts)", () => {
  it("swipes the first page at once, before the rest is in", () => {
    const html = renderFeed({
      items: [card("a")],
      total: 2741,
      complete: false,
    });

    expect(html).toContain("Сукня a");
    expect(html).not.toContain(`>${t.loading}<`);
  });

  it("with no card to show yet but more pages coming, waits instead of an end state", () => {
    // The loaded dress is not a pair of shorts: no card passes the filter so far.
    const dress: FeedCard = { ...card("a"), category: "dresses" };
    const loading = renderFeed(
      { items: [dress], total: 2741, complete: false },
      "/feed?category=shorts",
    );
    const done = renderFeed(
      { items: [dress], total: 1, complete: true },
      "/feed?category=shorts",
    );

    expect(loading).toContain(`>${t.loading}<`);
    expect(done).not.toContain(`>${t.loading}<`);
    expect(done).toContain(t.filtersEmpty);
  });
});
