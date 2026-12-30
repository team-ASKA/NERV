/** Larger text on every signed-in page, remembered on this device. */
const KEY = 'nerv-text';

export const largeText = (): boolean => {
  try {
    return localStorage.getItem(KEY) === 'large';
  } catch {
    return false;
  }
};

export function setLargeText(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, 'large');
    else localStorage.removeItem(KEY);
  } catch {
    // Private windows may refuse. It then lasts as long as the page.
  }
  document.documentElement.classList.toggle('large-text', on);
}
