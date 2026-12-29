import { useEffect } from 'react';

/** Names the browser tab, and so what a screen reader announces on arriving. */
export function usePageTitle(title: string | null | undefined): void {
  useEffect(() => {
    if (title) document.title = title === 'NERV' ? title : `${title} | NERV`;
  }, [title]);
}
