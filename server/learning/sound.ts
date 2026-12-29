/**
 * The sound of a student's answers, kept for a while where the institute wants
 * it, so that a teacher can hear what a mark was given for. Never a picture.
 *
 * Stored as it came in: ADPCM packets at 16 kHz, 8 kB for each second.
 */

import { sql, type Db } from '../db/index.js';
import { joinPackets } from '../voice/clips.js';
import { HEAR_RATE } from '../voice/speech.js';
import { adpcmSamples } from '../../shared/adpcm.js';
import type { SessionKind } from '../../shared/learning.js';

/** How long it is kept. */
export const SOUND_DAYS = 30;
/** Only the full interviews, and the second tries that are compared with them. Drills would fill the disk. */
export const keepsSound = (wanted: boolean, kind: SessionKind): boolean => wanted && (kind === 'mock' || kind === 'panel' || kind === 'retake');

/** Saves it, or replaces it when the student went on with that answer. */
export async function saveSound(db: Db, interviewId: string, turnId: string, packets: readonly Uint8Array[], cut: boolean): Promise<void> {
  const ms = Math.round((packets.reduce((n, p) => n + adpcmSamples(p), 0) / HEAR_RATE) * 1000);
  await db.run(sql`insert into answer_sounds (turn_id, interview_id, audio, ms, cut) values (${turnId}, ${interviewId}, ${joinPackets(packets)}, ${ms}, ${cut})
    on conflict (turn_id) do update set audio = excluded.audio, ms = excluded.ms, cut = excluded.cut`);
}

export interface SoundOf {
  id: string;
  round: string;
  slot: number;
  ms: number;
  cut: boolean;
}

/** Which answers of an interview can be heard, in order. */
export const soundsOf = (db: Db, interviewId: string): Promise<SoundOf[]> =>
  db.many<SoundOf>(sql`select s.turn_id as id, t.round, t.slot, s.ms, s.cut from answer_sounds s join interview_turns t on t.id = s.turn_id
    where s.interview_id = ${interviewId} order by t.created_at, t.seq`);

export const readSound = async (db: Db, interviewId: string, turnId: string): Promise<Uint8Array | null> =>
  (await db.one<{ audio: Uint8Array }>(sql`select audio from answer_sounds where turn_id = ${turnId} and interview_id = ${interviewId}`))?.audio ?? null;

export const forgetSounds = (db: Db, interviewId: string): Promise<number> => db.run(sql`delete from answer_sounds where interview_id = ${interviewId}`);

export const dropOldSounds = (db: Db): Promise<number> => db.run(sql`delete from answer_sounds where created_at < now() - make_interval(days => ${SOUND_DAYS})`);
