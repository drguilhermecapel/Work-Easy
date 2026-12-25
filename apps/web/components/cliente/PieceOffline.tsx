import React from 'react';
import { pedidoVivo as t } from '../../copy/cliente/pedidoVivo';
import Button from '../ui/Button';

/** In the place of a part of the request whose file did not arrive (lib/lazyPiece.ts). Going back and in again asks for it once more. */
const PieceOffline: React.FC<{ onBack: () => void }> = ({ onBack }) => (
  <div role="alert" className="space-y-3">
    <p className="text-base font-semibold text-gray-800">{t.semParte}</p>
    {/* The button that was tapped to get here is gone: the focus goes on to this one */}
    <Button variant="simpleSecondary" autoFocus onClick={onBack}>{t.voltar}</Button>
  </div>
);

export default PieceOffline;
