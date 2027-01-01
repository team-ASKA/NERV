/** Every question the written test begins with. All of them are drafts until a person has approved them. */

import type { Subject } from './papers.js';
import { cetTopic } from './topics.js';
import { FAMILIES } from './made.js';
import { PHYSICS } from './written/physics.js';
import { MATHS } from './written/maths.js';
import { CHEMISTRY } from './written/chemistry.js';
import { ENGLISH } from './written/english.js';
import { GK } from './written/gk.js';
import { APTITUDE } from './written/aptitude.js';
import { PYQ } from './written/pyq.js';

/** Level, question, the right answer, three wrong ones, and why. */
export type Written = readonly [level: 1 | 2 | 3, text: string, right: string, a: string, b: string, c: string, why: string];

export interface CetStarter {
  id: string;
  topicId: string;
  subject: Subject;
  level: number;
  text: string;
  /** The right one stands first here. Each student sees them in an order of their own. */
  options: [string, string, string, string];
  solution: string;
  /** Questions that differ only in their figures share one. */
  family: string;
  source: 'written' | 'made';
}

const slug = (s: string): string => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
};

let made: CetStarter[] | null = null;
export function cetStarters(): readonly CetStarter[] {
  if (made) return made;
  const out: CetStarter[] = [];
  for (const [subject, topics] of [
    ['physics', PHYSICS], ['maths', MATHS], ['chemistry', CHEMISTRY], ['english', ENGLISH], ['gk', GK], ['aptitude', APTITUDE],
    ['physics', PYQ.physics], ['maths', PYQ.maths], ['chemistry', PYQ.chemistry], ['english', PYQ.english], ['gk', PYQ.gk], ['aptitude', PYQ.aptitude],
  ] as const) {
    for (const [name, list] of Object.entries(topics)) {
      for (const [level, text, right, a, b, c, why] of list) {
        // The same words can stand over other options, so both decide the id.
        const id = `${subject}.${name}.${slug(`${text}\n${right}`)}`;
        out.push({ id, topicId: `${subject}.${name}`, subject, level, text, options: [right, a, b, c], solution: why, family: id, source: 'written' });
      }
    }
  }
  for (const f of FAMILIES) {
    for (let i = 0; i < f.count; i++) {
      const q = f.make(i);
      out.push({ id: `${f.topic}.${f.name}.${i + 1}`, topicId: f.topic, subject: cetTopic(f.topic)!.subject, level: f.level, text: q.text, options: [q.right, ...q.wrong], solution: q.solution, family: `${f.topic}.${f.name}`, source: 'made' });
    }
  }
  return (made = out);
}
