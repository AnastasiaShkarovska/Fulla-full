/** Words of a product's or a colour's name, by their beginnings (Ukrainian endings change). */

const patterns = new Map<string, RegExp>();

/** Lower case and one apostrophe: the brands write в'язаний, вʼязаний and в’язаний. */
export function normalizeName(name: string): string {
  return name.toLocaleLowerCase("uk").replace(/[ʼ’`]/g, "'");
}

/** Where a word beginning with `stem` (which may be a phrase) starts in `name`; -1 = nowhere. */
export function wordIndex(name: string, stem: string): number {
  let pattern = patterns.get(stem);
  if (pattern === undefined) {
    pattern = new RegExp(`(?<![\\p{L}\\p{N}'])${stem}`, "u");
    patterns.set(stem, pattern);
  }
  return normalizeName(name).search(pattern);
}

export function hasWord(name: string, stem: string): boolean {
  return wordIndex(name, stem) !== -1;
}
