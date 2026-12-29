/** What a student wrote about themselves for the panel, see shared/form.ts. */

import { json, sql, type Db } from '../db/index.js';
import { cleanForm, type Form } from '../../shared/form.js';

export async function loadForm(db: Db, userId: string): Promise<{ form: Form; updatedAt: string | null }> {
  const r = await db.one<{ data: unknown; updated_at: string }>(sql`select data, updated_at from candidate_forms where user_id = ${userId}`);
  return { form: cleanForm(r?.data), updatedAt: r?.updated_at ?? null };
}

/** Saves what is left after cleaning. An empty form is removed. */
export async function saveForm(db: Db, userId: string, raw: unknown): Promise<Form> {
  const form = cleanForm(raw);
  if (Object.keys(form).length) {
    await db.run(sql`insert into candidate_forms (user_id, data) values (${userId}, ${json(form)})
      on conflict (user_id) do update set data = excluded.data, updated_at = now()`);
  } else await db.run(sql`delete from candidate_forms where user_id = ${userId}`);
  return form;
}
