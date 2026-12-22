import { useEffect } from 'react';
import { newOrderCue } from '../../platform/newOrderCue';

/** News of the ride that arrive while the driver looks at the road: one sound, once, and the text (plan DM-05). */
export default function Notice({ children, className = '' }: { children: string; className?: string }) {
  useEffect(newOrderCue, []);
  return <p role="status" className={className}>{children}</p>;
}
