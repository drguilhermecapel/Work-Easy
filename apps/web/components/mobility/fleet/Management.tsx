import { useEffect, useState } from 'react';
import ErrorAlert from '../../ErrorAlert';
import Ownership from '../parties/Ownership';
import { formatCents } from '../../../lib/money';
import { formatDateBR, todayInSaoPaulo } from '../../../lib/timezone';
import { useAsync } from '../../../lib/useAsync';
import { fleets, type FleetAccount, type FleetOverview } from '../../../services/rideFleets';
import { card, cardTitle, field, hint, legStatus, secondary } from './shared';
import { monthName } from './format';
import { VehicleCard, VehicleForm } from './Vehicles';
import { People } from './People';

function MonthSummary({
  account,
  currentMonth,
  current,
}: {
  account: string;
  currentMonth: string;
  current: FleetOverview;
}) {
  const [month, setMonth] = useState(currentMonth);
  const chosen = /^\d{4}-\d{2}$/.test(month) ? month : currentMonth;
  // The current month is already on the page; another month is read when chosen.
  const other = useAsync(
    () => (chosen === currentMonth ? Promise.resolve(null) : fleets.overview(account, chosen + '-01')),
    account + ':' + chosen,
  );
  const overview = chosen === currentMonth ? current : other.data;
  const identifier = (id: string) => overview?.vehicles.find((item) => item.id === id)?.vehicle_identifier ?? 'Veículo fora da lista';
  const earned = (overview?.legs ?? []).filter((leg) => leg.status === 'completed' && typeof leg.driver_cents === 'number');
  return (
    <section className={card} aria-labelledby="frota-resumo">
      <h2 id="frota-resumo" className={cardTitle}>
        Resumo do mês
      </h2>
      <label className="block max-w-xs">
        Mês
        <input
          className={field}
          type="month"
          max={currentMonth}
          value={month}
          onChange={(event) => setMonth(event.target.value)}
        />
      </label>
      <ErrorAlert error={chosen === currentMonth ? null : other.error} />
      {!overview ? (
        other.loading && <p role="status">Carregando o resumo…</p>
      ) : overview.legs.length === 0 ? (
        <p>Nenhuma corrida com veículos desta frota em {monthName(chosen)}.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Corridas com veículos da frota em {monthName(chosen)}</caption>
            <thead>
              <tr className="border-b border-gray-200">
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Data
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Veículo
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Situação
                </th>
                <th scope="col" className="py-2 font-semibold">
                  Parcela contratual
                </th>
                <th scope="col" className="py-2 pr-3 font-semibold">
                  Recebedor do compromisso
                </th>
                <th scope="col" className="py-2 font-semibold">
                  Creditado à frota no PSP
                </th>
              </tr>
            </thead>
            <tbody>
              {overview.legs.map((leg, index) => (
                <tr key={index} className="border-b border-gray-100">
                  <td className="py-2 pr-3">{formatDateBR(leg.date)}</td>
                  <td className="py-2 pr-3">{identifier(leg.vehicle_id)}</td>
                  <td className="py-2 pr-3">{legStatus(leg.status)}</td>
                  <td className="py-2">{typeof leg.driver_cents === 'number' ? formatCents(leg.driver_cents) : '—'}</td>
                  <td className="py-2 pr-3">{leg.beneficiary === 'fleet' ? 'Frota' : leg.legacy ? 'Motorista · compromisso anterior' : 'Motorista'}</td>
                  <td className="py-2">{typeof leg.psp_paid_cents === 'number' ? formatCents(leg.psp_paid_cents) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {earned.length > 0 && (
        <p className="font-medium">
          Corridas concluídas com valor informado: {formatCents(earned.reduce((sum, leg) => sum + (leg.driver_cents ?? 0), 0))}
        </p>
      )}
      <p className={hint}>
        O resumo traz só data, veículo e situação das corridas feitas com os veículos desta frota. Trajetos, passageiros e
        corridas particulares do motorista não aparecem. O valor é mostrado quando o contrato de cessão indica a frota
        como beneficiária. A parcela contratual não comprova pagamento. O crédito no PSP desconta devoluções de split
        e exclui gorjetas do motorista. Compromissos anteriores à autorização de recebimento conservam o destino original.
      </p>
    </section>
  );
}

export function Management({ account, userId, refresh }: { account: FleetAccount; userId: string; refresh: () => void }) {
  const currentMonth = todayInSaoPaulo().slice(0, 7);
  const result = useAsync(
    async () => ({ overview: await fleets.overview(account.id, currentMonth + '-01'), loaded: Date.now() }),
    account.id + ':' + currentMonth,
  );
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  const saved = (text: string) => {
    setNotice(text);
    setAdding(false);
  };
  const reloadOverview = result.reload;
  useEffect(() => {
    const again = () => {
      if (document.visibilityState === 'visible') reloadOverview();
    };
    const timer = window.setInterval(again, 30_000);
    document.addEventListener('visibilitychange', again);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, [reloadOverview]);
  const reload = () => {
    reloadOverview();
    refresh();
  };
  if (!result.data)
    return (
      <div className="space-y-3">
        {result.loading && <p role="status">Carregando veículos…</p>}
        <ErrorAlert error={result.error} />
        {result.error && (
          <button type="button" className={secondary} onClick={reloadOverview}>
            Tentar novamente
          </button>
        )}
      </div>
    );
  const { overview, loaded } = result.data;
  const drivers = account.members.filter((member) => member.role === 'fleet_driver' && member.status === 'active');
  const today = todayInSaoPaulo(new Date(loaded));
  return (
    <>
      <ErrorAlert error={result.error} />
      <section className="space-y-3" aria-labelledby="frota-veiculos">
        <h2 id="frota-veiculos" className={cardTitle}>
          Veículos
        </h2>
        {overview.vehicles.map((vehicle) => (
          <VehicleCard
            key={vehicle.id}
            account={account}
            vehicle={vehicle}
            assignments={overview.assignments.filter((item) => item.vehicle_id === vehicle.id)}
            drivers={drivers}
            now={loaded}
            refresh={reload}
          />
        ))}
        {overview.vehicles.length === 0 ? (
          <div className={card}>
            <h3 className="font-semibold text-gray-900">Cadastrar o primeiro veículo</h3>
            <p>
              Nenhum veículo cadastrado. Informe o veículo e a validade do documento, do seguro e da revisão; depois
              você poderá cedê-lo a um motorista da frota.
            </p>
            <VehicleForm account={account.id} today={today} refresh={reload} onSaved={saved} />
          </div>
        ) : adding ? (
          <div className={card}>
            <h3 className="font-semibold text-gray-900">Cadastrar outro veículo</h3>
            <VehicleForm account={account.id} today={today} refresh={reload} onSaved={saved} />
            <button type="button" className="text-sm underline" onClick={() => setAdding(false)}>
              Fechar cadastro
            </button>
          </div>
        ) : (
          <button type="button" className={secondary} onClick={() => setAdding(true)}>
            Cadastrar outro veículo
          </button>
        )}
        {notice && <p role="status">{notice}</p>}
      </section>
      <People account={account} userId={userId} refresh={reload} />
      <Ownership account={account} userId={userId} onChange={reload} />
      <MonthSummary account={account.id} currentMonth={currentMonth} current={overview} />
    </>
  );
}
