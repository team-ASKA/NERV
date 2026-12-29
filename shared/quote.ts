/**
 * Finds the words a mark was given for in what the student really said. The
 * marker copies them; if they are not there, nothing is shown, so a report
 * never puts words in anybody's mouth.
 */

interface Word {
  w: string;
  from: number;
  to: number;
}
const wordsOf = (text: string): Word[] =>
  [...text.toLowerCase().matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu)].map((m) => ({ w: m[0].replace(/’/g, "'"), from: m.index!, to: m.index! + m[0].length }));

/** The longest quote worth showing. */
const MOST = 40;

/** The passage as it stands in `said`, or an empty string when it is not in there. */
export function findQuote(quote: string, said: string): string {
  const all = wordsOf(said);
  // "First part ... second part": the longer one is enough.
  const want = quote.split(/\.{3}|…/).map((p) => wordsOf(p).map((x) => x.w)).sort((a, b) => b.length - a.length)[0]?.slice(0, MOST) ?? [];
  if (!want.length || want.length > all.length) return '';
  // One or two words of a long answer prove nothing.
  if (want.length < 3 && all.length > 6) return '';
  for (let at = 0; at + want.length <= all.length; at++) {
    if (want.every((w, i) => all[at + i]!.w === w)) return said.slice(all[at]!.from, all[at + want.length - 1]!.to);
  }
  return '';
}
