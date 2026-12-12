import React, { ReactNode } from 'react';

/** What a list shows when it has nothing to list. */
const EmptyState: React.FC<{ children: ReactNode }> = ({ children }) => (
  <p className="text-sm text-gray-500 bg-white border border-gray-100 rounded-2xl p-5">{children}</p>
);

export default EmptyState;
