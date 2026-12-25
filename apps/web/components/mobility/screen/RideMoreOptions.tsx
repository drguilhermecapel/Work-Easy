import { CarFront } from 'lucide-react';
import FoldRow from '../../ui/FoldRow';
import LargeChoice from '../../ui/LargeChoice';
import { tela as t } from '../../../copy/corrida/tela';

/** "Mais opções" of the single ride screen: the only way from here to driving (plan CP-01). */
export default function RideMoreOptions({ guest }: { guest: boolean }) {
  const to = guest ? '/entrar?next=%2Fmotorista' : '/motorista';
  return <div className="mx-auto w-full max-w-xl pb-8">
    <FoldRow title={t.maisOpcoes}>
      <div className="px-4 pt-2">
        <LargeChoice icon={<CarFront size={24} />} label={t.queroDirigir} description={t.queroDirigirDetalhe} to={to} />
      </div>
    </FoldRow>
  </div>;
}
