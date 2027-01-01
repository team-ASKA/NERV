/**
 * Is this installation ready for a class? Every service is really used, once,
 * and each answer is a sentence a person can act on. Run by `check` on the
 * command line and by the button on the Health page.
 */

import { statfs } from 'node:fs/promises';
import { aiFetch, deadline } from '../ai/http.js';
import { meaning } from '../ai/aws.js';
import { DAILY, GONE, placesOf, post } from '../ai/llm.js';
import { sql } from '../db/index.js';
import { pending } from '../db/migrate.js';
import type { Services } from '../services.js';
import { HEAR_RATE, SPEAK_RATE, SpeechError } from '../voice/speech.js';
import { canFill } from '../../shared/cet/engine.js';
import { PAPERS, type Subject } from '../../shared/cet/papers.js';
import { AREAS } from '../../shared/rounds.js';
import { QUESTIONS_A_WEEK, SESSION_KINDS, courseTopics, shortRounds } from '../../shared/learning.js';
import { COURSES } from '../../shared/syllabus.js';
import type { Finding } from '../../shared/views.js';

type Parts = Pick<Services, 'cfg' | 'db' | 'speech' | 'mail'>;

/** A whole short reply. Bedrock takes 300 to 600. */
const SLOW_MS = 1_500;
const BACKUP_HOURS = 36;
const RESTORE_DAYS = 10;

const ROUND_NAME = { technical: 'fundamentals', core: 'ship and safety', hr: 'personal interview' } as const;
const why = (err: unknown): string => {
  const e = err as { message?: string; cause?: { code?: string }; code?: string } | null;
  return (e?.cause?.code ?? e?.code ?? e?.message ?? 'unknown problem').toString().slice(0, 160);
};
const ms = (from: number) => Math.round(performance.now() - from);

export async function checkAll(s: Parts): Promise<Finding[]> {
  const run = async (name: string, work: () => Promise<Finding | Finding[]>): Promise<Finding[]> => {
    try {
      return [await work()].flat();
    } catch (err) {
      return [{ name, state: 'fix', detail: why(err) }];
    }
  };
  const all = await Promise.all([
    run('Database', () => database(s)),
    run('Questions', () => questions(s)),
    run('Written test', () => written(s)),
    run('Administrator', () => administrator(s)),
    run('AI model', () => models(s)),
    run('Voice', () => voice(s)),
    run('Email', () => email(s)),
    run('Backups', () => backups(s)),
    run('Address', () => address(s)),
    run('Server', () => server()),
  ]);
  return all.flat();
}

async function database({ db, cfg }: Parts): Promise<Finding> {
  // So that opening a connection is not counted.
  await db.one(sql`select 1 as ok`);
  const started = performance.now();
  const r = await db.one<{ version: string; now: string; superuser: boolean; sealed: boolean | null }>(sql`
    select current_setting('server_version') as version, now() as now, (select rolsuper from pg_roles where rolname = current_user) as superuser,
           (select ssl from pg_stat_ssl where pid = pg_backend_pid()) as sealed`);
  const took = ms(started);
  const waiting = await pending(db);
  const apart = Math.abs(Date.parse(r!.now) - Date.now());
  const name = 'Database';
  if (waiting.length) return { name, state: 'fix', detail: `Not up to date: ${waiting.join(', ')}. Restart the app, or run the migrate command.` };
  if (apart > 20_000) return { name, state: 'fix', detail: `Its clock and this server’s are ${Math.round(apart / 1000)} seconds apart. Authenticator codes will fail.` };
  if (db.kind === 'pglite') return { name, state: 'ok', detail: 'The built-in development database.' };
  if (cfg.databaseElsewhere && !r!.sealed) return { name, state: 'fix', detail: 'It is not on this server, and the connection to it is not encrypted. Put sslmode=verify-full in DATABASE_URL.' };
  if (r!.superuser) return { name, state: 'look', detail: `Postgres ${r!.version.split(' ')[0]}, but the app signs in as a superuser. Give it a user of its own.` };
  return { name, state: took > 60 ? 'look' : 'ok', detail: `Postgres ${r!.version.split(' ')[0]}, up to date, answered in ${took} ms.${took > 60 ? ' That is slow: keep the database in the same place as the app.' : ''}` };
}

