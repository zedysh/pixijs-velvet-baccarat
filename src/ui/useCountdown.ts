import { useEffect, useState } from 'react';

/**
 * Milliseconds left until `closesAt` (epoch ms on the local clock), refreshed ten times a
 * second while `active`. Only the small component that calls this re-renders at that rate.
 */
export function useCountdown(closesAt: number, active: boolean): number {
  const [left, setLeft] = useState(() => Math.max(0, closesAt - Date.now()));
  useEffect(() => {
    if (!active) return;
    const read = () => setLeft(Math.max(0, closesAt - Date.now()));
    read();
    const id = setInterval(read, 100);
    return () => clearInterval(id);
  }, [closesAt, active]);
  return active ? left : 0;
}
