/** Light or dark inside NERV, remembered on this device. The front page is a night and stays one. */
import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'nerv-look';
const heard = new Set<() => void>();
let now: Theme = 'light';
try {
  if (localStorage.getItem(KEY) === 'dark') now = 'dark';
} catch {
  // Private windows may refuse. It then lasts as long as the page.
}

/** Puts the look on the page that is open. */
export function dress(path = window.location.pathname): void {
  const light = now === 'light' && path !== '/';
  document.documentElement.classList.toggle('light', light);
  if (path !== '/') document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#F3F2FA' : '#080808');
}
export function setTheme(t: Theme): void {
  now = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    // As above.
  }
  dress();
  heard.forEach((f) => f());
}
const listen = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};
export const useTheme = (): Theme => useSyncExternalStore(listen, () => now);
