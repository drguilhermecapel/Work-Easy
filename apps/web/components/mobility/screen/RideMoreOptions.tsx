import { CarFront, ChevronDown } from 'lucide-react';
import LargeChoice from '../../ui/LargeChoice';
import { tela as t } from '../../../copy/corrida/tela';

/** "Mais opções" of the single ride screen: the only way from here to driving (plan CP-01). */
export default function RideMoreOptions({ guest }: { guest: boolean }) {
  const to = guest ? '/entrar?next=%2Fmotorista' : '/motorista';
  return <details className="mx-auto w-full max-w-xl px-4 pb-8">
    <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 text-base font-semibold text-gray-700">{t.maisOpcoes} <ChevronDown size={20} aria-hidden="true" /></summary>
    <div className="mt-2">
      <LargeChoice icon={<CarFront size={24} />} label={t.queroDirigir} description={t.queroDirigirDetalhe} to={to} />
    </div>
  </details>;
}
