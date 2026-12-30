/**
 * The map of what a student knows. The topics and how they build on one another
 * are the same for everybody and stand here. The ideas under each topic are the
 * student's own: the learning agent (server/learning/mind.ts) finds them in what
 * they said. Pure, like the rest of `shared/`.
 */

import { standing, topicById, type Mastery } from './learning.js';
import { topicId } from './topicId.js';

export type IdeaState = 'solid' | 'shaky' | 'gap';

/** One new look at an idea moves it halfway, so a single lucky answer does not settle it. */
const TARGET: Record<IdeaState, number> = { solid: 1, shaky: 0.45, gap: 0 };
export const firstStrength = (seen: IdeaState): number => ({ solid: 0.8, shaky: 0.45, gap: 0.1 })[seen];
export const nextStrength = (now: number, seen: IdeaState): number => now + 0.5 * (TARGET[seen] - now);
export const stateOf = (strength: number): IdeaState => (strength >= 0.65 ? 'solid' : strength >= 0.3 ? 'shaky' : 'gap');

const t = (n: string) => topicId('technical', n);
const c = (n: string) => topicId('core', n);
const h = (n: string) => topicId('hr', n);

/** [what comes first, what builds on it]. A weak topic is often weak because of the one under it. */
export const BUILDS_ON: ReadonlyArray<readonly [string, string]> = [
  [t('laws of motion and gravity'), t('forces, moments and stability')],
  [t('laws of motion and gravity'), t('mechanical aptitude')],
  [t('quick maths'), t('speed, distance and simple calculation')],
  [t('quick maths'), t('direction, angles and the globe')],
  [t('pressure and fluids'), t('buoyancy and floating')],
  [t('pressure and fluids'), t('pumps and refrigeration')],
  [t('buoyancy and floating'), t('forces, moments and stability')],
  [t('heat and boiling'), t('heat engines')],
  [t('heat and boiling'), t('pumps and refrigeration')],
  [t('heat engines'), t('marine diesel engines')],
  [t('electricity'), t('electrical machines and supply')],
  [t('electricity'), t('motors, generators and transformers')],
  [t('electrical machines and supply'), t('motors, generators and transformers')],
  [t('direction, angles and the globe'), c('bridge equipment')],
  [t('direction, angles and the globe'), c('seas, straits and canals')],
  [t('corrosion and everyday chemistry'), c('fire on board')],
  [t('heat and boiling'), c('fire on board')],
  [t('buoyancy and floating'), c('basic ship language')],
  [t('forces, moments and stability'), c('ship types and cargo')],
  [t('heat engines'), c('the engine room')],
  [t('spoken English and clear explanation'), h('introduction')],
  [c('basic ship language'), c('ship types and cargo')],
  [c('basic ship language'), c('bridge equipment')],
  [c('departments and ranks on board'), c('the engine room')],
  [c('departments and ranks on board'), c('watchkeeping and fatigue')],
  [c('departments and ranks on board'), c('an unsafe instruction from a senior')],
  [c('departments and ranks on board'), h('the chosen department')],
  [c('seas, straits and canals'), c('the coast and ports of India')],
  [c('ship types and cargo'), c('shipping today')],
  [c('protecting the sea'), c('the main conventions')],
  [c('fire on board'), c('enclosed space safety')],
  [c('merchant navy and Indian Navy'), h('why the merchant navy')],
  [c('owning a mistake'), h('pressure and failure')],
  [c('shipping today'), h('knowledge of the company')],
  [h('introduction'), h('strengths and weaknesses')],
  [h('family and home'), h('family support')],
  [h('family support'), h('months away from home')],
  [h('school, marks and subjects'), h('the chosen department')],
  [h('hobbies and interests'), h('strengths and weaknesses')],
  [h('discipline and authority'), c('an unsafe instruction from a senior')],
  [h('why the merchant navy'), h('long-term commitment')],
  [h('why the merchant navy'), h('money and motives')],
  [h('pressure and failure'), h('plan if not selected')],
];

export interface IdeaSeen {
  topicId: string;
  strength: number;
}

/** 0 when all is well, more the more it needs work. An idea they lack counts even before three answers judge the topic. */
export function need(id: string, mastery: ReadonlyMap<string, Mastery>, ideas: readonly IdeaSeen[], now = Date.now()): number {
  const m = mastery.get(id);
  const open = ideas.filter((i) => i.topicId === id && stateOf(i.strength) !== 'solid');
  const s = standing(m);
  let n = open.reduce((sum, i) => sum + (stateOf(i.strength) === 'gap' ? 1 : 0.5), 0);
  if (s === 'weak') n += 2;
  else if (s === 'early' && m!.score < 0.5) n += 1;
  if (n > 0 && topicById(id)?.safety) n += 1.5;
  if (m?.dueAt && Date.parse(m.dueAt) <= now && s !== 'strong') n += 0.5;
  return n;
}

export interface Candidate {
  topicId: string;
  need: number;
  /** Set when this is not weak only by itself: these weak topics stand on it. */
  under: string[];
}

/** What to work on, most useful first. A weak topic that others stand on comes before them. */
export function candidates(topics: readonly string[], mastery: ReadonlyMap<string, Mastery>, ideas: readonly IdeaSeen[], now = Date.now()): Candidate[] {
  const own = new Set(topics);
  const needs = new Map(topics.map((id) => [id, need(id, mastery, ideas, now)]));
  return topics
    .map((id) => {
      const under = BUILDS_ON.filter(([a, b]) => a === id && own.has(b) && needs.get(b)! >= 1).map(([, b]) => b);
      const self = needs.get(id)!;
      return { topicId: id, need: self > 0 ? self + under.length * 0.75 : 0, under };
    })
    .filter((x) => x.need >= 1)
    .sort((a, b) => b.need - a.need || a.topicId.localeCompare(b.topicId))
    .slice(0, 8);
}