async function questions({ db, cfg }: Parts): Promise<Finding> {
  const rows = await db.many<{ id: string; topic_id: string; round: 'technical' | 'core' | 'hr'; level: number; text: string; key: string; status: string }>(sql`
    select id, topic_id, round, level, text, key, status from questions where status <> 'rejected'`);
  const approved = rows.filter((q) => q.status === 'approved').map((q) => ({ id: q.id, topicId: q.topic_id, round: q.round, level: q.level, text: q.text, key: q.key }));
  const short = new Set(COURSES.flatMap((c) => shortRounds(approved, c.id)).map((r) => ROUND_NAME[r]));
  const name = 'Questions';
  if (short.size) {
    const start = `${cfg.production ? 'Interviews' : 'This computer asks drafts too, but on a live site interviews'} cannot start until more are approved for: ${[...short].join(', ')}.`;
    return { name, state: cfg.production ? 'fix' : 'look', detail: `${approved.length} of ${rows.length} are approved. ${start}` };
  }
  const fewest = Math.min(...AREAS.map((r) => approved.filter((q) => q.round === r).length));
  if (fewest < 4 * SESSION_KINDS.drill.rounds.technical!.main) return { name, state: 'look', detail: `${approved.length} approved. Interviews can start, but the smallest round has only ${fewest}, so students will soon hear the same ones.` };
  const own = Math.min(...COURSES.map((c) => {
    const topics = new Set(courseTopics(c.id).map((t) => t.id));
    return approved.filter((q) => topics.has(q.topicId)).length;
  }));
  const weeks = Math.floor(own / QUESTIONS_A_WEEK);
  return { name, state: weeks ? 'ok' : 'look', detail: `${approved.length} approved. A student hears ${QUESTIONS_A_WEEK} a week, so the same ones begin to come back ${weeks ? `after about ${weeks} ${weeks === 1 ? 'week' : 'weeks'}` : 'in the first week'}.` };
}

/** A paper opens as soon as enough questions of every subject are approved. */
async function written({ db, cfg }: Parts): Promise<Finding> {
  const rows = await db.many<{ id: string; topic_id: string; subject: Subject; family: string; status: string }>(sql`select id, topic_id, subject, family, status from cet_questions where status <> 'rejected'`);
  const approved = rows.filter((q) => q.status === 'approved').map((q) => ({ id: q.id, topicId: q.topic_id, subject: q.subject, family: q.family }));
  const closed = PAPERS.filter((p) => !canFill(approved, p.counts)).map((p) => p.name);
  const name = 'Written test';
  const have = `${approved.length} of ${rows.length} questions are approved.`;
  if (!closed.length) return { name, state: 'ok', detail: `${have} Every paper can be taken.` };
  // Interviews do not need it.
  return { name, state: 'look', detail: `${have} ${cfg.production ? 'These cannot be taken yet' : 'This computer uses drafts too, but on a live site these could not be taken'}: ${closed.join('; ')}. Approve more on the page Test questions.` };
}

async function administrator({ db, cfg }: Parts): Promise<Finding> {
  const r = await db.one<{ all: number; ready: number; safe: number }>(sql`
    select count(*)::int as all, count(password_hash)::int as ready, count(*) filter (where password_hash is not null and totp_enabled_at is not null)::int as safe
      from users where platform_role = 'admin' and disabled_at is null`);
  const name = 'Administrator';
  if (!r!.all) return { name, state: cfg.production ? 'fix' : 'look', detail: 'There is none yet. Make one with the admin command and an email address.' };
  if (!r!.ready) return { name, state: 'fix', detail: 'The account exists but its password was never chosen. Run the admin command again for a new link.' };
  if (cfg.adminMfa && !r!.safe) return { name, state: 'look', detail: 'Nobody has set up an authenticator app yet. It is asked for at the next sign-in.' };
  return { name, state: 'ok', detail: r!.ready === 1 ? 'One. Add a second person, so that a lost phone does not lock everyone out.' : `${r!.ready} can sign in.` };
}

