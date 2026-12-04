/**
 * «Колір» of the filter panel: FULLA's fixed list of colours and the dictionary that maps a
 * brand's free-text colour name («молочний», «білий меланж», «Navy», «темно-синій»…) to ONE of
 * them. The backend has the same rules (ua.fulla.feed.ColorFamily, for GET /api/search); both
 * are tested on the same examples (colors.examples.json, R-T17). A name the dictionary does not
 * know gives null: the card stays in the catalogue, it is only never matched by a colour.
 */

/** The base colours: shown at once in the panel. */
export const BASE_COLORS = [
  "white",
  "black",
  "gray",
  "beige",
  "brown",
  "blue",
  "green",
  "red",
  "pink",
] as const;

/** «Більше кольорів»: the shades, in groups with a small title each. */
export const COLOR_GROUPS = [
  { key: "light", colors: ["milky", "cream", "sand"] },
  { key: "blues", colors: ["light-blue", "navy"] },
  { key: "greens", colors: ["olive", "khaki", "mint"] },
  { key: "reds", colors: ["burgundy", "powder"] },
  { key: "warm", colors: ["yellow", "mustard", "orange", "terracotta"] },
  { key: "purples", colors: ["purple", "lavender"] },
  { key: "other", colors: ["multicolor", "metallic"] },
] as const;

export type BaseColorKey = (typeof BASE_COLORS)[number];
export type ExtraColorKey = (typeof COLOR_GROUPS)[number]["colors"][number];
export type ColorKey = BaseColorKey | ExtraColorKey;
export type ColorGroupKey = (typeof COLOR_GROUPS)[number]["key"];

export const COLOR_KEYS: readonly ColorKey[] = [
  ...BASE_COLORS,
  ...COLOR_GROUPS.flatMap((group) => group.colors),
];

/**
 * A base colour includes its shades: «Синій» finds «Блакитний» and «Темно-синій» too. A shade
 * finds only itself. Brown does not include terracotta.
 */
export const COLOR_SHADES: Readonly<
  Partial<Record<BaseColorKey, readonly ExtraColorKey[]>>
> = {
  white: ["milky", "cream"],
  blue: ["light-blue", "navy"],
  green: ["olive", "khaki", "mint"],
  red: ["burgundy"],
  pink: ["powder"],
  beige: ["sand"],
};

/** The swatch of each colour; multicolor and metallic are gradients. */
export const COLOR_SWATCHES: Readonly<Record<ColorKey, string>> = {
  white: "#ffffff",
  black: "#1a1a1a",
  gray: "#9e9e9e",
  beige: "#d9c4a3",
  brown: "#7b4f2c",
  blue: "#2f5fb3",
  green: "#3f7d3a",
  red: "#c62828",
  pink: "#ec8fb4",
  milky: "#f7f3e8",
  cream: "#f3e5c0",
  sand: "#d8bf8f",
  "light-blue": "#9ccbef",
  navy: "#1f2a52",
  olive: "#708238",
  khaki: "#8f8656",
  mint: "#a8e0c8",
  burgundy: "#6d1a2c",
  powder: "#e8c3c0",
  yellow: "#f2cf3a",
  mustard: "#c9a227",
  orange: "#ef7d2d",
  terracotta: "#c0623f",
  purple: "#6e3f9e",
  lavender: "#b9a6dc",
  multicolor:
    "conic-gradient(#e53935, #fdd835, #43a047, #1e88e5, #8e24aa, #e53935)",
  metallic: "linear-gradient(135deg, #c0c0c0, #f5f5f5 45%, #d4af37)",
};

/** Is `value` one of the colours of the list (a ?color= value)? */
export function isColorKey(value: string): value is ColorKey {
  return (COLOR_KEYS as readonly string[]).includes(value);
}

/**
 * Two-colour names and other phrases that are one colour as a whole; checked first, anywhere
 * in the name («Темно-синій меланж» → navy).
 */
const PHRASES: readonly (readonly [ColorKey, readonly string[]])[] = [
  [
    "multicolor",
    [
      "чорно-біл",
      "біло-чорн",
      "black/white",
      "black & white",
      "black and white",
    ],
  ],
  ["navy", ["темно-син", "темно син", "dark blue", "dark-blue", "navy"]],
  [
    "light-blue",
    [
      "світло-син",
      "світло син",
      "light blue",
      "light-blue",
      "sky blue",
      "baby blue",
    ],
  ],
  ["milky", ["off-white", "off white"]],
];

/**
 * One word of a name → one colour, by its beginning (Ukrainian adjectives change their ending:
 * «біла», «білий», «біло-»). The first entry whose stem starts the word wins, so a narrower
 * stem stands before a wider one («сріб» before «сір»).
 */
