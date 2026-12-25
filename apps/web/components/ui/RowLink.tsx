import React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';

/** One line of a list that opens a page: the whole row is the target, 48 px tall. `state` goes along, not in the address. */
const RowLink: React.FC<{ to: string; label: string; state?: object }> = ({ to, label, state }) => (
  <Link
    to={to}
    state={state}
    className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 text-base font-medium text-gray-800 hover:bg-gray-50"
  >
    {label}
    <ChevronRight size={20} className="shrink-0 text-gray-500" aria-hidden="true" />
  </Link>
);

export default RowLink;
