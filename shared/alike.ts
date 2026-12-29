/** Which questions of the bank ask nearly the same thing, so that nobody adds one twice. */

const PLAIN = new Set('a an and are as at be by can could describe did do does explain for from give had has have how if in is it its me my name of on or please say should so some tell than that the their them there they this to us was were what when where which who whom whose why will with would you your'.split(' '));

/** The words that carry the meaning, without their endings. */
const core = (text: string): Set<string> =>
  new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !PLAIN.has(w)).map((w) => (w.length > 4 ? w.replace(/(?:ings?|ed|es|s)$/, '') : w)));

/** The nearest ones, best first. Only those that share enough to be worth a look. */
export function alike<T extends { text: string }>(text: string, bank: readonly T[], most = 3): T[] {
  const want = core(text);
  if (!want.size) return [];
  return bank
    .map((q) => {
      const have = core(q.text);
      const same = [...want].filter((w) => have.has(w)).length;
      return { q, score: same / (want.size + have.size - same || 1) };
    })
    .filter((x) => x.score >= 0.34)
    .sort((a, b) => b.score - a.score)
    .slice(0, most)
    .map((x) => x.q);
}
