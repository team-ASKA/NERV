import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

type Load = () => Promise<{ default: ComponentType }>;
export type Page = LazyExoticComponent<ComponentType> & { load: Load };

/** A page whose code is fetched when it is first opened. Fetched once more when a phone loses the network for a moment. */
export function page(fetchIt: Load): Page {
  const load: Load = () => fetchIt().catch(() => new Promise<void>((r) => setTimeout(r, 1_000)).then(fetchIt));
  return Object.assign(lazy(load), { load });
}

/** Fetches pages before they are opened, so that they open at once. Not for people who asked their browser to save data. */
export function fetchAhead(pages: readonly Page[]): void {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  for (const p of pages) p.load().catch(() => undefined);
}

/** The page's code did not arrive: the network is down, or an update has replaced the file. */
export const notFetched = (err: Error): boolean => /dynamically imported module|Importing a module script failed|error loading dynamically/i.test(err.message);