const STEMS: readonly (readonly [ColorKey, readonly string[]])[] = [
  [
    "multicolor",
    [
      "мульти",
      "комбінов",
      "multi",
      "принт",
      "print",
      "різнокол",
      "кольоров",
      "леопард",
      "leopard",
      "камуфл",
      "camo",
      "смуж",
      "stripe",
      "клітин",
      "квітков",
      "floral",
    ],
  ],
  [
    "metallic",
    [
      "метал",
      "metal",
      "сріб",
      "silver",
      "серебр",
      "золот",
      "gold",
      "бронз",
      "bronze",
    ],
  ],
  ["navy", ["нейві", "індиго", "indigo"]],
  ["light-blue", ["блакит", "голуб", "небесн", "аква", "aqua"]],
  [
    "burgundy",
    [
      "бордо",
      "бургунд",
      "бордов",
      "burgundy",
      "bordeaux",
      "винн",
      "wine",
      "марсал",
      "marsala",
      "maroon",
      "вишнев",
      "cherry",
    ],
  ],
  ["powder", ["пудр", "powder", "blush", "пильн"]],
  ["terracotta", ["теракот", "terracotta", "цегл", "brick", "іржав", "rust"]],
  ["mustard", ["гірчич", "mustard", "охр", "ochre"]],
  ["olive", ["олив", "olive"]],
  ["khaki", ["хакі", "хаки", "khaki"]],
  ["mint", ["м'ят", "мят", "mint", "ментол"]],
  ["lavender", ["лаванд", "lavender", "бузков", "lilac", "лілов"]],
  [
    "purple",
    ["фіолет", "фиолет", "purple", "violet", "сливов", "plum", "баклажан"],
  ],
  ["milky", ["молочн", "milk", "екрю", "ecru", "айворі", "ivory"]],
  ["cream", ["кремов", "крем", "cream", "ваніл", "vanilla"]],
  ["sand", ["пісоч", "пісок", "sand"]],
  [
    "orange",
    ["помаранч", "оранж", "orange", "корал", "coral", "персиков", "peach"],
  ],
  ["yellow", ["жовт", "желт", "yellow", "лимон", "lemon"]],
  [
    "gray",
    [
      "сір",
      "попеляст",
      "сер",
      "grey",
      "gray",
      "графіт",
      "graphite",
      "антрацит",
      "anthracite",
      "асфальт",
      "сталев",
    ],
  ],
  ["white", ["біл", "бел", "white"]],
  ["black", ["чорн", "черн", "black"]],
  [
    "beige",
    [
      "беж",
      "beige",
      "camel",
      "кемел",
      "тауп",
      "taupe",
      "капучин",
      "нюд",
      "nude",
      "тілесн",
    ],
  ],
  [
    "brown",
    [
      "коричн",
      "brown",
      "шоколад",
      "chocolate",
      "мокко",
      "mocha",
      "кав",
      "coffee",
      "каштан",
      "горіх",
    ],
  ],
  [
    "blue",
    [
      "син",
      "blue",
      "електрик",
      "кобальт",
      "cobalt",
      "джинс",
      "denim",
      "волошк",
    ],
  ],
  [
    "green",
    ["зелен", "green", "смарагд", "emerald", "пляшков", "лайм", "lime"],
  ],
  ["red", ["червон", "красн", "red", "scarlet", "алий"]],
  ["pink", ["рожев", "розов", "pink", "rose", "фукс", "fuchsia", "малинов"]],
];

/** Lower case, one kind of apostrophe, single spaces. */
export function normalizeColorName(name: string): string {
  return name
    .toLocaleLowerCase("uk")
    .replace(/[’ʼ`‘]/gu, "'")
    .replace(/ё/gu, "е")
    .replace(/\s+/gu, " ")
    .trim();
}

/**
 * The colour of the list a brand's colour name means; null for a name the dictionary does not
 * know (and for an empty one). A phrase anywhere in the name first; then the words from the
 * last one back («сіро-зелений» is green, «білий меланж» is white: «меланж» means nothing).
 */
export function colorKeyOf(name: string | null | undefined): ColorKey | null {
  const text = normalizeColorName(name ?? "");
  if (text === "") return null;
  for (const [key, phrases] of PHRASES) {
    if (phrases.some((phrase) => text.includes(phrase))) return key;
  }
  const words = text.split(/[\s\-/,&+()]+/u).filter((word) => word !== "");
  for (let index = words.length - 1; index >= 0; index -= 1) {
    const word = words[index]!;
    for (const [key, stems] of STEMS) {
      if (stems.some((stem) => word.startsWith(stem))) return key;
    }
  }
  return null;
}

/** The colours of a card, each once (null names dropped). */
export function cardColorKeys(card: {
  colors?: readonly { name: string }[];
}): ColorKey[] {
  const keys = (card.colors ?? [])
    .map((color) => colorKeyOf(color.name))
    .filter((key): key is ColorKey => key !== null);
  return [...new Set(keys)];
}

/** What a chosen colour finds: itself and, for a base colour, its shades. */
export function colorsMatching(key: ColorKey): readonly ColorKey[] {
  const shades = (
    COLOR_SHADES as Partial<Record<ColorKey, readonly ColorKey[]>>
  )[key];
  return [key, ...(shades ?? [])];
}

/** Does a card match one of the chosen colours (OR)? No choice: every card. */
export function matchesColors(
  card: { colors?: readonly { name: string }[] },
  selected: readonly ColorKey[],
): boolean {
  if (selected.length === 0) return true;
  const wanted = new Set(selected.flatMap(colorsMatching));
  return cardColorKeys(card).some((key) => wanted.has(key));
}
