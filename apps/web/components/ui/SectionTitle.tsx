import React, { ReactNode } from 'react';

/** Section title with an optional action on the right. */
const SectionTitle: React.FC<{ id?: string; children: ReactNode; action?: ReactNode }> = ({ id, children, action }) => (
  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
    <h2 id={id} className="text-lg font-bold text-gray-800">
      {children}
    </h2>
    {action}
  </div>
);

export default SectionTitle;
