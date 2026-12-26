import { renderToString } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { FeedCard } from "../../api/types";
import { eventsTexts as t } from "../../shared/messages";
import {
  EVENTS,
  eventOf,
  eventOutfits,
  eventSelection,
  eventSelections,
  filterSelection,
  fitsGroup,
  mixBrands,
} from "./eventRules";
import { cardShades, shadeOf } from "./eventShades";
import { EventsView } from "./EventsPage";
import { filterInUrl, toggleShade, withFilter } from "./filterParams";

// «Одяг на подію»: which things go into an event, and the page of the events.

let next = 0;
function card(
  name: string,
  category: string,
  more: Partial<FeedCard> = {},
): FeedCard {
  next += 1;
  return {
    id: `e${next}`,
    name,
    brandName: `Brand ${next % 3}`,
    priceUah: 1000 + next,
    photoUrl: `https://img.example/${next}.jpg`,
    productUrl: "https://b.example",
    brandStoreCities: [],
    category,
    gender: "WOMEN",
    ...more,
  } as FeedCard;
}
const color = (name: string) => ({ colors: [{ name, hex: null }] });
const DECEMBER = new Date(Date.UTC(2026, 11, 25));
const MARCH = new Date(Date.UTC(2027, 2, 10));
const wedding = eventOf("wedding")!;
const names = (cards: readonly FeedCard[], event = wedding) =>
  eventSelection(event, cards, DECEMBER)
    .cards.map((item) => item.name)
    .sort();

describe("the things of an event", () => {
  it("wedding: no white dress, no sporty suit; a white shirt stays", () => {
    const cards = [
      card("Сукня чорна", "dresses", color("чорний")),
      card("Сукня зелена", "dresses", color("зелений")),
      card("Сукня біла", "dresses", color("білий")),
      card("Костюм спортивний", "suits"),
      card("Сорочка біла", "shirts", color("білий")),
      card("Сорочка синя", "shirts", color("синій")),
    ];
    expect(names(cards)).toEqual([
      "Сорочка біла",
      "Сорочка синя",
      "Сукня зелена",
      "Сукня чорна",
    ]);
  });

  it("New Year's shine: by the words, never pyjamas; each thing only in one row", () => {
    const cards = [
      card("Сукня з паєтками", "dresses"),
      card("Топ атласний", "tops"),
      card("Піжама атласна", "home"),
      card("Сукня чорна", "dresses"),
      card("Сукня синя", "dresses"),
    ];
    const { groups } = eventSelection(eventOf("newYear")!, cards, DECEMBER);
    expect(groups.map((group) => [group.key, group.cards.length])).toEqual([
      ["shine", 2],
      ["dresses", 2],
    ]);
  });

  it("a word is a beginning of a word: no zip in the shine, no flaps at the beach", () => {
    const fits = (
      event: string,
      group: string,
      name: string,
      category: string,
    ) =>
      fitsGroup(
        card(name, category),
        eventOf(event)!.groups.find((item) => item.key === group)!,
      );
    expect(fits("newYear", "shine", "Топ з блискітками", "tops")).toBe(true);
    expect(fits("newYear", "shine", "Кофта на блискавці", "knitwear")).toBe(
      false,
    );
    expect(fits("vacation", "linen", "Панама біла", "other")).toBe(true);
    expect(fits("vacation", "linen", "Жакет з клапанами", "jackets")).toBe(
      false,
    );
    expect(fits("vacation", "linen", "Дитяча сукня з мусліну", "dresses")).toBe(
      false,
    );
    expect(fits("wedding", "dresses", "Молочна сукня", "dresses")).toBe(false);
    expect(fits("wedding", "dresses", "Icon Bride Dress", "dresses")).toBe(
      false,
    );
    expect(fits("birthday", "dresses", "Сукня вʼязана", "dresses")).toBe(false);
  });

  it("only the chosen section, one colour of a model, no row of one thing", () => {
    const cards = [
      card("Сукня а", "dresses", { modelKey: "m" }),
      card("Сукня б", "dresses", { modelKey: "m" }),
      card("Сукня в", "dresses"),
      card("Сорочка", "shirts", { gender: "MEN" }),
      card("Жакет", "jackets"),
    ];
    const women = eventSelection(wedding, cards, DECEMBER, "women");
    expect(women.groups.map((group) => group.key)).toEqual(["dresses"]);
    expect(women.cards).toHaveLength(2);
  });

  it("the brands are mixed", () => {
    const of = (brandName: string) => ({ brandName });
    expect(
      mixBrands([of("A"), of("A"), of("B"), of("A"), of("C")]).map(
        (item) => item.brandName,
      ),
    ).toEqual(["A", "B", "C", "A", "A"]);
  });

  it("the outfits: complete, and no thing twice", () => {
    const cards = [
      ...Array.from({ length: 3 }, (_, i) => card(`Сукня ${i}`, "dresses")),
      ...Array.from({ length: 3 }, (_, i) => card(`Жакет ${i}`, "jackets")),
    ];
    const outfits = eventOutfits(eventSelection(wedding, cards, DECEMBER));
    expect(outfits.length).toBeGreaterThan(1);
    const ids = outfits.flat().map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const outfit of outfits)
      expect(outfit.map((item) => item.category)).toEqual([
        "dresses",
        "jackets",
      ]);
  });
});

