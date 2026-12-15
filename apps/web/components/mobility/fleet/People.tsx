import { useId, useState, type FormEvent } from 'react';
import { formatDateTime } from '../../admin/format';
import { useAction } from '../safety/state';
import { fleets, type FleetAccount, type FleetRole } from '../../../services/rideFleets';
import { ADHESION_VALIDITY, card, cardTitle, field, hint, roleName, secondary, useInvitePage } from './shared';
import { personName } from './format';
import { confirmed } from './actions';
import { Confirm } from './Confirm';

export function People({ account, userId, refresh }: { account: FleetAccount; userId: string; refresh: () => void }) {
  const action = useAction(refresh);
  const page = useInvitePage();
  const linkId = useId();
  const admin = account.role === 'admin';
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<FleetRole>('fleet_driver');
  const [minutes, setMinutes] = useState(1440);
  const [link, setLink] = useState('');
  const active = account.members.filter((member) => member.status === 'active');
  const pending = account.invites.filter((invite) => invite.status === 'pending');
  const wanted = email.trim();
  function invite(event: FormEvent) {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(wanted)) return;
    setLink('');
    void action.run(JSON.stringify(['invite', wanted.toLowerCase(), role, minutes]), async (key) => {
      // The token is answered only once, so the page address is checked before issuing.
      if (!page) return 'O endereço dos convites ainda não foi configurado para este aplicativo.';
      const issued = await fleets.inviteMember(account.id, wanted, role, minutes, key);
      if (!issued.token)
        return 'Este convite já tinha sido gerado e o link aparece uma única vez. Se ele se perdeu, revogue o convite e gere outro.';
      setLink(page + '#adesao=' + issued.token);
      setEmail('');
      return 'Convite gerado. Envie o link por um canal de confiança.';
    });
  }
  return (
    <section className={card} aria-labelledby="frota-pessoas">
      <h2 id="frota-pessoas" className={cardTitle}>
        Motoristas e gestores
      </h2>
      <ul className="space-y-3">
        {active.map((member) => (
          <li key={member.member_id} className="space-y-1">
            <p>
              {personName(member.name)}
              {member.member_id === userId && ' · você'} · {roleName(member.role)}
            </p>
            {admin && member.member_id !== userId && member.role !== 'admin' && (
              <Confirm
                label={`Remover ${personName(member.name)} da frota`}
                confirmLabel="Confirmar remoção"
                busy={action.busy}
                onConfirm={() =>
                  confirmed(action, 'remove:' + member.member_id, async (key) => {
                    await fleets.removeMember(account.id, member.member_id, key);
                    return `${personName(member.name)} não faz mais parte desta frota.`;
                  })
                }
              >
                Remover {personName(member.name)} desta frota? As cessões em aberto dessa pessoa são encerradas e ela deixa
                de dirigir os veículos da frota. As corridas já feitas continuam registradas e, para voltar, será preciso
                um novo convite.
              </Confirm>
            )}
          </li>
        ))}
      </ul>
      {active.every((member) => member.role !== 'fleet_driver') && (
        <p className={hint}>
          Nenhum motorista na frota ainda. Gere um convite abaixo: o motorista entra com a própria conta WorkEasy.
        </p>
      )}
      {pending.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-semibold">Convites pendentes</h3>
          <ul className="space-y-2">
            {pending.map((item) => (
              <li key={item.id} className="space-y-1">
                <p>
                  {roleName(item.role)} · válido até {formatDateTime(item.expires_at)} (São Paulo)
                </p>
                <Confirm
                  label="Revogar convite"
                  confirmLabel="Confirmar revogação"
                  busy={action.busy}
                  onConfirm={() =>
                    confirmed(action, 'revoke:' + item.id, async () => {
                      await fleets.revokeInvite(item.id);
                      return 'Convite revogado. O link deixou de funcionar.';
                    })
                  }
                >
                  Revogar este convite? O link enviado deixa de funcionar. Para convidar de novo, gere outro convite.
                </Confirm>
              </li>
            ))}
          </ul>
        </div>
      )}
      <form className="space-y-3" onSubmit={invite}>
        <h3 className="font-semibold">Convidar para a frota</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            E-mail da pessoa convidada
            <input
              className={field}
              type="email"
              required
              autoComplete="off"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="block">
            Papel na frota
            <select className={field} value={role} onChange={(event) => setRole(event.target.value as FleetRole)}>
              <option value="fleet_driver">{roleName('fleet_driver')}</option>
              {admin && <option value="manager">{roleName('manager')}</option>}
            </select>
          </label>
          <label className="block">
            Validade do convite
            <select className={field} value={minutes} onChange={(event) => setMinutes(Number(event.target.value))}>
              {ADHESION_VALIDITY.map((item) => (
                <option key={item.minutes} value={item.minutes}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className={hint}>Só a conta WorkEasy com este e-mail confirmado consegue abrir o convite.</p>
        <button type="submit" className={secondary} disabled={action.busy || !/^\S+@\S+\.\S+$/.test(wanted)}>
          Gerar convite
        </button>
      </form>
      {link && (
        <div className="space-y-1 rounded-xl bg-gray-50 p-3">
          <label htmlFor={linkId} className="block text-sm font-medium text-gray-700">
            Link para copiar
          </label>
          <input id={linkId} readOnly className={field} value={link} onFocus={(event) => event.target.select()} />
          <p className={hint}>O link aparece uma única vez. Guarde-o agora ou gere outro convite depois.</p>
        </div>
      )}
      {action.message}
    </section>
  );
}
