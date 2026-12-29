/** Reading and writing spreadsheets saved as CSV. Used by the import preview and the export. */

/** Rows of cells. Handles quotes, line breaks inside quotes, and comma, semicolon or tab files. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\ufeff/, '');
  const firstLine = src.slice(0, src.search(/[\r\n]|$/));
  const count = (c: string) => firstLine.split(c).length;
  const sep = [',', '\t', ';'].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (c === sep) {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some((x) => x !== ''));
}

export type StudentField = 'name' | 'phone' | 'email' | 'rollNo' | 'guardianName' | 'guardianContact';
export type StudentInput = Partial<Record<StudentField, string>>;

const HEADINGS: Array<[StudentField, RegExp]> = [
  ['guardianContact', /(parent|guardian|father|mother).*(phone|mobile|contact|number|no|email)/],
  ['guardianName', /parent|guardian|father|mother/],
  ['email', /e-?mail/],
  ['phone', /phone|mobile|contact|whats ?app|cell/],
  ['rollNo', /roll|enrol|admission|reg(istration)?\b|student id|\bid\b/],
  ['name', /name|student|candidate/],
];

/** Which column holds what. Without a heading row it is worked out from the values. */
export function readStudents(text: string): { rows: StudentInput[]; columns: Array<StudentField | null>; hadHeadings: boolean } {
  const table = parseCsv(text);
  if (!table.length) return { rows: [], columns: [], hadHeadings: false };
  const width = Math.max(...table.map((r) => r.length));
  const first = table[0]!;
  const looksLikeData = first.some((c) => /@.+\./.test(c) || /\d{10}/.test(c.replace(/[\s-]/g, '')));
  const used = new Set<StudentField>();
  let columns: Array<StudentField | null> = Array.from({ length: width }, (_, i) => {
    const h = (first[i] ?? '').toLowerCase();
    const f = h ? HEADINGS.find(([field, re]) => re.test(h) && !used.has(field))?.[0] : undefined;
    if (f) used.add(f);
    return f ?? null;
  });
  const hadHeadings = !looksLikeData && columns.some(Boolean);
  const body = hadHeadings ? table.slice(1) : table;
  if (!hadHeadings) {
    used.clear();
    columns = Array.from({ length: width }, (_, i) => {
      const cells = body.map((r) => r[i] ?? '').filter(Boolean);
      const most = (re: RegExp) => cells.length > 0 && cells.filter((c) => re.test(c.replace(/[\s()-]/g, ''))).length >= cells.length * 0.6;
      const f: StudentField | null = most(/@.+\./) ? 'email' : most(/^\+?\d{10,13}$/) ? 'phone' : most(/^[\p{L}.']+$/u) ? 'name' : most(/^[\w/-]*\d[\w/-]*$/) ? 'rollNo' : null;
      if (!f || used.has(f)) return null;
      used.add(f);
      return f;
    });
  }
  const rows = body.map((r) => {
    const out: StudentInput = {};
    columns.forEach((f, i) => {
      // Excel turns long numbers into 9.87654E+09.
      const v = (r[i] ?? '').trim();
      if (f && v) out[f] = f === 'phone' && /^\d(\.\d+)?e\+\d+$/i.test(v) ? String(Math.round(Number(v))) : v;
    });
    return out;
  });
  return { rows, columns, hadHeadings };
}

/** Cells beginning with these run as formulas when a spreadsheet opens the file. */
const FORMULA = /^[=+\-@\t\r]/;

export function toCsv(headings: readonly string[], rows: ReadonlyArray<ReadonlyArray<string | number | null | undefined>>): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (typeof v === 'string' && FORMULA.test(s) && !/^\+\d+$/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headings, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
