/**
 * The parts of `text` that match the typed words, for <mark> in the suggestions: case and
 * apostrophes (’ ' ʼ) don't matter; words shorter than 2 letters are not marked.
 */
export interface Segment {
  text: string;
  match: boolean;
}

const APOSTROPHES = /['’‘ʼ`]/g;

export function highlight(text: string, query: string): Segment[] {
  const words = query
    .replace(APOSTROPHES, "")
    .toLocaleLowerCase("uk")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 2);
  if (words.length === 0 || text === "") return [{ text, match: false }];
  // Lower case and apostrophes out, with a map back to the original positions.
  const positions: number[] = [];
  let folded = "";
  for (let i = 0; i < text.length; i++) {
    const char = text.charAt(i);
    if (/['’‘ʼ`]/.test(char)) continue;
    folded += char.toLocaleLowerCase("uk");
    positions.push(i);
  }
  const marked = new Array<boolean>(text.length).fill(false);
  for (const word of words) {
    let from = folded.indexOf(word);
    while (from >= 0) {
      // From the first to the last letter, an apostrophe between them included.
      const start = positions[from];
      const end = positions[from + word.length - 1];
      if (start !== undefined && end !== undefined) {
        for (let k = start; k <= end; k++) marked[k] = true;
      }
      from = folded.indexOf(word, from + word.length);
    }
  }
  const segments: Segment[] = [];
  for (let i = 0; i < text.length; i++) {
    const match = marked[i] === true;
    const last = segments[segments.length - 1];
    if (last !== undefined && last.match === match) last.text += text.charAt(i);
    else segments.push({ text: text.charAt(i), match });
  }
  return segments;
}
