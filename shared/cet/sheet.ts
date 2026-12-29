/** Questions for the written test from a spreadsheet: an institute's own, pasted or saved as CSV. */
import { parseCsv } from '../csv.js';
import { CET_TOPICS } from './topics.js';

export interface SheetQuestion { topicId: string; level: number; text: string; options: string[]; answer: number; solution: string }
export interface Sheet {
  rows: SheetQuestion[];
  /** Rows that cannot be read, counted as in the sheet. */
  bad: Array<{ row: number; reason: string }>;
  /** The place in the sheet of each of `rows`. */
  at: number[];
  /** Why nothing was read at all. */
  problem: string | null;
}

const plain = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
const TOPIC = new Map(CET_TOPICS.flatMap((t) => [[plain(t.id), t.id], [plain(t.name), t.id]] as const));
const COLUMNS = {
  topic: /^(topic|chapter|topic id)$/, text: /^(question|question text|text)$/, a: /^(option |answer |choice )?(a|1)$/, b: /^(option |answer |choice )?(b|2)$/, c: /^(option |answer |choice )?(c|3)$/, d: /^(option |answer |choice )?(d|4)$/,
  answer: /^(answer|right|right answer|correct|correct answer|correct option|key)$/, solution: /^(solution|explanation|reason|why)$/, level: /^(level|difficulty)$/,
} as const;
type Column = keyof typeof COLUMNS;
const NEEDED: Column[] = ['text', 'a', 'b', 'c', 'd', 'answer'];
const WORD: Record<Column, string> = { topic: 'Topic', text: 'Question', a: 'A', b: 'B', c: 'C', d: 'D', answer: 'Answer', solution: 'Solution', level: 'Level' };

/** `topicId` is used for every row that names no topic. */
export function readQuestions(text: string, topicId = ''): Sheet {
  const nothing = (problem: string | null): Sheet => ({ rows: [], bad: [], at: [], problem });
  const table = parseCsv(text);
  if (!table.length) return nothing(null);
  const heads = table[0]!.map(plain);
  const at = {} as Partial<Record<Column, number>>;
  for (const c of Object.keys(COLUMNS) as Column[]) {
    const i = heads.findIndex((h) => COLUMNS[c].test(h));
    if (i >= 0) at[c] = i;
  }
  const missing = NEEDED.filter((c) => at[c] === undefined);
  if (missing.length) return nothing(`The first row has to name the columns. Missing: ${missing.map((c) => WORD[c]).join(', ')}.`);
  const out: Sheet = { rows: [], bad: [], at: [], problem: null };
  table.slice(1).forEach((r, i) => {
    const cell = (c: Column) => (at[c] === undefined ? '' : (r[at[c]!] ?? '').trim());
    const row = i + 2;
    const bad = (reason: string) => void out.bad.push({ row, reason });
    const options = (['a', 'b', 'c', 'd'] as const).map(cell);
    const topic = cell('topic') ? TOPIC.get(plain(cell('topic'))) : topicId;
    if (!cell('text')) return bad('There is no question.');
    if (options.some((o) => !o)) return bad('It needs four answers.');
    if (!topic) return bad(cell('topic') ? `There is no topic called ${cell('topic')}.` : 'It has no topic.');
    const key = cell('answer');
    const letter = /^(?:option\s*)?\(?([a-d])\)?\.?$/i.exec(key)?.[1];
    // "3" can be an answer as well as a place: the answer itself comes first.
    const same = options.findIndex((o) => plain(o) !== '' ? o.toLowerCase() === key.toLowerCase() : o === key);
    const answer = letter ? 'abcd'.indexOf(letter.toLowerCase()) : same >= 0 ? same : /^[1-4]$/.test(key) ? Number(key) - 1 : -1;
    if (answer < 0) return bad('The right answer has to be A, B, C or D.');
    const level = Number(cell('level'));
    out.rows.push({ topicId: topic, level: level >= 1 && level <= 3 ? Math.round(level) : 2, text: cell('text'), options, answer, solution: cell('solution') });
    out.at.push(row);
  });
  return out;
}
