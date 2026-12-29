import type { Area } from './rounds.js';

/** Stable: marks and lessons are stored under it. */
export function topicId(area: Area, name: string): string {
  return `${area}.${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}
