import { useMemo } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Which institute the teacher pages are about. Staff have one. An administrator
 * names it in the address, and every link keeps it.
 */
export function useInstitute(): { id: string | null; on: (path: string) => string } {
  const [params] = useSearchParams();
  const id = params.get('institute');
  return useMemo(() => ({ id, on: (path) => (id ? `${path}${path.includes('?') ? '&' : '?'}institute=${encodeURIComponent(id)}` : path) }), [id]);
}
