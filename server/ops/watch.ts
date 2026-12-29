/**
 * What needs a person, and telling them. It is on the administrator's first
 * page, and goes out by email when a mail server is set up: everything new in
 * one message, and each thing at most once a day.
 */

import { sql } from '../db/index.js';
import type { Services } from '../services.js';
import { backups, server } from './check.js';

export interface Trouble {
  /** Stays the same while the trouble lasts, although its text may change. */
  key: string;
  text: string;
}

const WORK: Record<string, string> = { report: 'report', lesson: 'lesson draft', clips: 'recording of questions' };

/** Uses no paid service, so it may be asked often. */
export async function troubles(s: Pick<Services, 'cfg' | 'db'>): Promise<Trouble[]> {
  const [errors, work, kept, machine] = await Promise.all([
    // A provider that stumbles once is not news. One that does it all the time is.
    s.db.many<{ fingerprint: string; place: string; message: string }>(sql`
      select fingerprint, place, message from server_errors
       where last_at > now() - interval '1 hour' and place not like 'job %' and (place not in ('Voice', 'AI model') or count >= 5) order by last_at desc limit 6`),
    s.db.many<{ kind: string; n: number }>(sql`select kind, count(*)::int as n from jobs where status = 'failed' and updated_at > now() - interval '1 day' group by kind order by kind`),
    backups(s),
    server(),
  ]);
  return [
    ...errors.map((e) => ({ key: e.fingerprint, text: /^[A-Z]+ \//.test(e.place) ? `Something failed inside the server (${e.place}).` : `${e.place}: ${e.message}` })),
    ...work.map((w) => ({ key: `work-${w.kind}`, text: `${w.n} ${WORK[w.kind] ?? w.kind}${w.n === 1 ? '' : 's'} failed after several tries. They can be tried again.` })),
    ...[...kept, machine].filter((f) => f.state === 'fix').map((f) => ({ key: f.name.toLowerCase().replace(/\s+/g, '-'), text: `${f.name}: ${f.detail}` })),
  ];
}

export async function watch(s: Pick<Services, 'cfg' | 'db' | 'mail' | 'log'>): Promise<void> {
  if (!s.mail.on) return;
  const [found, told, people] = await Promise.all([
    troubles(s),
    s.db.many<{ detail: string }>(sql`select detail from ops_events where kind = 'alert' and ok and created_at > now() - interval '1 day'`),
    s.db.many<{ email: string }>(sql`select email from users where platform_role = 'admin' and disabled_at is null and password_hash is not null and email is not null`),
  ]);
  const known = new Set(told.flatMap((t) => t.detail.split(' ')));
  const news = found.filter((t) => !known.has(t.key));
  if (!news.length || !people.length) return;
  const what = news.length === 1 ? 'something needs you' : `${news.length} things need you`;
  const text = `On ${new URL(s.cfg.publicUrl).host}, ${what}:\n\n${news.map((t) => `- ${t.text}`).join('\n\n')}\n\nThe Health page has the details: ${s.cfg.publicUrl}/admin/health\n\nYou are told about each of these at most once a day.`;
  try {
    for (const p of people) await s.mail.send(p.email, `NERV: ${what}`, text);
    await s.db.run(sql`insert into ops_events (kind, ok, detail) values ('alert', true, ${news.map((t) => t.key).join(' ')})`);
  } catch (err) {
    s.log.error({ err }, 'the administrators could not be told');
    await s.db.run(sql`insert into ops_events (kind, ok, detail) values ('alert', false, ${`The mail server did not take it: ${(err as Error).message.slice(0, 200)}`})`);
  }
}
