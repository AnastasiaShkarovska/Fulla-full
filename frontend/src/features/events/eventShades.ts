/**
 * «Кольорова гама» of an event (a wedding's dress code): families of close shades, finer than
 * the filter's colours (shared/colors.ts). A shade is read from the product's colours; a brand
 * that gives none has it in the name («Жакет у винному відтінку»). Pure functions.
 */
import type { FeedCard } from "../../api/types";
import { wordIndex } from "./words";

export const SHADE_FAMILIES = [
  { key: "light", shades: ["white", "milky"] },
  { key: "pink", shades: ["powder", "dustyRose", "pink", "fuchsia"] },
  { key: "wine", shades: ["red", "marsala", "burgundy"] },
  { key: "caramel", shades: ["beige", "camel", "mocha", "brown", "chocolate"] },
  {
    key: "sun",
    shades: ["butter", "yellow", "mustard", "peach", "terracotta"],
  },
  { key: "green", shades: ["mint", "olive", "khaki", "green", "emerald"] },
  {
    key: "sea",
    shades: ["lightBlue", "turquoise", "blue", "electric", "navy"],
  },
  { key: "violet", shades: ["lavender", "purple", "plum"] },
  { key: "night", shades: ["metallic", "gray", "graphite", "black"] },
] as const;

export type ShadeFamilyKey = (typeof SHADE_FAMILIES)[number]["key"];
export type ShadeKey = (typeof SHADE_FAMILIES)[number]["shades"][number];

/** The swatch of a shade and the beginnings of the words that mean it, the narrower first. */
const SHADES: Readonly<Record<ShadeKey, { hex: string; words: string[] }>> = {
  white: { hex: "#ffffff", words: ["біл", "white"] },
  milky: { hex: "#f5efe0", words: ["молочн", "айворі", "екрю", "ivory"] },
  powder: { hex: "#ecd0cb", words: ["пудр", "powder", "blush"] },
  dustyRose: { hex: "#c9949a", words: ["пильн", "кришталевої троянди"] },
  pink: { hex: "#ee9dba", words: ["рожев", "pink", "rose"] },
  fuchsia: { hex: "#c42a72", words: ["фукс", "малинов", "fuchsia"] },
  red: { hex: "#c4262b", words: ["червон", "red"] },
  marsala: { hex: "#8f4344", words: ["марсал", "marsala"] },
  burgundy: {
    hex: "#651a2b",
    words: ["бордо", "бургунд", "винн", "вишнев", "burgundy"],
  },
  beige: {
    hex: "#dcc9ab",
    words: ["беж", "пісоч", "пісок", "нюд", "тілесн", "beige"],
  },
  camel: { hex: "#bf9663", words: ["кемел", "карамел", "camel"] },
  mocha: { hex: "#9a7862", words: ["мокко", "капучин", "кавов", "тауп"] },
  brown: { hex: "#7a5030", words: ["коричн", "brown"] },
  chocolate: { hex: "#472a1c", words: ["шоколад", "темно-коричн"] },
  butter: {
    hex: "#f6e8ae",
    words: ["батер", "ваніл", "світло-жовт", "butter"],
  },
  yellow: { hex: "#f1cb35", words: ["жовт", "лимон", "yellow"] },
  mustard: { hex: "#c39a22", words: ["гірчич", "охр", "mustard"] },
  peach: {
    hex: "#f0946b",
    words: ["персик", "корал", "помаранч", "оранж", "orange"],
  },
  terracotta: { hex: "#b85c3c", words: ["теракот", "цегл", "іржав"] },
  mint: { hex: "#addfca", words: ["м'ят", "мят", "ментол", "mint"] },
  olive: { hex: "#75823d", words: ["олив", "olive"] },
  khaki: { hex: "#8d8557", words: ["хакі", "khaki"] },
  green: { hex: "#43874a", words: ["зелен", "лайм", "green"] },
  emerald: { hex: "#0f5b46", words: ["смарагд", "темно-зелен", "emerald"] },
  lightBlue: {
    hex: "#a3cdec",
    words: ["блакит", "голуб", "небесн", "світло-син"],
  },
  turquoise: { hex: "#2fa5a3", words: ["бірюз", "аква", "turquoise"] },
  blue: {
    hex: "#2f5da8",
    words: ["син", "кобальт", "волошк", "джинс", "blue"],
  },
  electric: { hex: "#1e46f0", words: ["електрик"] },
  navy: { hex: "#1c2747", words: ["темно-син", "індиго", "navy"] },
  lavender: {
    hex: "#bcaadd",
    words: ["лаванд", "бузков", "лілов", "lavender"],
  },
  purple: { hex: "#6b3f98", words: ["фіолет", "purple"] },
  plum: { hex: "#4b2140", words: ["слив", "баклажан", "plum"] },
  metallic: {
    hex: "linear-gradient(135deg, #b9b9bd, #f3f3f3 45%, #cfae52)",
    words: ["сріб", "золот", "метал", "бронз"],
  },
  gray: { hex: "#a3a3a3", words: ["сір", "попеляст", "gray", "grey"] },
  graphite: { hex: "#46484c", words: ["графіт", "антрацит", "темно-сір"] },
  black: { hex: "#161616", words: ["чорн", "black"] },
};

export const shadeSwatch = (key: ShadeKey): string => SHADES[key].hex;

const SHADE_KEYS = Object.keys(SHADES) as ShadeKey[];

/** The shade a text names first («сіро-зелений» is gray); null when it names none. */
export function shadeOf(text: string): ShadeKey | null {
  let best: { key: ShadeKey; index: number; length: number } | null = null;
  for (const key of SHADE_KEYS) {
    for (const word of SHADES[key].words) {
      const index = wordIndex(text, word);
      if (index === -1) continue;
      // «темно-синій» begins before «синій»: at the same place the longer word wins.
      if (
        best === null ||
        index < best.index ||
        (index === best.index && word.length > best.length)
      )
        best = { key, index, length: word.length };
    }
  }
  return best?.key ?? null;
}

const cache = new WeakMap<object, readonly ShadeKey[]>();

/** The shades of a product: of its colours, else the one in its name; [] = unknown. */
export function cardShades(
  card: Pick<FeedCard, "name" | "colors">,
): readonly ShadeKey[] {
  const known = cache.get(card);
  if (known !== undefined) return known;
  const colors = card.colors ?? [];
  const found =
    colors.length > 0
      ? colors.map((color) => shadeOf(color.name))
      : [shadeOf(card.name)];
  const shades = [
    ...new Set(found.filter((key): key is ShadeKey => key !== null)),
  ];
  cache.set(card, shades);
  return shades;
}

export function familyOf(key: string | null) {
  return SHADE_FAMILIES.find((family) => family.key === key) ?? null;
}

export function isShade(key: string): key is ShadeKey {
  return Object.hasOwn(SHADES, key);
}

/** How many of `cards` have each shade. */
export function countShades(
  cards: readonly FeedCard[],
): ReadonlyMap<ShadeKey, number> {
  const counts = new Map<ShadeKey, number>();
  for (const card of cards)
    for (const key of cardShades(card))
      counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}
