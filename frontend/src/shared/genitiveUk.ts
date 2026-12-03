/**
 * The genitive («кого?») of a name the buyer typed, for «Гардероб <ім'я>»: «Шопоголік» →
 * «Шопоголіка», «Маша» → «Маші». Only the last word changes; the other words and the case of
 * the letters stay as typed (an all-caps word gets an all-caps ending). A name that is not
 * plainly Ukrainian is left as it is: any Latin letter or digit, a last word of one letter, or an
 * ending these rules do not cover (е, і, и, у, ю, є, ї, an apostrophe…). Simple rules, not a
 * full grammar: «Ігор» becomes «Ігора».
 */

const CONSONANTS = "бвгґджзклмнпрстфхцчшщ";
const VOWELS = "аеєиіїоуюя";
/** «а» after these → «і» (Маша → Маші). */
const HUSHING = "жчшщ";

/** The last word's new tail: [how many letters to drop, what to add], or null = unchanged. */
function ending(word: string): [number, string] | null {
  const lower = word.toLocaleLowerCase("uk");
  const last = lower.at(-1) ?? "";
  const before = lower.at(-2) ?? "";
  if (CONSONANTS.includes(last)) return [0, "а"];
  if (last === "й" || last === "ь") return [1, "я"];
  if (last === "о" && CONSONANTS.includes(before)) return [1, "а"];
  if (last === "а" && HUSHING.includes(before)) return [1, "і"];
  // «а» after any other consonant, г, к, х included: Ольга → Ольги, Ганна → Ганни.
  if (last === "а" && CONSONANTS.includes(before)) return [1, "и"];
  // «я» after a vowel (Марія, Тая) → «ї»; after a consonant (Соня) → «і».
  if (last === "я" && VOWELS.includes(before)) return [1, "ї"];
  if (last === "я" && (CONSONANTS.includes(before) || before === "ь")) {
    return [1, "і"];
  }
  return null;
}

export function toGenitiveUk(name: string): string {
  if (/[A-Za-z0-9]/.test(name)) return name;
  const match = /^(.*?)(\S+)(\s*)$/su.exec(name);
  if (!match) return name;
  const [, head = "", word = "", tail = ""] = match;
  // Only words of Ukrainian letters (a hyphenated last word counts: «Сон-Трава»).
  if (!/^[\p{Script=Cyrillic}'ʼ’-]+$/u.test(word)) return name;
  if (word.replace(/['ʼ’-]/g, "").length < 2) return name;
  const change = ending(word);
  if (change === null) return name;
  const [drop, add] = change;
  const stem = word.slice(0, word.length - drop);
  // «ШОПОГОЛІК» → «ШОПОГОЛІКА»: an all-caps word keeps an all-caps ending.
  const upper =
    word === word.toLocaleUpperCase("uk") &&
    word !== word.toLocaleLowerCase("uk");
  return head + stem + (upper ? add.toLocaleUpperCase("uk") : add) + tail;
}
