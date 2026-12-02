/**
 * The fixed list of clothing categories (ADR-0019), the same as the backend's ProductCategory,
 * in display order. Used by the catalogue filter («Категорія одягу») and the cabinet card form.
 * The Ukrainian names live in messages.uk.ts (categoryLabels).
 */
import type { ProductCategory } from "../api/types";

export const CATEGORY_KEYS = [
  "tops",
  "shirts",
  "knitwear",
  "dresses",
  "skirts",
  "trousers",
  "shorts",
  "jackets",
  "outerwear",
  "suits",
  "jumpsuits",
  "home",
  "other",
] as const satisfies readonly ProductCategory[];

const KEYS: ReadonlySet<string> = new Set(CATEGORY_KEYS);

export function isCategory(value: string): value is ProductCategory {
  return KEYS.has(value);
}

/**
 * The categories that have products in `items`, in the fixed order (the header's «Одяг» menu
 * shows only these).
 */
export function categoriesWithProducts(
  items: readonly { category?: ProductCategory }[],
): ProductCategory[] {
  const present = new Set(items.map((item) => item.category ?? "other"));
  return CATEGORY_KEYS.filter((key) => present.has(key));
}

/** The category of a card; a card without one (saved before ADR-0019) is "other". */
export function categoryOf(card: {
  category?: ProductCategory;
}): ProductCategory {
  return card.category ?? "other";
}

/*
 * The name rules of the backend's CategoryClassifier, copied pattern by pattern (Java `\b`
 * with UNICODE_CHARACTER_CLASS = the Unicode word boundary below). They only preselect the
 * category in the cabinet form; the server decides for imported cards. Both sides are tested
 * with shared/categories.examples.json.
 */
const RULES: readonly (readonly [ProductCategory, string])[] = [
  [
    "tops",
    "\\bфутболк|\\bфутболц|\\bтоп(?:и|ік|іки|ом|у|а)?\\b|\\bмайк|\\bмайц|\\bлонгслів|\\bполо\\b|\\bpolos?\\b|\\bбоді\\b|\\bкорсет(?:и|а|у|ом|ів)?\\b|\\bтунік" +
      "|\\bt-?shirts?\\b|\\btees?\\b|\\btops?\\b|\\btank\\b|\\blongsleeve|\\bcorsets?\\b|\\bbody(?:suits?)?\\b",
  ],
  [
    "shirts",
    "\\bсорочк|\\bсорочц|\\bблуз|\\bрубашк|\\bshirts?\\b|\\bblouses?\\b",
  ],
  [
    "knitwear",
    "\\bсветр|\\bсвитер|\\bхуді\\b|\\bсвітшот|\\bкардиган|\\bджемпер|\\bкофт|\\bпуловер|\\bводолазк" +
      "|\\bтолстовк|\\bhood(?:ie|y)|\\bsweatshirts?\\b|\\bsweaters?\\b|\\bcardigans?\\b|\\bjumpers?\\b" +
      "|\\bpullovers?\\b|\\bknitwear\\b",
  ],
  [
    "dresses",
    "\\bсукн|\\bсукен|\\bсукон|\\bплатт|\\bплатье|\\bdress(?:es)?\\b",
  ],
  ["skirts", "\\bспідниц|\\bюбк|\\bskirts?\\b"],
  [
    "trousers",
    "\\bштан|\\bджинс(?!ов)|\\bбрюк|\\bлегінс|\\bлосин|\\bкюлот|\\bджогер" +
      "|\\btrousers\\b|\\bjeans\\b|\\bpants\\b|\\bleggings\\b|\\bjoggers?\\b",
  ],
  ["shorts", "\\bшорт|\\bбермуд|\\bshorts\\b"],
  [
    "jackets",
    "\\bпіджак|\\bпиджак|\\bжакет|\\bблейзер|\\bжилет|\\bblazers?\\b",
  ],
  [
    "outerwear",
    "\\bпальт|\\bкуртк|\\bкуртц|\\bпуховик|\\bкожух|\\bтренч|\\bкейп|\\bпарк(?:а|и|у|ою)\\b|\\bплащ" +
      "|\\bбомбер|\\bвітровк|\\bанорак|\\bдублянк|\\bшуб(?:а|и|у|ою)?\\b|\\bверхн" +
      "|\\bcoats?\\b|\\bjackets?\\b|\\bparkas?\\b|\\bpuffer|\\btrench|\\bouterwear\\b|\\bbombers?\\b",
  ],
  ["suits", "\\bкостюм(?!н)|\\bкомплект|\\bsuits?\\b"],
  [
    "jumpsuits",
    "\\bкомбінезон|\\bкомбинезон|\\bкомбез|\\bjumpsuits?\\b|\\boveralls?\\b|\\brompers?\\b",
  ],
  [
    "home",
    "\\bпіжам|\\bпижам|\\bбілизн|\\bхалат|\\bнічн(?:а|ий|ої|у)\\b|\\bдомашн|\\bбюстгальтер" +
      "|\\bтрус(?:и|ики)\\b|\\bpyjamas?\\b|\\bpajamas?\\b|\\brobes?\\b" +
      "|\\blingerie\\b|\\bunderwear\\b|\\bsleepwear\\b|\\bloungewear\\b|\\bbras?\\b",
  ],
];

/** JavaScript's `\b` knows only ASCII letters, so it is spelled out for Cyrillic too. */
const WORD = "[\\p{L}\\p{N}\\p{M}_]";
const BOUNDARY = `(?:(?<!${WORD})(?=${WORD})|(?<=${WORD})(?!${WORD}))`;

const COMPILED = RULES.map(
  ([category, source]) =>
    [category, new RegExp(source.replaceAll("\\b", BOUNDARY), "iu")] as const,
);
const HOME = COMPILED[COMPILED.length - 1]![1];

/**
 * The category a product name gives, like CategoryClassifier.classifyName on the server: the
 * keyword that starts first wins, at the same position the longer one; a set of pyjamas or
 * underwear is home clothing; nothing found → "other".
 */
export function guessCategory(name: string): ProductCategory {
  const text = name.toLocaleLowerCase("uk").replaceAll("ё", "е");
  let best: ProductCategory | null = null;
  let bestStart = Number.POSITIVE_INFINITY;
  let bestLength = 0;
  for (const [category, pattern] of COMPILED) {
    const match = pattern.exec(text);
    if (match === null) continue;
    const length = match[0].length;
    if (
      match.index < bestStart ||
      (match.index === bestStart && length > bestLength)
    ) {
      best = category;
      bestStart = match.index;
      bestLength = length;
    }
  }
  if (best === "suits" && HOME.test(text)) return "home";
  return best ?? "other";
}