describe("the wedding's palette and menswear", () => {
  it("a shade: the narrower word wins; from the name when there are no colours", () => {
    expect(shadeOf("темно-синій")).toBe("navy");
    expect(shadeOf("Синій")).toBe("blue");
    expect(shadeOf("темно-зелений")).toBe("emerald");
    expect(shadeOf("білий")).toBe("white");
    expect(shadeOf("комбінований")).toBeNull();
    expect(cardShades({ name: "Жакет у винному відтінку" })).toEqual([
      "burgundy",
    ]);
    expect(
      cardShades({ name: "Чорна сукня", ...color("хакі") } as FeedCard),
    ).toEqual(["khaki"]);
  });

  const men = { gender: "MEN" as const };
  const cards = [
    card("Сукня а", "dresses", color("оливковий")),
    card("Сукня б", "dresses", color("чорний")),
    card("Костюм а", "suits", color("м'ятний")),
    card("Костюм б", "suits", color("чорний")),
    card("Вишиванка чоловіча", "other", { ...men, ...color("білий") }),
    card("Сорочка чоловіча", "shirts", { ...men, ...color("хакі") }),
    card("Чоловічі штани чорні", "trousers", { ...men, ...color("чорний") }),
    card("Чоловічі штани сірі", "trousers", { ...men, ...color("сірий") }),
    card("Чоловічі джинси", "trousers", { ...men, ...color("синій") }),
  ];
  const all = eventSelection(wedding, cards, DECEMBER);
  const found = (query: string) =>
    filterSelection(all, filterInUrl(new URLSearchParams(query), all).filter)
      .cards.map((item) => item.name)
      .sort();

  it("men's things have their own rows, a vyshyvanka too; no jeans", () => {
    expect(all.groups.map((group) => [group.key, group.cards.length])).toEqual([
      ["dresses", 2],
      ["suits", 2],
      ["menShirts", 2],
      ["menTrousers", 2],
    ]);
  });

  it("a family finds all its shades, a shade only itself, together with the kind", () => {
    expect(found("palette=green")).toEqual([
      "Костюм а",
      "Сорочка чоловіча",
      "Сукня а",
    ]);
    expect(found("palette=green&shade=olive")).toEqual(["Сукня а"]);
    expect(found("palette=green&what=suits")).toEqual(["Костюм а"]);
    // A shade of another family and an unknown row are ignored.
    expect(found("palette=green&shade=black&what=shorts")).toHaveLength(3);
    expect(found("palette=violet")).toEqual([]);
  });

  it("an outfit starts from the chosen shade, its pair may be of any", () => {
    const jacket = card("Жакет чорний", "jackets", color("чорний"));
    const jacket2 = card("Жакет сірий", "jackets", color("сірий"));
    const more = eventSelection(wedding, [...cards, jacket, jacket2], DECEMBER);
    const olive = filterSelection(more, { group: null, shades: ["olive"] });
    expect(eventOutfits(olive)).toEqual([]);
    const [outfit] = eventOutfits(olive, more.cards);
    expect(outfit!.map((item) => item.category)).toEqual([
      "dresses",
      "jackets",
    ]);
    expect(outfit![0]!.name).toBe("Сукня а");
  });

  it("the shades go one by one and come back; the last one closes the family", () => {
    const shown = ["powder", "pink", "fuchsia"] as const;
    expect(toggleShade("pink", shown, [])).toEqual({
      shades: ["powder", "fuchsia"],
    });
    expect(toggleShade("powder", shown, ["powder", "fuchsia"])).toEqual({
      shades: ["fuchsia"],
    });
    expect(toggleShade("pink", shown, ["fuchsia"])).toEqual({
      shades: ["pink", "fuchsia"],
    });
    expect(toggleShade("powder", shown, ["pink", "fuchsia"])).toEqual({
      shades: [],
    });
    expect(toggleShade("fuchsia", shown, ["fuchsia"])).toEqual({
      family: null,
      shades: [],
    });
  });

  it("the choice is in the URL and leaves the section there", () => {
    const url = withFilter(new URLSearchParams("gender=men&what=suits"), {
      group: null,
      family: "green",
      shades: ["olive", "mint"],
    });
    expect(url.toString()).toBe(
      "gender=men&palette=green&shade=olive&shade=mint",
    );
  });
});

describe("/events", () => {
  const cards = [
    ...Array.from({ length: 4 }, (_, i) => card(`Сукня ${i}`, "dresses")),
    ...Array.from({ length: 4 }, (_, i) => card(`Худі ${i}`, "knitwear")),
  ];

  it("the event that is close comes first; without things it is not shown", () => {
    const keys = (date: Date) =>
      eventSelections(cards, date).map((item) => item.event.key);
    expect(keys(DECEMBER)[0]).toBe("newYear");
    expect(keys(MARCH)[0]).toBe("wedding");
    expect(keys(DECEMBER)).not.toContain("interview");
  });

  it("every event has its texts and links to its page", () => {
    const html = renderToString(
      <MemoryRouter>
        <EventsView
          status="success"
          selections={eventSelections(cards, DECEMBER)}
          onRetry={() => undefined}
        />
      </MemoryRouter>,
    );
    for (const { event } of eventSelections(cards, DECEMBER)) {
      expect(html).toContain(`href="/events/${event.key}"`);
      expect(html).toContain(t.events[event.key].name);
    }
    for (const event of EVENTS)
      for (const group of event.groups)
        expect(t.groups[group.key]).toBeTruthy();
  });

  it("nothing in the catalogue: the empty state", () => {
    const html = renderToString(
      <MemoryRouter>
        <EventsView
          status="success"
          selections={[]}
          onRetry={() => undefined}
        />
      </MemoryRouter>,
    );
    expect(html).toContain(t.empty);
  });
});
