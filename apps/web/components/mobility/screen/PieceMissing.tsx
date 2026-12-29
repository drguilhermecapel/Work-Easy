import { tela as t } from '../../../copy/corrida/tela';
import Button from '../../ui/Button';

/** In the place of a part of the ride whose file did not arrive (lib/lazyPiece.ts): the rest of the screen goes on. */
export default function PieceMissing({ what, onRetry }: { what: string; onRetry: () => void }) {
  return <div role="alert" className="space-y-2">
    <p>{t.parteFalhou(what)}</p>
    <Button type="button" variant="simpleSecondary" onClick={onRetry}>{t.abrirDeNovo}</Button>
  </div>;
}
