import { describe, expect, it } from "vitest";
import examples from "./genders.examples.json";
import {
  guessGender,
  inSection,
  readSectionChoice,
  rememberedSection,
  saveSectionChoice,
  sectionCategories,
  sectionInUrl,
  SECTION_STORAGE_KEY,
  withSection,
} from "./genders";
import { memoryStorage } from "./testStorage";

describe("guessGender: the same name rules as the server (genders.examples.json)", () => {
  it.each(examples.names)("$name → $gender", ({ name, gender }) => {
    expect(guessGender(name)).toBe(gender);
  });
});

describe("guessGender with the category, like the server", () => {
  it("a dress or skirt whose name says nothing is women's", () => {
    expect(guessGender("Модель Ліна", "dresses")).toBe("WOMEN");
    expect(guessGender("Модель 7", "skirts")).toBe("WOMEN");
    expect(guessGender("Чоловіча модель", "skirts")).toBe("MEN");
    expect(guessGender("Модель 7", "shirts")).toBe("UNISEX");
  });
});

describe("sections", () => {
  const dress = { gender: "WOMEN" as const, category: "dresses" as const };
  const shirt = { gender: "MEN" as const, category: "shirts" as const };
  const hoodie = { gender: "UNISEX" as const, category: "knitwear" as const };
  // Saved before genders existed: no gender = unisex.
  const old: { gender?: "WOMEN" | "MEN" | "UNISEX"; category: "tops" } = {
    category: "tops",
  };

  it("a section has its own gender and unisex; no section has everything", () => {
    expect([dress, shirt, hoodie, old].map((c) => inSection(c, "men"))).toEqual(
      [false, true, true, true],
    );
    expect(
      [dress, shirt, hoodie, old].map((c) => inSection(c, "women")),
    ).toEqual([true, false, true, true]);
    expect([dress, shirt, hoodie].every((c) => inSection(c, null))).toBe(true);
  });

  it("switching the section changes the list of categories", () => {
    const items = [dress, shirt, hoodie];
    expect(sectionCategories(items, "women")).toEqual(["knitwear", "dresses"]);
    expect(sectionCategories(items, "men")).toEqual(["shirts", "knitwear"]);
    expect(sectionCategories(items, null)).toEqual([
      "shirts",
      "knitwear",
      "dresses",
    ]);
  });

  it("?gender= is read strictly and a new section drops the chosen categories", () => {
    expect(sectionInUrl(new URLSearchParams("gender=men"))).toBe("men");
    expect(sectionInUrl(new URLSearchParams("gender=Women"))).toBe("women");
    expect(sectionInUrl(new URLSearchParams("gender=unisex"))).toBeNull();
    expect(sectionInUrl(new URLSearchParams(""))).toBeNull();

    const params = new URLSearchParams(
      "gender=women&category=dresses&maxPrice=2000",
    );
    expect(withSection(params, "women").toString()).toBe(
      "category=dresses&maxPrice=2000&gender=women",
    );
    expect(withSection(params, "men").toString()).toBe(
      "maxPrice=2000&gender=men",
    );
    expect(withSection(params, null).toString()).toBe("maxPrice=2000");
  });

  it("the choice is remembered in this browser; «Все» opens every card", () => {
    const storage = memoryStorage();
    expect(readSectionChoice(storage)).toBeNull();
    saveSectionChoice("men", storage);
    expect(storage.getItem(SECTION_STORAGE_KEY)).toBe("men");
    expect(readSectionChoice(storage)).toBe("men");
    expect(rememberedSection(readSectionChoice(storage))).toBe("men");
    saveSectionChoice("all", storage);
    expect(rememberedSection(readSectionChoice(storage))).toBeNull();
    storage.setItem(SECTION_STORAGE_KEY, "kids");
    expect(readSectionChoice(storage)).toBeNull();
  });
});
