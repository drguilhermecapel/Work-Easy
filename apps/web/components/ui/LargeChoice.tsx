import React, { ReactNode } from 'react';
import { Link } from 'react-router-dom';

const cardClass =
  'flex w-full min-h-16 items-center gap-4 rounded-2xl border border-gray-200 bg-white p-4 text-left hover:border-primary hover:shadow-md transition-shadow';

/**
 * A big card for one of few choices (plan FD-06): "Preciso de um serviço", "Quero trabalhar". The icon never comes
 * without its words, and the whole card is the target. With `to` it is a link; otherwise a button.
 */
const LargeChoice: React.FC<
  { icon: ReactNode; label: string; description?: string } & ({ to: string; onClick?: never } | { onClick: () => void; to?: never })
> = ({ icon, label, description, to, onClick }) => {
  const body = (
    <>
      <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        {icon}
      </span>
      <span className="flex flex-col">
        <span className="text-lg font-bold text-gray-800">{label}</span>
        {description && <span className="text-base text-gray-600">{description}</span>}
      </span>
    </>
  );
  return to ? (
    <Link to={to} className={cardClass}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cardClass}>
      {body}
    </button>
  );
};

export default LargeChoice;
