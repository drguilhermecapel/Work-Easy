import React, { ReactNode } from 'react';

/**
 * The main action of a simple screen, kept in reach at the bottom while the page scrolls (plan FD-06). On phones it
 * rests just above the bottom menu; it leaves room for the iPhone home bar. Put one simpleButton in it, at most two.
 */
const ActionBar: React.FC<{ children: ReactNode; className?: string }> = ({ children, className = '' }) => (
  <div
    className={`sticky bottom-0 max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-30 -mx-4 border-t border-gray-200 bg-white px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-col gap-2 ${className}`.trim()}
  >
    {children}
  </div>
);

export default ActionBar;
