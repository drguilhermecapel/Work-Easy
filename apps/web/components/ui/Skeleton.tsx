import React from 'react';

/**
 * Grey block that stands in for content that is loading. Hidden from assistive technology: the
 * screen says "Carregando…" somewhere else (PageStatus). The pulse stops under
 * prefers-reduced-motion through the global rule in index.css.
 */
const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div aria-hidden="true" className={`animate-pulse rounded-xl bg-gray-200 ${className}`} />
);

export default Skeleton;
