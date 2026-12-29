/**
 * Plain SQL with safe values. Everything between ${} becomes a bound parameter,
 * unless it is itself a piece of SQL made by this tag, which is spliced in:
 *
 *   sql`select * from members where id = ${id} ${onlyActive ? sql`and status = 'active'` : sql``}`
 *
 * There is no way to put a raw string into a query, so there is no injection to
 * review for.
 */
export class Sql {
  constructor(
    readonly strings: readonly string[],
    readonly values: readonly unknown[],
  ) {}

  /** The text with $1, $2 … and the matching values. */
  compile(): { text: string; values: unknown[] } {
    let text = '';
    const values: unknown[] = [];
    const walk = (piece: Sql) => {
      piece.strings.forEach((s, i) => {
        text += s;
        if (i >= piece.values.length) return;
        const v = piece.values[i];
        if (v instanceof Sql) walk(v);
        else {
          if (v === undefined) throw new Error('A query value was undefined. Use null.');
          values.push(v);
          text += `$${values.length}`;
        }
      });
    };
    walk(this);
    return { text, values };
  }
}

export const sql = (strings: TemplateStringsArray, ...values: unknown[]): Sql => new Sql(strings, values);

/** Several pieces joined by a separator, for lists of conditions or rows. */
export function join(pieces: readonly Sql[], separator: Sql = sql`, `): Sql {
  if (!pieces.length) return sql``;
  const strings: string[] = [''];
  const values: unknown[] = [];
  pieces.forEach((p, i) => {
    if (i) {
      values.push(separator);
      strings.push('');
    }
    values.push(p);
    strings.push('');
  });
  return new Sql(strings, values);
}

export const and = (conditions: readonly Sql[]): Sql => (conditions.length ? join(conditions, sql` and `) : sql`true`);

/** A value for a jsonb column. Arrays and objects are written the same way by both drivers. */
export const json = (v: unknown): Sql => sql`${JSON.stringify(v ?? null)}::jsonb`;
