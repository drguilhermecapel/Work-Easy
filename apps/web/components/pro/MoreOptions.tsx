import React from 'react';
import { simples as t } from '../../copy/trabalho/simples';
import { showOpened } from '../ui/showOpened';
import { simpleScope } from '../ui/simpleScope';

/**
 * What a simple screen leaves out of the way (plan QT-10): closed at first, one tap to open. What was typed inside
 * stays while it is closed, and the older sections it holds read at 16 px.
 */
const MoreOptions: React.FC<{ label?: string; hint?: string; open?: boolean; children: React.ReactNode }> = ({ label = t.maisOpcoes, hint, open, children }) => (
  <details open={open} className="scroll-mt-20 scroll-mb-36">
    <summary onClick={showOpened} className="min-h-11 cursor-pointer py-2 text-base font-semibold text-primary">
      {label}
      {hint && <span className="block font-normal text-gray-600">{hint}</span>}
    </summary>
    <div className={`space-y-4 pt-2 ${simpleScope}`}>{children}</div>
  </details>
);

export default MoreOptions;
