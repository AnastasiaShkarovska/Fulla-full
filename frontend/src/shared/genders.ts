/**
 * «Жіноче» / «Чоловіче»: the two sections of the catalogue and the feed. A section shows only
 * the cards of that gender: unisex cards are in neither, only where no section is chosen
 * («Усі товари», «Новинки», brand pages, the feed without a section). The chosen section is in the URL (?gender=women),
 * and the buyer's last choice is remembered in this browser (fulla.gender.v1) — for guests and
 * signed-in buyers alike: the server keeps nothing about a buyer's taste (CLAUDE.md §6.13).
 */
import { useSyncExternalStore } from "react";
import type { ProductCategory, ProductGender } from "../api/types";
import { categoriesWithProducts } from "./categories";
import { CATEGORY_PARAM, GENDER_PARAM } from "./filterLinks";
import {
  browserStorage,
  safeGet,
  safeSet,
  type KeyValueStorage,
} from "./storage";

export type Section = "women" | "men";
/** What the buyer chose: a section, or «Все» (every card, the step is not offered again). */
export type SectionChoice = Section | "all";

export const SECTIONS: readonly Section[] = ["women", "men"];

/** «Для кого» in the cabinet card form, in display order. */
export const GENDER_KEYS = [
  "WOMEN",
  "MEN",
  "UNISEX",
] as const satisfies readonly ProductGender[];

/** The card's gender; a card without one (saved before genders) is unisex. */
export function genderOf(card: { gender?: ProductGender }): ProductGender {
  return card.gender ?? "UNISEX";
}

/** A card is in a section only when it is of that gender (never unisex); no section = every card. */
export function inSection(
  card: { gender?: ProductGender },
  section: Section | null | undefined,
): boolean {
  if (section === null || section === undefined) return true;
  return genderOf(card) === (section === "women" ? "WOMEN" : "MEN");
}

export function isSection(value: string | null | undefined): value is Section {
  return value === "women" || value === "men";
}

/** ?gender= of the URL: «women» or «men»; anything else (or nothing) = no section. */
export function sectionInUrl(params: URLSearchParams): Section | null {
  const value = params.get(GENDER_PARAM)?.trim().toLowerCase() ?? null;
  return isSection(value) ? value : null;
}

/**
 * `params` in another section (null = all cards). The chosen categories go: the other section
 * may have none of them, and its list of categories is a different one.
 */
export function withSection(
  params: URLSearchParams,
  section: Section | null,
): URLSearchParams {
  const next = new URLSearchParams(params);
  const before = sectionInUrl(params);
  next.delete(GENDER_PARAM);
  if (before !== section) next.delete(CATEGORY_PARAM);
  if (section !== null) next.set(GENDER_PARAM, section);
  return next;
}

/** The categories that have cards in the section (all cards without one), in the fixed order. */
export function sectionCategories(
  items: readonly { category?: ProductCategory; gender?: ProductGender }[],
  section: Section | null,
): ProductCategory[] {
  return categoriesWithProducts(
    items.filter((item) => inSection(item, section)),
  );
}

/* ---------- Remembered in this browser ---------- */

export const SECTION_STORAGE_KEY = "fulla.gender.v1";

const listeners = new Set<() => void>();

function parseChoice(raw: string | null): SectionChoice | null {
  return raw === "women" || raw === "men" || raw === "all" ? raw : null;
}

/** The last choice; null = never chosen (then the catalogue offers to choose). */
export function readSectionChoice(
  storage: KeyValueStorage | undefined = browserStorage(),
): SectionChoice | null {
  return parseChoice(safeGet(storage, SECTION_STORAGE_KEY));
}

export function saveSectionChoice(
  choice: SectionChoice,
  storage: KeyValueStorage | undefined = browserStorage(),
): void {
  safeSet(storage, SECTION_STORAGE_KEY, choice);
  listeners.forEach((listener) => listener());
}

/** The remembered choice, shared by the catalogue, the header menu and the feed. */
export function useSectionChoice(): SectionChoice | null {
  const raw = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === SECTION_STORAGE_KEY) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    () => readSectionChoice() ?? "",
    () => "",
  );
  return parseChoice(raw);
}

/**
 * The section a page without ?gender= should open in: the remembered one, or null (all cards;
 * also after «Все»).
 */
export function rememberedSection(
  choice: SectionChoice | null,
): Section | null {
  return choice === "women" || choice === "men" ? choice : null;
}

/* ---------- The name rules of the backend's GenderClassifier ---------- */

/*
 * Copied pattern by pattern, only to preselect «Для кого» in the cabinet form; the server
 * decides for imported cards. Both sides are tested with shared/genders.examples.json.
 */
const WORD = "[\\p{L}\\p{N}\\p{M}_]";
const START = `(?<!${WORD})`;
const WOMEN = new RegExp(
  `жіноч|${START}жінк|${START}жінок|${START}женск|${START}женщин|${START}для\\s+неї(?!${WORD})|zhinoch|zhinok|zhinky|zhensk` +
    "|(?<![a-z])wom[ae]n(?:s|'s)?(?![a-z])|(?<![a-z])ladies(?![a-z])|(?<![a-z])female(?![a-z])",
  "iu",
);
const MEN = new RegExp(
  `${START}чолов|${START}мужск|${START}мужчин|${START}для\\s+нього(?!${WORD})|cholovi|cholovy|muzhsk|muzhchin` +
    "|(?<![a-z])m[ae]n(?:s|'s)?(?![a-z])|(?<![a-z])male(?![a-z])",
  "iu",
);
const UNISEX = /унісекс|унисекс|unisex/iu;
const WOMEN_ONLY = new RegExp(
  `${START}сукн|${START}сукен|${START}сукон|${START}платт|${START}платье|${START}спідниц|${START}юбк` +
    `|${START}бюстгальтер|${START}ліфчик|${START}купальник|${START}бікіні|${START}бикини` +
    "|(?<![a-z])dress(?:es)?(?![a-z])|(?<![a-z])skirts?(?![a-z])|(?<![a-z])bras?(?![a-z])" +
    "|(?<![a-z])bikini(?![a-z])|kupalnyk" +
    "|sukni|sukny|spidnyc",
  "iu",
);

/**
 * Who a product name says the card is for, like GenderClassifier on the server; a card in
 * dresses or skirts whose name says nothing is women's.
 */
export function guessGender(
  name: string,
  category?: ProductCategory,
): ProductGender {
  const text = name.toLocaleLowerCase("uk").replaceAll("ё", "е");
  if (UNISEX.test(text)) return "UNISEX";
  const women = WOMEN.test(text);
  const men = MEN.test(text);
  if (women && men) return "UNISEX";
  if (women) return "WOMEN";
  if (men) return "MEN";
  if (WOMEN_ONLY.test(text)) return "WOMEN";
  return category === "dresses" || category === "skirts" ? "WOMEN" : "UNISEX";
}
