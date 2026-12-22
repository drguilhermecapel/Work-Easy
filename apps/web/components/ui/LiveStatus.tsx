import React, { useEffect, useState } from 'react';
import { aoVivo as t } from '../../copy/comum/ao-vivo';

// Plan FD-07: what a waiting screen says about itself. One sentence with the state, what happens next, how old the
// data is and, after a long wait, a way to a person. Only the sentence is announced; the counter is not.

const TICK_MS = 10_000;

const ageText = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  if (seconds < 10) return t.agora;
  if (seconds < 60) return t.segundos(Math.floor(seconds / 10) * 10);
  return t.minutos(Math.floor(seconds / 60));
};

const LiveStatus: React.FC<{
  /** When the data on the screen was read. */
  updatedAt: number;
  /** What will happen, in one sentence. */
  next?: string;
  /** Shown after the wait the screen considers long. */
  help?: React.ReactNode;
}> = ({ updatedAt, next, help }) => {
  const [now, setNow] = useState(updatedAt);
  const [online, setOnline] = useState(() => navigator.onLine !== false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    const network = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
    };
  }, []);

  return (
    <div className="space-y-3">
      <div>
        <p role="status" aria-live="polite" className="text-base text-gray-700">
          {online ? [next, t.sozinha].filter(Boolean).join(' ') : t.semInternet}
        </p>
        <p className="text-base text-gray-600">{ageText(now - updatedAt)}</p>
      </div>
      {help}
    </div>
  );
};

export default LiveStatus;
