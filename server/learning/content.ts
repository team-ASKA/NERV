/** Teaching content: the question bank and one lesson per topic, both with review and history. */

import { createHash } from 'node:crypto';
import type { Config } from '../config.js';
import { join, json, sql, type Db } from '../db/index.js';
import type { Model } from '../ai/llm.js';
import type { Payer } from '../lib/usage.js';
import { showBlanks } from '../../shared/form.js';
import { cleanLesson, type LessonContent } from '../../shared/lessons.js';
import { topicById, type BankQuestion } from '../../shared/learning.js';
import { starterQuestions } from '../../shared/questionBank.js';

export interface QuestionRow {
  id: string;
  topic_id: string;
  round: 'technical' | 'core' | 'hr';
  level: number;
  text: string;
  key: string;
  source: string;
  companies: string[];
  seen_on: string | null;
  status: 'draft' | 'approved' | 'rejected';
  version: number;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface LessonRow {
  topic_id: string;
  content: LessonContent;
  notes_hash: string | null;
  source: 'ai' | 'person';
  status: 'draft' | 'approved';
  version: number;
  reviewed_at: string | null;
  updated_at: string;
}

const CACHE_MS = 60_000;

export class Content {
  private cached: { at: number; rows: BankQuestion[] } | null = null;
  private readonly writing = new Map<string, Promise<LessonRow | null>>();
  constructor(private readonly db: Db, private readonly cfg: Pick<Config, 'askDrafts'>, private readonly model: Model) {}

  /**
   * Adds starter questions that are not there yet, and brings the marking points
   * of untouched ones up to date. What a person has edited or decided stays.
   */
  async seed(): Promise<number> {
    const have = new Map((await this.db.many<Pick<QuestionRow, 'id' | 'key' | 'source' | 'status' | 'version' | 'companies'>>(sql`select id, key, source, status, version, companies from questions`)).map((r) => [r.id, r]));
    const starters = starterQuestions();
    const missing = starters.filter((q) => !have.has(q.id));
    const old = starters.filter((q) => {
      const r = have.get(q.id);
      return r && (r.key !== q.key || r.companies.join() !== (q.companies ?? []).join()) && r.source === 'starter' && r.status === 'draft' && r.version === 1;
    });
    if (missing.length)
      await this.db.run(sql`
        insert into questions (id, topic_id, round, level, text, key, source, companies) values ${join(missing.map((q) => sql`(${q.id}, ${q.topicId}, ${q.round}, ${q.level}, ${q.text}, ${q.key}, 'starter', ${[...(q.companies ?? [])]}::text[])`))}
        on conflict (id) do nothing`);
    if (old.length)
      await this.db.run(sql`
        update questions q set key = n.key, companies = n.companies, updated_at = now() from (values ${join(old.map((q) => sql`(${q.id}::text, ${q.key}::text, ${[...(q.companies ?? [])]}::text[])`))}) n (id, key, companies)
        where q.id = n.id and q.source = 'starter' and q.status = 'draft' and q.version = 1`);
    if (missing.length || old.length) this.forget();
    return missing.length;
  }

  /** Questions a student may be asked now. Drafts only outside production, so the product can be tried before review. */
  async bank(): Promise<BankQuestion[]> {
    if (!this.cached || Date.now() - this.cached.at > CACHE_MS) {
      const rows = await this.db.many<QuestionRow>(sql`select id, topic_id, round, level, text, key, companies from questions
        where status = 'approved' ${this.cfg.askDrafts ? sql`or status = 'draft'` : sql``} order by id`);
      this.cached = {
        at: Date.now(),
        rows: rows.filter((q) => topicById(q.topic_id)).map((q) => ({ id: q.id, topicId: q.topic_id, round: q.round, level: q.level, text: q.text, key: q.key, companies: q.companies })),
      };
    }
    return this.cached.rows;
  }

  forget(): void {
    this.cached = null;
  }

