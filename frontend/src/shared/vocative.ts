/**
 * Ukrainian vocative case of a buyer's first name, for greetings such as «Привіт, Анастасіє!».
 * Uses the shevchenko library: it detects the gender from the name itself and declines it.
 * When the name isn't a Ukrainian word, the library can't tell the gender, or anything fails,
 * the name is returned exactly as given (nominative): a greeting never breaks.
 *
 * The library (~130 KB gzip) is loaded on demand with import(), so it never weighs on the
 * first load of the feed or the catalogue.
 */
import { APP_LANGUAGE } from "./locale";
import { useEffect, useState } from "react";

/** A single word of Ukrainian letters (apostrophes and a hyphen allowed: «Мар'яна», «Анна-Марія»). */
const UKRAINIAN_WORD =
  /^[А-ЩЬЮЯҐЄІЇа-щьюяґєії]+(?:['’ʼ-][А-ЩЬЮЯҐЄІЇа-щьюяґєії]+)*$/;

/** Results by name: the library runs once per name in a page view. */
const cache = new Map<string, Promise<string>>();

/**
 * The vocative of the first word of `name` (the rest is kept: «Софія П.» → «Софіє П.»), or
 * `name` unchanged when it can't be declined with confidence.
 */
export function vocativeName(name: string): Promise<string> {
  // The English site greets by the name as typed («Hi, Sofiia!»): no Ukrainian cases.
  if (APP_LANGUAGE === "EN") return Promise.resolve(name);
  let result = cache.get(name);
  if (result === undefined) {
    result = decline(name);
    cache.set(name, result);
  }
  return result;
}

async function decline(name: string): Promise<string> {
  const trimmed = name.trim();
  const [first = "", ...rest] = trimmed.split(/\s+/);
  if (!UKRAINIAN_WORD.test(first)) return name;
  try {
    const { detectGender, inVocative } = await import("shevchenko");
    const gender = await detectGender({ givenName: first });
    if (gender === null) return name;
    const declined = await inVocative({ gender, givenName: first });
    const vocative = declined.givenName;
    if (typeof vocative !== "string" || vocative.trim() === "") return name;
    return [vocative, ...rest].join(" ");
  } catch {
    return name;
  }
}

/**
 * The vocative of `name` for rendering: the name as given at first, the declined form as soon
 * as the library has it (usually before the first paint is noticed).
 */
export function useVocativeName(name: string): string {
  const [resolved, setResolved] = useState<{ name: string; vocative: string }>({
    name,
    vocative: name,
  });
  useEffect(() => {
    let active = true;
    void vocativeName(name).then((vocative) => {
      if (active) setResolved({ name, vocative });
    });
    return () => {
      active = false;
    };
  }, [name]);
  return resolved.name === name ? resolved.vocative : name;
}
