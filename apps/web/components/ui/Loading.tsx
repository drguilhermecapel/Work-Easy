import React from 'react';
import Skeleton from './Skeleton';
import { kit } from '../../copy/comum/kit';

/**
 * In place of a bare "Carregando…" (plan FD-06): the words are announced once by screen readers (role="status"),
 * and `lines` grey bars hold the room of what is coming so the page does not jump when it arrives.
 */
const Loading: React.FC<{ label?: string; lines?: number }> = ({ label = kit.loading, lines = 0 }) => (
  <div role="status" className="py-4">
    <p className="text-base text-gray-600">{label}</p>
    {lines > 0 && (
      <div className="mt-3 space-y-2">
        {Array.from({ length: lines }, (_, index) => (
          <Skeleton key={index} className="h-12 w-full" />
        ))}
      </div>
    )}
  </div>
);

export default Loading;
