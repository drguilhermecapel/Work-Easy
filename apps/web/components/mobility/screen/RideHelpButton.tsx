import { Suspense, useState } from 'react';
import { ajuda as t } from '../../../copy/corrida/ajuda';
import { lazyPiece } from '../../../lib/lazyPiece';
import Button from '../../ui/Button';
import Loading from '../../ui/Loading';
import PieceMissing from './PieceMissing';

const RideHelpHere = lazyPiece<{ leg: string }>(() => import('./RideHelpHere'), (_, retry) => <PieceMissing what={t.titulo} onRetry={retry} />);

/** "Preciso de ajuda", which opens under itself: the ride never leaves the screen (O35). */
export default function RideHelpButton({ leg }: { leg: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant="simpleSecondary" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? t.esconder : t.botao}</Button>
    {open && <Suspense fallback={<Loading lines={2} />}><RideHelpHere leg={leg} /></Suspense>}
  </>;
}
