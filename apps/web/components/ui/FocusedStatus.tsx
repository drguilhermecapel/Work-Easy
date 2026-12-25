import React, { useEffect, useRef } from 'react';

/**
 * What just happened, in place of what was tapped: the button or the form has left the screen, so the sentence takes
 * the focus and is never missed below or above the part that is showing.
 */
const FocusedStatus: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = '', children }) => {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <div ref={box} tabIndex={-1} role="status" className={`scroll-mt-20 space-y-3 rounded-xl bg-green-50 p-4 text-base text-green-800 focus:outline-hidden ${className}`.trim()}>
      {children}
    </div>
  );
};

export default FocusedStatus;