async function models({ cfg }: Parts): Promise<Finding[]> {
  const a = cfg.ai;
  const places = placesOf(a);
  if (!places.length) return [{ name: 'AI model', state: a.geminiKey ? 'look' : 'fix', detail: a.geminiKey ? 'AWS_REGION is not set. Gemini will be used for everything, and replies will be slower.' : 'AWS_REGION is not set, so interviews cannot run.' }, ...(await gemini(a, 0))];
  const out: Finding[] = [];
  for (const [i, place] of places.entries()) {
    // The first one has to work. What stands behind it is good to have.
    const bad = i === 0 ? 'fix' : 'look';
    const uses = new Map<string, string>();
    for (const [model, use] of [[place.live[0]!, 'live replies'], [place.calm[0]!, 'reports'], ...place.live.map((m) => [m, 'spare'] as const)] as const) if (!uses.has(model)) uses.set(model, use);
    out.push(...(await Promise.all([...uses].map(async ([model, use]): Promise<Finding> => {
      const name = `AI model, ${i ? 'second provider, ' : ''}${use}`;
      let started = performance.now();
      const ask = () =>
        post(place, { model, messages: [{ role: 'user', content: 'Answer with the word ready.' }], max_completion_tokens: 200 } as { model: string }, deadline(12_000)).catch((err: unknown) => (meaning(err) === 'refused' ? place.check : why(err)));
      let res = await ask();
      if (typeof res === 'string') {
        // One lost packet is not a broken service.
        started = performance.now();
        res = await ask();
      }
      if (typeof res === 'string') return { name, state: bad, detail: `${model} could not be reached: ${res}.` };
      const took = ms(started);
      const said = await res.text().catch(() => '');
      // Those that have to be asked for first, such as GPT-6 Luna.
      if (place.id === 'bedrock' && !res.ok && GONE.test(said)) return { name, state: use === 'spare' ? 'look' : bad, detail: `${place.name} does not offer ${model} to this account yet. Other models answer until then.` };
      if (res.status === 401 || res.status === 403) return { name, state: bad, detail: place.id === 'bedrock' ? place.check : `${place.name} refused the key, or does not let this account use ${model}.` };
      if (res.status === 429) return { name, state: bad, detail: DAILY.test(said) ? `${model} has used up what the ${place.name} account allows in a day. Until tomorrow slower models answer, or none.` : `${model} is at its limit now, before any student has used it. Raise the limits of the ${place.name} account.` };
      const code = /"code":"([^"]+)"/.exec(said)?.[1];
      if (!res.ok) return { name, state: use === 'spare' ? 'look' : bad, detail: `${model} answered with an error (${res.status}${code ? `, ${code}` : ''}).` };
      if (use === 'live replies' && took > SLOW_MS) return { name, state: 'look', detail: `${model} answered in ${took} ms. Students will hear a pause before each reply. A smaller model is quicker.` };
      return { name, state: 'ok', detail: `${model} answered in ${took} ms.` };
    }))));
  }
  out.push(...(await gemini(a, places.length)));
  return out;
}

