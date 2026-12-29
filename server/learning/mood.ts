/** How students come across: what is remembered from one interview to the next. */

import { again, json, sql, type Db } from '../db/index.js';
import { usualFrom, type Usual } from '../../shared/mood.js';

export async function loadUsual(db: Db, userId: string): Promise<Usual> {
  return usualFrom((await db.one<{ usual: unknown }>(sql`select usual from usuals where user_id = ${userId}`))?.usual);
}

/** Nothing is stored for an account that was deleted in the meantime. */
export async function saveUsual(db: Db, userId: string, usual: Usual): Promise<void> {
  await again(() => db.run(sql`
    insert into usuals (user_id, usual) select id, ${json(usual)} from users where id = ${userId}
    on conflict (user_id) do update set usual = excluded.usual, updated_at = now()`));
}
