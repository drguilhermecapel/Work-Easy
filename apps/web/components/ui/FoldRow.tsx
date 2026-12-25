import React, { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { showOpened } from './showOpened';

/**
 * A row that opens in place (DD237): icon, title and an arrow, 48 px tall, closed until it is tapped. For what
 * only some people need on a simple screen; what everybody needs stays outside, in plain sight.
 */
const FoldRow: React.FC<{ title: ReactNode; icon?: ReactNode; open?: boolean; children: ReactNode }> = ({ title, icon, open, children }) => (
  // The arrow follows its own row only: a row may hold other rows. Older iPhones draw a second arrow unless told not to
  <details open={open} className="scroll-mt-20 scroll-mb-36 [&[open]>summary>svg:last-child]:rotate-180">
    <summary
      onClick={showOpened}
      className="flex min-h-12 cursor-pointer list-none items-center gap-3 px-4 py-3 text-base font-semibold text-gray-800 [&::-webkit-details-marker]:hidden">
      {icon}
      <span className="min-w-0 flex-1 break-words">{title}</span>
      <ChevronDown size={20} aria-hidden="true" className="shrink-0 text-gray-500" />
    </summary>
    {children}
  </details>
);

export default FoldRow;
