import React from 'react';
import { Eye } from 'lucide-react';
import { previa } from '../copy/comum/previa';

/**
 * Strip at the top of every screen of a preview build (plan FD-02): the owner sees at a glance that the
 * link runs against the rehearsal project, with test data. Shown only when the build sets VITE_PREVIEW=1;
 * AppShell also gates it with the same build-time constant, so a production build does not ship it.
 * It stays in the page flow (like DemoBanner) instead of covering the sticky Navbar.
 */
const PreviewBanner: React.FC = () => {
  if (import.meta.env.VITE_PREVIEW !== '1') return null;
  return (
    <aside aria-label={previa.rotulo} data-preview-banner="">
      <div
        role="note"
        className="bg-gray-900 text-white text-sm text-center px-4 py-2 flex items-center justify-center gap-2 print:hidden"
      >
        <Eye size={16} className="shrink-0" aria-hidden="true" />
        <span>
          <strong>{previa.faixa}</strong> {previa.detalhe}
        </span>
      </div>
    </aside>
  );
};

export default PreviewBanner;
