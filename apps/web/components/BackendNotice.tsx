import React, { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Info } from 'lucide-react';
import { cardSurface, simpleButton, simpleSecondaryButton } from './ui/classes';

/** Shown by screens that need the backend when the app runs in demo mode (or a feature is not configured). */
const BackendNotice: React.FC<{ title: string; children: ReactNode }> = ({ title, children }) => (
  <div className="max-w-xl mx-auto px-4 py-6">
    <div role="note" className={`${cardSurface} p-6`}>
      <h1 className="text-xl font-bold text-gray-800 flex items-center gap-2">
        <Info size={20} className="text-primary shrink-0" aria-hidden="true" /> {title}
      </h1>
      <div className="text-base text-gray-700 mt-3 space-y-2">{children}</div>
      <div className="space-y-3 mt-5">
        <Link to="/categorias" className={`${simpleButton} no-underline`}>
          Ver todos os serviços
        </Link>
        <Link to="/" className={`${simpleSecondaryButton} no-underline`}>
          Voltar ao início
        </Link>
      </div>
    </div>
  </div>
);

export default BackendNotice;
