import { Link } from 'react-router-dom';
import ErrorAlert from '../../ErrorAlert';
import { formatDateTime } from '../../admin/format';
import { useAction } from '../safety/state';
import { useAsync } from '../../../lib/useAsync';
import { fleets, type FleetAccount } from '../../../services/rideFleets';
import { beneficiaryName, card, cardTitle, hint } from './shared';
import { categoryName, cessionNote } from './format';
import { confirmed } from './actions';
import { Confirm } from './Confirm';

export function DriverMembership({
  account,
  userId,
  refresh,
  onLeft,
}: {
  account: FleetAccount;
  userId: string;
  refresh: () => void;
  onLeft: (notice: string) => void;
}) {
  const action = useAction(refresh);
  const mine = useAsync(async () => ({ cessions: await fleets.myCessions(), loaded: Date.now() }), 'cessions:' + userId);
  const now = mine.data?.loaded ?? 0;
  const cessions = (mine.data?.cessions ?? []).filter((item) => item.account_id === account.id);
  const open = cessions.filter(
    (item) => (item.status === 'pending_review' || item.status === 'approved') && Date.parse(item.until) > now,
  );
  return (
    <section className={card} aria-labelledby="frota-motorista">
      <h2 id="frota-motorista" className={cardTitle}>
        Você dirige por esta frota
      </h2>
      <p>
        A frota cadastra o veículo e a cessão, e a operação WorkEasy revisa antes de liberar ofertas. Enquanto você fizer
        parte da frota, só recebe ofertas com um veículo cedido e revisado; sem cessão aprovada, com cessão em revisão ou
        com documento do veículo vencido, não chegam novas ofertas.
      </p>
      <h3 className="font-semibold">Suas cessões nesta frota</h3>
      {mine.loading && !mine.data && <p role="status">Consultando cessões…</p>}
      <ErrorAlert error={mine.error} />
      {mine.data &&
        (open.length ? (
          <ul className="space-y-3">
            {open.map((item) => (
              <li key={item.id} className="space-y-1 border-l-2 border-primary/30 pl-3">
                <p className="font-medium">
                  {item.vehicle_identifier} · {categoryName(item.category)}
                </p>
                <p className="text-sm">
                  {formatDateTime(item.from)} a {formatDateTime(item.until)} (São Paulo) · Contrato {item.cession_ref} ·
                  Beneficiário contratado: {beneficiaryName(item.beneficiary)}
                </p>
                <p className={hint}>{cessionNote(item, now)}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            Nenhuma cessão em aberto. Sem ela você não recebe ofertas: peça à frota que envie a cessão de um veículo para
            revisão, ou saia da frota para voltar a dirigir como independente.
          </p>
        ))}
      {cessions.length > open.length && (
        <p className={hint}>Cessões encerradas, recusadas ou com período vencido: {cessions.length - open.length}.</p>
      )}
      <p>
        <Link className="text-primary underline" to="/corridas/motorista">
          Abrir a área do motorista
        </Link>
      </p>
      <Confirm
        label="Sair desta frota"
        confirmLabel="Confirmar saída"
        busy={action.busy}
        onConfirm={() =>
          confirmed(action, 'leave:' + account.id, async (key) => {
            await fleets.removeMember(account.id, userId, key);
            onLeft('Você saiu de ' + account.name + '.');
            return '';
          })
        }
      >
        Sair de {account.name}? Suas cessões em aberto são encerradas e você deixa de dirigir os veículos desta frota.
        Suas corridas anteriores continuam registradas e, para voltar, será preciso um novo convite.
      </Confirm>
      {action.message}
    </section>
  );
}
