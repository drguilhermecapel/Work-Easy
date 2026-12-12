import React, { ReactNode } from 'react';

/** Small label; the caller picks the colours with `className` (for example "bg-green-100 text-green-800"). */
const Badge: React.FC<{ className?: string; children: ReactNode }> = ({ className = '', children }) => (
  <span className={`inline-block text-xs font-bold px-2 py-0.5 rounded-sm ${className}`}>{children}</span>
);

export default Badge;
