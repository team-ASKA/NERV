/** Course dates and daily limits follow the calendar in India. */

const OFFSET = 5.5 * 3_600_000;
export const DAY = 86_400_000;

/** Today in India, as YYYY-MM-DD. */
export const indiaDate = (now = Date.now()): string => new Date(now + OFFSET).toISOString().slice(0, 10);

/** Midnight in India at the start of that day, as a UTC timestamp. */
export const indiaDayStart = (now = Date.now()): string => new Date(Date.parse(`${indiaDate(now)}T00:00:00Z`) - OFFSET).toISOString();

/** When a date begins in India. */
export const dateStart = (date: string): string => new Date(Date.parse(`${date}T00:00:00Z`) - OFFSET).toISOString();

export const isDate = (v: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

export const later = (ms: number, now = Date.now()): string => new Date(now + ms).toISOString();
