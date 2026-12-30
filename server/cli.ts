/**
 * Work done from the command line, by whoever has the server.
 *
 *   migrate                            bring the database up to date
 *   admin <email> [name]               make or promote an administrator; prints a link to set the password
 *   reset <email or mobile> [--second-factor]   prints a password link; the flag also removes the authenticator app
 *   check                              tries every service once and says what is not ready
 *   content-export <file>              approved and rejected questions of both kinds, and lessons, to a file
 *   content-import <file>              the same, into this database; newer decisions are kept
 *                                      (- instead of a file name means standard output or input)
 *   approve-all <who approved them>    marks every draft question of both kinds as approved, after a person has read them.
 *                                      The log keeps who that was
 *   prepare                            writes the missing lessons and records the questions, so that no student waits
 *   demo [--remove]                    a sample institute with invented students, or takes it away again.
 *                                      On a live site it also needs --live-site.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { issueLink } from './auth/accounts.js';
import { ConfigError, loadConfig } from './config.js';
import { approveAll, exportContent, importContent, type ContentFile } from './learning/transfer.js';
import { FolderInUse, openDb, sql } from './db/index.js';
import { migrate } from './db/migrate.js';
import { cleanEmail, cleanLogin, line } from './lib/contact.js';
import { makeLog } from './log.js';
import { checkAll } from './ops/check.js';
import { makeServices } from './services.js';
import { TOPICS } from '../shared/learning.js';

const [command, ...args] = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const [first, ...rest] = args.filter((a) => !a.startsWith('--'));
const say = (t: string) => process.stdout.write(`${t}\n`);

async function main(): Promise<number> {
  const cfg = loadConfig();
  const db = await openDb({ url: cfg.databaseUrl ?? undefined, ca: cfg.databaseCa ?? undefined, dir: `${cfg.dataDir}/pg`, poolSize: 2 });
  const link = async (userId: string) => `${cfg.publicUrl}/reset#${await issueLink(db, userId, 'reset', 24 * 60)}`;
  try {
    const applied = await migrate(db);
    switch (command) {
      case 'migrate':
        say(applied.length ? `Applied: ${applied.join(', ')}` : 'The database is up to date.');
        return 0;
      case 'admin': {
        const email = cleanEmail(first);
        if (!email) return usage('admin needs an email address');
        const name = line(rest.join(' '), 120);
        const u = await db.one<{ id: string; made: boolean }>(sql`
          insert into users (email, name, platform_role) values (${email}, ${name}, 'admin')
          on conflict (email) do update set platform_role = 'admin', disabled_at = null, updated_at = now() returning id, (xmax = 0) as made`);
        await db.run(sql`insert into audit_log (actor_name, action, detail) values ('Command line', 'account.admin', jsonb_build_object('userId', ${u!.id}::text))`);
        say(`${u!.made ? 'Created' : 'Updated'} administrator ${email}.\nOpen this within 24 hours to choose a password:\n\n  ${await link(u!.id)}\n`);
        return 0;
      }
      case 'reset': {
        const key = cleanLogin(first ?? '');
        if (!key) return usage('reset needs an email address or a mobile number');
        const u = await db.one<{ id: string }>('email' in key ? sql`select id from users where email = ${key.email}` : sql`select id from users where phone = ${key.phone}`);
        if (!u) {
          say('No account has that email or number.');
          return 1;
        }
        if (flags.has('--second-factor')) {
          await db.run(sql`update users set totp_enabled_at = null, totp_secret = null, totp_last_step = null, recovery_codes = '{}' where id = ${u.id}`);
          await db.run(sql`delete from auth_sessions where user_id = ${u.id}`);
          say('The authenticator app was removed and every browser signed out.');
        }
        await db.run(sql`insert into audit_log (actor_name, action, detail) values ('Command line', 'account.reset-link', jsonb_build_object('userId', ${u.id}::text))`);
        say(`Open this within 24 hours to choose a new password:\n\n  ${await link(u.id)}\n`);
        return 0;
      }
      case 'check': {
        const s = makeServices(cfg, db, makeLog('silent'));
        const found = await checkAll(s);
        const wide = Math.max(...found.map((f) => f.name.length)) + 2;
        const mark = { ok: 'ok  ', look: 'LOOK', fix: 'FIX ' };
        for (const f of found) say(`${mark[f.state]}  ${f.name.padEnd(wide)}${f.detail}`);
        const wrong = found.filter((f) => f.state === 'fix').length;
        say(wrong ? `\n${wrong} to fix before students can use it.` : '\nReady.');
        s.speech.close();
        return wrong ? 1 : 0;
      }
      case 'content-export': {
        if (!first) return usage('content-export needs a file name');
        const data = await exportContent(db);
        const text = JSON.stringify(data, null, 1);
        if (first === '-') {
          say(text);
          return 0;
        }
        writeFileSync(first, text);
        say(`Wrote ${data.questions.length} interview questions, ${data.tests!.length} written-test questions and ${data.lessons.length} lessons to ${first}.`);
        return 0;
      }
      case 'content-import': {
        if (!first) return usage('content-import needs a file name');
        let file: ContentFile;
        try {
          file = JSON.parse(readFileSync(first === '-' ? 0 : first, 'utf8')) as ContentFile;
        } catch (err) {
          say(`That is not a file made by content-export (${(err as Error).message}). Nothing was changed.`);
          return 1;
        }
        const r = await importContent(db, file);
        say(`Interview questions: ${r.questions} saved, ${r.questionsKept} already newer here. Written test: ${r.tests} saved, ${r.testsKept} already newer here. Lessons: ${r.lessons} saved, ${r.lessonsKept} already newer here.\nA running server picks this up within a minute.`);
        return 0;
      }
      case 'approve-all': {
        const said = line([first ?? '', ...rest].join(' '), 200);
        if (said.length < 3) return usage('approve-all needs to know who approved the questions');
        const done = await approveAll(db, said);
        say(`Approved ${done.questions} interview questions and ${done.tests} written-test questions.${done.left ? ` ${done.left} have no marking points and stay drafts.` : ''}\nA running server picks this up within a minute.`);
        return 0;
      }
      case 'prepare': {
        const s = makeServices(cfg, db, makeLog('warn'));
        try {
          let failed = 0;
          const todo = TOPICS.map((t) => t.id);
          const work = async () => {
            for (let id = todo.shift(); id; id = todo.shift())
              await s.content.lesson(id, null).catch((err: Error) => {
                failed += 1;
                say(`No lesson for ${id}: ${err.message}`);
              });
          };
          await Promise.all([work(), work(), work()]);
          const texts = (await s.content.bank()).map((q) => q.text).filter((t) => !t.includes('{'));
          if (s.speech.ready) await s.clips.prepare(texts);
          say(`Lessons: ${TOPICS.length - failed} of ${TOPICS.length} ready.${s.speech.ready ? ` Questions recorded: ${texts.length}.` : ''}`);
          return failed ? 1 : 0;
        } finally {
          await s.usage.flush();
          s.speech.close();
        }
      }
      case 'demo': {
        const { removeDemo, seedDemo } = await import('./demo/index.js');
        if (flags.has('--remove')) {
          say((await removeDemo(db)) ? 'The sample institute and everyone in it are gone.' : 'There is no sample institute here.');
          return 0;
        }
        if (cfg.production && !flags.has('--live-site')) {
          say('This is a live site. To add the sample institute here anyway, for showing people, add --live-site. Take it away later with: demo --remove');
          return 1;
        }
        say(await seedDemo(db, cfg, makeLog('warn')));
        // The learning agent reads what the two main students said, as it would have done day by day.
        const s = makeServices(cfg, db, makeLog('silent'));
        if (s.model.ready) {
          const { learnAbout } = await import('./learning/mind.js');
          await Promise.all(['arjun', 'sneha'].map(async (who) => {
            const u = await db.one<{ id: string }>(sql`select id from users where email = ${`${who}@example.com`}`);
            await learnAbout(db, s.model, u!.id).then(
              () => say(`Training ground filled for ${who}@example.com.`),
              (err: Error) => say(`The training ground of ${who}@example.com is not filled yet: ${err.message}`),
            );
          }));
          await s.usage.flush();
        }
        s.speech.close();
        return 0;
      }
      default:
        return usage();
    }
  } finally {
    await db.close();
  }
}

function usage(problem?: string): number {
  say(`${problem ? `${problem}\n\n` : ''}Commands:
  migrate
  admin <email> [name]
  reset <email or mobile> [--second-factor]
  check
  content-export <file>
  content-import <file>
  approve-all <who approved them>
  prepare
  demo [--remove]`);
  return 1;
}

main().then(
  (code) => process.exit(code),
  (err: Error) => {
    console.error(err instanceof ConfigError || err instanceof FolderInUse ? err.message : err);
    process.exit(1);
  },
);