async function gemini(a: Parts['cfg']['ai'], before: number): Promise<Finding[]> {
  const name = 'AI model, last resort';
  if (!a.geminiKey) return before === 1 ? [{ name, state: 'ok', detail: `No Gemini key. If ${a.awsRegion ? 'Amazon Bedrock' : 'the model service'} is down as a whole, interviews stop until it is back.` }] : [];
  const res = await aiFetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(a.geminiModel)}`, { headers: { 'x-goog-api-key': a.geminiKey }, signal: deadline(8_000) }).catch(() => null);
  await res?.body?.cancel();
  return [res?.ok ? { name, state: 'ok', detail: `${a.geminiModel} is available if the others fail.` } : { name, state: 'look', detail: `${a.geminiModel} did not answer (${res?.status ?? 'no connection'}). Nothing takes over if the others fail.` }];
}

/** 24 kHz to 16 kHz, two samples for every three. Good enough for the service to hear itself. */
function slower(pcm: Buffer): Buffer {
  const from = new Int16Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + (pcm.length & ~1)));
  const step = SPEAK_RATE / HEAR_RATE;
  const to = new Int16Array(Math.floor(from.length / step));
  for (let i = 0; i < to.length; i++) {
    const at = i * step;
    const j = Math.floor(at);
    to[i] = Math.round(from[j]! + ((from[j + 1] ?? from[j]!) - from[j]!) * (at - j));
  }
  return Buffer.from(to.buffer);
}

/** The interviewer says a sentence and the transcriber has to understand it. */
async function voice({ speech, cfg }: Parts): Promise<Finding[]> {
  if (!speech.ready) return [{ name: 'Voice', state: 'fix', detail: 'Neither SARVAM_API_KEY nor AWS_REGION is set, so the interviewer can neither speak nor hear.' }];
  const provider = cfg.ai.sarvamKey ? `Sarvam (${cfg.ai.sarvamTtsModel} / ${cfg.ai.sarvamSttModel})` : 'Amazon';
  // Whatever failed earlier may have been put right a moment ago.
  speech.askAgain();
  await speech.warm();
  const out: Finding[] = [];
  const parts: Buffer[] = [];
  const started = performance.now();
  let first = 0;
  try {
    for await (const b of speech.say('Good morning. Why does a steel ship float?')) {
      first ||= ms(started);
      parts.push(b);
    }
  } catch (err) {
    if (err instanceof SpeechError && err.refused) return [{ name: 'Speaking and hearing', state: 'fix', detail: `${err.message} Until then only recorded questions have the interviewer’s voice, and the browser reads out the rest.` }];
    return [{ name: 'Speaking', state: 'fix', detail: `The voice did not answer: ${why(err)}.` }];
  }
  if (!parts.length) return [{ name: 'Speaking', state: 'fix', detail: 'The voice answered without any sound.' }];
  const slowMs = cfg.ai.sarvamKey ? 1_200 : 700;
  out.push({ name: 'Speaking', state: first > slowMs ? 'look' : 'ok', detail: `${provider}: first sound after ${first} ms.${first > slowMs ? ' That is slow.' : ''}` });

  const pcm = Buffer.concat([slower(Buffer.concat(parts)), Buffer.alloc(HEAR_RATE / 2)]);
  const h = speech.hear({});
  for (let i = 0; i < pcm.length; i += HEAR_RATE / 2) h.push(pcm.subarray(i, i + HEAR_RATE / 2));
  const ended = performance.now();
  const words = await h.end();
  out.push(
    /ship/i.test(words) && /float/i.test(words)
      ? { name: 'Hearing', state: 'ok', detail: `Understood a spoken sentence ${ms(ended)} ms after it ended.` }
      : { name: 'Hearing', state: 'fix', detail: words ? `A spoken sentence came back wrong: “${words.slice(0, 100)}”.` : 'A spoken sentence came back empty.' },
  );
  return out;
}

async function email({ mail, cfg }: Parts): Promise<Finding> {
  if (!mail.on) return { name: 'Email', state: 'look', detail: 'Not set up. Everything works, but staff have to hand over join and password links themselves.' };
  await mail.verify();
  return { name: 'Email', state: 'ok', detail: `The mail server accepted the sign-in. Mail comes from ${cfg.mailFrom}.` };
}

export async function backups({ db, cfg }: Pick<Parts, 'db' | 'cfg'>): Promise<Finding[]> {
  if (!cfg.production) return [];
  if (cfg.databaseElsewhere) return [{ name: 'Backups', state: 'look', detail: 'The database is not on this server, so its provider makes the backups. Make sure that they are switched on there.' }];
  const rows = await db.many<{ kind: string; ok: boolean; detail: string; created_at: string; good_at: string | null }>(sql`
    select distinct on (kind) kind, ok, detail, created_at, (select max(created_at) from ops_events g where g.kind = e.kind and g.ok) as good_at
      from ops_events e where kind in ('backup','restore') order by kind, created_at desc`);
  const b = rows.find((r) => r.kind === 'backup');
  const t = rows.find((r) => r.kind === 'restore');
  const hours = (at: string | null | undefined) => (at ? (Date.now() - Date.parse(at)) / 3_600_000 : Infinity);
  const out: Finding[] = [];
  if (!b) out.push({ name: 'Backups', state: 'fix', detail: 'None has been made yet. Make one now with the backup command.' });
  else if (hours(b.good_at) > BACKUP_HOURS) out.push({ name: 'Backups', state: 'fix', detail: `The last good one is ${Number.isFinite(hours(b.good_at)) ? `${Math.round(hours(b.good_at))} hours old` : 'missing'}. Last message: ${b.detail || 'none'}.` });
  else out.push({ name: 'Backups', state: b.ok ? 'ok' : 'look', detail: `Last good one ${Math.round(hours(b.good_at))} hours ago. ${b.detail}`.trim() });
  if (!t) out.push({ name: 'Restore test', state: 'look', detail: 'No backup has been tried yet. That happens by itself after the next one.' });
  else out.push({ name: 'Restore test', state: t.ok && hours(t.created_at) < RESTORE_DAYS * 24 ? 'ok' : 'fix', detail: `${t.ok ? 'Passed' : 'Failed'} ${Math.round(hours(t.created_at) / 24)} days ago. ${t.detail}`.trim() });
  return out;
}

export async function address({ cfg }: { cfg: Pick<Parts['cfg'], 'production' | 'publicUrl'> }): Promise<Finding[]> {
  if (!cfg.production) return [];
  const name = 'Address';
  try {
    const res = await fetch(`${cfg.publicUrl}/healthz`, { signal: AbortSignal.timeout(8_000), redirect: 'manual' });
    const ours = res.ok && (await res.text()).includes('"ok":true');
    // Our own proxy takes these two headers away, so whoever sent one stands in front of it.
    const other = res.headers.get('server') ?? res.headers.get('via');
    if (!ours) return [{ name, state: 'fix', detail: `${cfg.publicUrl} is answered by something else (${[other?.slice(0, 60), res.status].filter(Boolean).join(', ')}). Does the domain point at this server? At Cloudflare it has to be set to “DNS only”.` }];
    if (other) return [{ name, state: 'look', detail: `Something stands in front of this server (${other.slice(0, 60)}). All visitors seem to come from the same few addresses, so one person guessing passwords can keep others from signing in, and the voice takes a detour. At Cloudflare, set the domain to “DNS only”.` }];
    return [{ name, state: 'ok', detail: `${cfg.publicUrl} reaches this app, with a valid certificate.` }];
  } catch (err) {
    return [{ name, state: 'look', detail: `${cfg.publicUrl} could not be opened from the server itself (${why(err)}). Open it in a browser to be sure.` }];
  }
}

export async function server(): Promise<Finding> {
  const disk = await statfs('/').catch(() => null);
  const name = 'Server';
  const node = `Node ${process.version.slice(1)}`;
  if (!disk) return { name, state: 'ok', detail: `${node}.` };
  const free = (disk.bavail * disk.bsize) / 1e9;
  const share = disk.bavail / Math.max(1, disk.blocks);
  return { name, state: free < 3 ? 'fix' : share < 0.12 ? 'look' : 'ok', detail: `${node}, ${free.toFixed(0)} GB of disk free (${Math.round(share * 100)}%).${free < 3 ? ' The database stops when the disk is full.' : ''}` };
}
