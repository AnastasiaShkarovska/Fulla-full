import { describe, expect, it } from "vitest";
import { toGenitiveUk } from "./genitiveUk";

describe("toGenitiveUk: «Гардероб <кого?>»", () => {
  it.each([
    // a consonant → + а
    ["Шопоголік", "Шопоголіка"],
    ["Їжак", "Їжака"],
    ["Сонік", "Соніка"],
    // й, ь → я
    ["Сергій", "Сергія"],
    ["Хмель", "Хмеля"],
    // о → а
    ["Петро", "Петра"],
    ["Колючко", "Колючка"],
    // а after г, к, х → и
    ["Ольга", "Ольги"],
    ["Мушка", "Мушки"],
    // а after ж, ч, ш, щ → і
    ["Маша", "Маші"],
    ["Груша", "Груші"],
    // а after other consonants → и
    ["Ганна", "Ганни"],
    ["Зірка", "Зірки"],
    // я → і; ія → ії
    ["Соня", "Соні"],
    ["Марія", "Марії"],
  ])("%s → %s", (name, genitive) => {
    expect(toGenitiveUk(name)).toBe(genitive);
  });

  it("only the last word changes, the others stay as typed", () => {
    expect(toGenitiveUk("Пан Колючко")).toBe("Пан Колючка");
    expect(toGenitiveUk("маленька Зірка")).toBe("маленька Зірки");
    expect(toGenitiveUk("Сон-Трава")).toBe("Сон-Трави");
  });

  it("the case of the letters is kept: an all-caps name gets an all-caps ending", () => {
    expect(toGenitiveUk("шопоголік")).toBe("шопоголіка");
    expect(toGenitiveUk("ШОПОГОЛІК")).toBe("ШОПОГОЛІКА");
    expect(toGenitiveUk("МАША")).toBe("МАШІ");
  });

  it.each([
    // Latin, digits, abbreviations
    "Bob",
    "R2D2",
    "FULLA",
    "Їжак 2",
    // one letter
    "Я",
    "Ж",
    // е, і, и, у, ю (and є, ї)
    "Ліле",
    "Сью",
    "Мері",
    "Тоні",
    "Ату",
    "Лиси",
    // an ending the rules do not cover
    "Ріо",
    "Ліа",
  ])("%s stays as it is", (name) => {
    expect(toGenitiveUk(name)).toBe(name);
  });
});
