import React, { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { simpleButton } from './classes';

type Action = { label: string } & ({ to: string; onClick?: never } | { onClick: () => void; to?: never });

/**
 * What a list shows when it has nothing to list. The old form takes only `children`; the simple one (plan FD-06)
 * says what is missing (`title`), what will make it appear (`text`) and gives one way forward (`action`).
 */
const EmptyState: React.FC<{ children?: ReactNode; title?: string; text?: string; action?: Action }> = ({
  children,
  title,
  text,
  action,
}) => {
  if (!title) {
    return <p className="text-sm text-gray-500 bg-white border border-gray-100 rounded-2xl p-5">{children}</p>;
  }
  return (
    <div className="bg-white border border-gray-100 rounded-2xl p-5 text-center">
      <h2 className="text-lg font-bold text-gray-800">{title}</h2>
      {text && <p className="mt-1 text-base text-gray-600">{text}</p>}
      {children}
      {action && (
        <div className="mt-4">
          {action.to ? (
            <Link to={action.to} className={simpleButton}>
              {action.label}
            </Link>
          ) : (
            <button type="button" className={simpleButton} onClick={action.onClick}>
              {action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default EmptyState;
