/** What runs in the background, and the housekeeping that keeps the tables small. */

import type { Services } from '../services.js';
import { sql, type Db } from '../db/index.js';
import { closeStale } from '../learning/interviews.js';
import { learnAbout } from '../learning/mind.js';
import { eraseUser } from '../learning/privacy.js';
import { writeReport } from '../learning/reports.js';
import { dropOldSounds } from '../learning/sound.js';
import { watch } from '../ops/watch.js';
import type { SessionPlan } from '../../shared/learning.js';
import { enqueue } from './queue.js';

export function registerJobs(s: Services): void {
  s.jobs
    .on('report', (job, stillMine) => writeReport(s.db, s.model, job.key, stillMine))
    .on('mind', (job) => learnAbout(s.db, s.model, job.key))
    .on('lesson', async (job) => void (await s.content.lesson(job.key, null)))
    // Records an interview's questions before they are needed, so they play without a wait.
    .on('clips', async (job) => {
      if (!s.speech.ready) return;
      const i = await s.db.one<{ plan: SessionPlan | null }>(sql`select plan from interviews where id = ${job.key} and status = 'active'`);
      if (i?.plan) await s.clips.prepare(Object.values(i.plan.rounds).flatMap((r) => r.slots.filter((x) => !x.personal).map((x) => ({ text: x.question, by: x.by }))));
    }, 'soon');
}

export const prepareClips = (db: Db, interviewId: string): Promise<void> => enqueue(db, 'clips', interviewId);

const KEEP = {
  jobDays: 30,
  errorDays: 30,
  opsDays: 90,
  auditDays: 730,
  clipDays: 180,
  strangerDays: 60,
};

/** Hourly. Everything here is safe to repeat and safe to miss. */
export async function housekeeping(db: Db): Promise<void> {
  await db.run(sql`delete from auth_sessions where expires_at < now()`);
  await db.run(sql`delete from user_tokens where expires_at < now() - interval '1 day'`);
  await db.run(sql`delete from login_failures where last_at < now() - interval '2 days'`);
  await db.run(sql`delete from invites where (redeemed_at is not null or revoked_at is not null or expires_at < now()) and created_at < now() - interval '90 days'`);
  await db.run(sql`delete from jobs where status = 'done' and updated_at < now() - make_interval(days => ${KEEP.jobDays})`);
  await db.run(sql`delete from server_errors where last_at < now() - make_interval(days => ${KEEP.errorDays})`);
  await db.run(sql`delete from ops_events where created_at < now() - make_interval(days => ${KEEP.opsDays})`);
  await db.run(sql`delete from audit_log where created_at < now() - make_interval(days => ${KEEP.auditDays})`);
  await dropOldSounds(db);
  await db.run(sql`delete from voice_clips where used_at < now() - make_interval(days => ${KEEP.clipDays})`);
  // Accounts made with a class link that no institute ever took in. Nobody is waiting for them any more.
  for (const u of await db.many<{ id: string }>(sql`
    select u.id from users u where u.platform_role is null and u.created_at < now() - make_interval(days => ${KEEP.strangerDays})
       and coalesce(u.last_login_at, u.created_at) < now() - make_interval(days => ${KEEP.strangerDays})
       and not exists (select 1 from members m where m.user_id = u.id) limit 200`)) await eraseUser(db, u.id);
  // Interviews opened and never answered.
  await db.run(sql`delete from interviews where counted_at is null and status = 'abandoned' and updated_at < now() - interval '14 days'`);
}

/** Starts the timers. Returns a function that stops them. */
export function schedule(s: Services): () => void {
  const safely = (name: string, work: () => Promise<unknown>) => () => {
    work().catch((err: Error) => s.log.error({ err, name }, 'scheduled work failed'));
  };
  const stale = safely('close-stale', async () => {
    await s.cet.closeLate();
    if (await closeStale(s.db)) s.jobs.kick();
  });
  const clean = safely('housekeeping', () => housekeeping(s.db));
  const look = safely('watch', () => watch(s));
  const timers = [setInterval(stale, 10 * 60_000), setInterval(clean, 60 * 60_000), setInterval(look, 10 * 60_000)];
  for (const t of timers) t.unref();
  setTimeout(stale, 15_000).unref();
  setTimeout(clean, 60_000).unref();
  return () => timers.forEach(clearInterval);
}
