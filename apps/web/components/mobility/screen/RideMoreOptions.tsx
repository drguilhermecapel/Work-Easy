import { CarFront } from 'lucide-react';
import LargeChoice from '../../ui/LargeChoice';
import { tela as t } from '../../../copy/corrida/tela';

/** "Mais opções" of the single ride screen: the only way from here to driving (plan CP-01). */
export default function RideMoreOptions({ guest }: { guest: boolean }) {
  const to = guest ? '/entrar?next=%2Fcorridas%2Fmotorista' : '/corridas/motorista';
  return <details className="mx-auto w-full max-w-xl px-4 pb-8">
    <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold text-gray-700">{t.maisOpcoes}</summary>
    <div className="mt-2">
      <LargeChoice icon={<CarFront size={24} />} label={t.queroDirigir} description={t.queroDirigirDetalhe} to={to} />
    </div>
  </details>;
}