  private async notes(topicId: string): Promise<{ text: string; hash: string } | null> {
    const text = (await this.bank()).filter((q) => q.topicId === topicId).map((q) => `- ${showBlanks(q.text)}\n  ${q.key}`).join('\n').slice(0, 7_000);
    return text ? { text, hash: createHash('sha256').update(`${topicId}\n${text}`).digest('hex') } : null;
  }

  readLesson(topicId: string): Promise<LessonRow | null> {
    return this.db.one<LessonRow>(sql`select * from lessons where topic_id = ${topicId}`);
  }

  /** The lesson for a topic, written by the model the first time or when its notes changed. Null without approved notes. */
  async lesson(topicId: string, payer: Payer | null): Promise<LessonRow | null> {
    const inFlight = this.writing.get(topicId);
    if (inFlight) return inFlight;
    const [row, notes] = await Promise.all([this.readLesson(topicId), this.notes(topicId)]);
    // Once a person has touched it, the model never writes over it.
    if (row && (row.source === 'person' || row.status === 'approved' || !notes || row.notes_hash === notes.hash)) return row;
    if (!notes) return null;
    // A class opening the same lesson together causes one request.
    let job = this.writing.get(topicId);
    if (!job) {
      job = (async () => {
        const fresh = await this.readLesson(topicId);
        if (fresh && (fresh.source === 'person' || fresh.status === 'approved' || fresh.notes_hash === notes.hash)) return fresh;
        return this.write(topicId, notes, payer);
      })().finally(() => this.writing.delete(topicId));
      this.writing.set(topicId, job);
    }
    try {
      return await job;
    } catch (err) {
      if (row) return row; // an older lesson is better than none
      throw err;
    }
  }

  /** A new AI draft in place of whatever is there. Null without approved notes. */
  async rewrite(topicId: string): Promise<LessonRow | null> {
    const notes = await this.notes(topicId);
    return notes ? this.write(topicId, notes, null, true) : null;
  }

  private async write(topicId: string, notes: { text: string; hash: string }, payer: Payer | null, replace = false): Promise<LessonRow | null> {
    const topic = topicById(topicId);
    if (!topic) return null;
    const personal = topic.round === 'hr';
    const { value } = await this.model.json(
      `You teach Class 12 students in India preparing for merchant navy sponsorship interviews. Use simple English and short sentences. Teach only what the notes support; add no other facts, figures or rules. Explain the topic as a whole; do not answer the questions one by one. No em dashes.
${personal ? 'This topic is about the student’s own life. Never invent a story, a relative, a reason or a feeling for them. Teach them how to choose their own true example and tell it well.\n' : ''}Reply with one JSON object and nothing else: {"idea": "the main idea in 2 or 3 sentences", "points": ["3 to 5 things to remember, one short sentence each, none repeating another"], "example": "${
        personal
          ? 'the shape of a good spoken answer, 2 to 4 short sentences in the first person, with a gap in square brackets wherever the student must put a fact of their own, such as [what you did]'
          : 'the spoken answer to one likely question on this topic: 2 to 4 short sentences, starting with the answer itself, with no introduction and no quotation marks. State facts plainly with their reason. Say I only for something the student would do'
      }", "trap": "the mistake students make most often on this topic, 1 or 2 sentences"}`,
      `TOPIC: ${topic.name}\nAPPROVED NOTES:\n${notes.text}`,
      cleanLesson,
      { maxTokens: 1_200, timeoutMs: 30_000, payer },
    );
    // Now and then the model introduces the answer it was asked for alone.
    value.example = value.example.replace(/^(a |one )?(good|likely|sample|model)\b[^:."“]{0,40}:\s*/i, '').replace(/^["“]([\s\S]*)["”]$/, '$1');
    return this.db.one<LessonRow>(sql`
      insert into lessons (topic_id, content, notes_hash) values (${topicId}, ${json(value)}, ${notes.hash})
      on conflict (topic_id) do update set content = excluded.content, notes_hash = excluded.notes_hash, version = lessons.version + 1, updated_at = now(),
        source = 'ai', status = 'draft', reviewed_by = null, reviewed_at = null
        where ${replace} or (lessons.source = 'ai' and lessons.status = 'draft')
      returning *`);
  }
}
