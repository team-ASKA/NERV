import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

/**
 * The secret part of a link comes after a #, which browsers never send to any
 * server, so it stays out of logs. It is taken out of the address bar at once
 * and kept with this tab's history, so a reload still works.
 */
export function useCode(): [string, (code: string) => void] {
  const { hash, state, pathname } = useLocation();
  const navigate = useNavigate();
  const [code, setCode] = useState(() => {
    try {
      return decodeURIComponent(hash.slice(1)) || (state as { code?: string } | null)?.code || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    if (!hash) return;
    let found = '';
    try {
      found = decodeURIComponent(hash.slice(1));
    } catch {
      /* not one of ours */
    }
    setCode(found);
    navigate(pathname, { replace: true, state: { code: found } });
  }, [hash, navigate, pathname]);
  return [code, setCode];
}
