import { CheckCircle2, Circle, Hand } from 'lucide-react';
import { portoes as t } from '../../copy/admin/portoes';
import { useAsync } from '../../lib/useAsync';
import { getLiquidityGates } from '../../services/admin';
import { gateLevels, type GateItem } from './gateLevels';
import ErrorAlert from '../ErrorAlert';
import Loading from '../ui/Loading';

// The scoreboard of the 4 gate levels of O08 (plan LO-06), on the Painel.

function Item({ item }: { item: GateItem }) {
  const Icon = item.ok === null ? Hand : item.ok ? CheckCircle2 : Circle;
  return <tr>
    <th scope="row" className="py-1.5 pr-2 text-left font-normal text-gray-800">
      <Icon size={16} aria-hidden="true" className={'mr-1.5 inline ' + (item.ok ? 'text-green-700' : 'text-gray-400')} />{item.label}
    </th>
    <td className="py-1.5 text-right tabular-nums">{item.value ?? '—'}</td>
    <td className="py-1.5 text-right tabular-nums">{item.target}</td>
    <td className="py-1.5 text-right tabular-nums">{item.ok ? t.pronto : item.missing ?? '—'}</td>
  </tr>;
}

export default function GateBoard() {
  const gates = useAsync(getLiquidityGates, 'admin-gates');
  return <section aria-labelledby="painel-portoes" className="space-y-3">
    <h2 id="painel-portoes" className="text-lg font-bold text-gray-800">{t.titulo}</h2>
    <p className="text-sm text-gray-600">{t.intro}</p>
    {gates.loading && !gates.data ? <Loading label={t.carregando} lines={3} />
      : !gates.data ? <ErrorAlert error={gates.error} />
      : <>
        {gates.data.districts.length === 0 && <p role="status" className="text-sm text-gray-700">{t.semCelula}</p>}
        <div className="grid gap-4 md:grid-cols-2">
          {gateLevels(gates.data).map(level => <div key={level.key} className="rounded-xl border border-gray-200 bg-white p-4">
            <h3 className="font-bold text-gray-800">{level.titulo}</h3>
            <p className="mb-2 text-sm text-gray-600">{level.regra}</p>
            {level.groups.map(group => <table key={group.title} className="mb-3 w-full text-sm">
              <caption className="pb-1 text-left font-semibold text-gray-700">{group.title}</caption>
              <thead><tr className="text-xs text-gray-500">
                <th scope="col" className="text-left font-medium"><span className="sr-only">{level.titulo}</span></th>
                <th scope="col" className="text-right font-medium">{t.hoje}</th>
                <th scope="col" className="text-right font-medium">{t.meta}</th>
                <th scope="col" className="text-right font-medium">{t.falta}</th>
              </tr></thead>
              <tbody className="divide-y divide-gray-100">{group.items.map(item => <Item key={item.key} item={item} />)}</tbody>
            </table>)}
          </div>)}
        </div>
      </>}
  </section>;
}
