import { useId, useState, type FormEvent } from 'react';
import { inputClass } from '../../components/admin/styles';
import { Field } from '../../components/admin/ui';
import { useModeAction } from '../../components/mobility/modes/modeState';
import { formatCents } from '../../lib/money';
import { rideAutonomous, type AvPartner, type AvRegistry, type AdminAvZone } from '../../services/rideAutonomous';
import { Enabled, FormButtons, Money, Problem, Text, Until } from './rideRegistryUi';
import { centsToInput, LIVE_RULE, parseReaisToCents, untilDay, untilText, validityForSave } from './rideRegistryFormat';
import { Choice, Note, RegistryList } from './rideModeRegistryUi';

type Props<T> = { item?: T; data: AvRegistry; reload: () => void; close: () => void };
function PartnerForm({ item, reload, close }: Props<AvPartner>) {
  const id = useId(), action = useModeAction(reload);
  const [savedId, setSavedId] = useState(item?.id);
  const [name, setName] = useState(item?.name ?? ''), [technology, setTechnology] = useState(item?.technology_partner ?? '');
  const [contract, setContract] = useState(item?.contract_ref ?? ''), [insurance, setInsurance] = useState(item?.insurance_ref ?? '');
  const [authorization, setAuthorization] = useState(item?.authorization_ref ?? ''), [support, setSupport] = useState(item?.support_channel ?? '');
  const [until, setUntil] = useState(untilDay(item?.valid_until ?? null)), [enabled, setEnabled] = useState(item?.enabled ?? false);
  const [problem, setProblem] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const validUntil = validityForSave(until, item?.valid_until);
    if (!validUntil) return setProblem('Informe a validade dos documentos do parceiro.');
    const input = { name: name.trim(), technology_partner: technology.trim(), contract_ref: contract.trim(), insurance_ref: insurance.trim(),
      authorization_ref: authorization.trim(), support_channel: support.trim(), valid_until: validUntil, enabled };
    setProblem('');
    void action.run('av-partner:' + JSON.stringify(input), async (key) => { const recordId = savedId ?? key; await rideAutonomous.savePartner({ id: recordId, ...input }); setSavedId(recordId); return 'Parceiro de veículo autônomo salvo.'; });
  }
  return <form aria-label="Cadastro de parceiro de veículo autônomo" className="space-y-3" onSubmit={submit}>
    <fieldset disabled={action.busy} className="grid gap-3 sm:grid-cols-2">
      <Text id={id + '-name'} label="Nome do parceiro" value={name} onChange={setName} max={80} />
      <Text id={id + '-technology'} label="Parceiro de tecnologia" value={technology} onChange={setTechnology} max={80} />
      <Text id={id + '-contract'} label="Referência do contrato operacional" value={contract} onChange={setContract} />
      <Text id={id + '-insurance'} label="Referência do seguro" value={insurance} onChange={setInsurance} />
      <Text id={id + '-authorization'} label="Referência da autorização local" value={authorization} onChange={setAuthorization} />
      <Text id={id + '-support'} label="Canal de suporte remoto do parceiro" value={support} onChange={setSupport} />
      <Until id={id + '-until'} value={until} onChange={setUntil} />
      <Enabled id={id + '-enabled'} label="Parceiro habilitado no catálogo" value={enabled} onChange={setEnabled} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar parceiro autônomo" cancel={close} />{action.message}
  </form>;
}

function ZoneForm({ item, data, reload, close }: Props<AdminAvZone>) {
  const id = useId(), action = useModeAction(reload);
  const [savedId, setSavedId] = useState(item?.id);
  const [partner, setPartner] = useState(item?.partner_id ?? ''), [name, setName] = useState(item?.name ?? '');
  const [areas, setAreas] = useState(item?.areas ?? []), [limited, setLimited] = useState(!!item?.open_from);
  const [from, setFrom] = useState(item?.open_from?.slice(0, 5) ?? ''), [until, setUntil] = useState(item?.open_until?.slice(0, 5) ?? '');
  const [conditions, setConditions] = useState(item?.conditions ?? ''), [pause, setPause] = useState(item?.paused_reason ?? '');
  const [price, setPrice] = useState(centsToInput(item?.fare_cents ?? 0)), [enabled, setEnabled] = useState(item?.configured_enabled ?? false);
  const [problem, setProblem] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const cents = parseReaisToCents(price);
    if (!partner || areas.length < 1 || areas.length > 20 || cents == null || cents <= 0 || (limited && (!from || !until || from === until)))
      return setProblem('Escolha o parceiro, de 1 a 20 áreas, o preço e, quando houver limite diário, horários de início e fim diferentes.');
    const input = { partner, name: name.trim(), areas, open_from: limited ? from : null, open_until: limited ? until : null,
      conditions: conditions.trim(), paused_reason: pause.trim() || null, fare_cents: cents, enabled };
    setProblem('');
    void action.run('av-zone:' + JSON.stringify(input), async (key) => { const recordId = savedId ?? key; await rideAutonomous.saveZone({ id: recordId, ...input }); setSavedId(recordId); return 'Zona de veículo autônomo salva.'; });
  }
  return <form aria-label="Cadastro de zona de veículo autônomo" className="space-y-3" onSubmit={submit}>
    <p className="text-sm">A zona segue a validade e a autorização do parceiro. Registrar um motivo de suspensão interrompe novos pedidos na zona.</p>
    <fieldset disabled={action.busy} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice label="Parceiro responsável pela zona" value={partner} onChange={setPartner} options={data.partners.map((p) => ({ value: p.id, label: `${p.name} · ${untilText(p.valid_until)}` }))} />
        <Text id={id + '-name'} label="Nome da zona" value={name} onChange={setName} max={80} />
        <Money id={id + '-price'} label="Preço da viagem na zona (R$)" value={price} onChange={setPrice} />
        <Text id={id + '-conditions'} label="Condições autorizadas de operação" value={conditions} onChange={setConditions} max={300} />
        <Note label="Motivo de suspensão da zona (opcional)" value={pause} onChange={setPause} max={200} />
      </div>
      <fieldset className="space-y-2"><legend className="font-medium">Áreas autorizadas da zona</legend>
        {data.areas.map((area, i) => <Enabled key={area} id={`${id}-area-${i}`} label={area} value={areas.includes(area)}
          onChange={(checked) => setAreas(checked ? [...areas, area] : areas.filter((a) => a !== area))} />)}
      </fieldset>
      <Enabled id={id + '-hours'} label="Operação limitada a horários diários" value={limited} onChange={setLimited} />
      {limited && <div className="grid gap-3 sm:grid-cols-2">
        <Field id={id + '-from'} label="Início diário (São Paulo)"><input id={id + '-from'} className={inputClass} type="time" required value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field id={id + '-until'} label="Fim diário (São Paulo)"><input id={id + '-until'} className={inputClass} type="time" required value={until} onChange={(e) => setUntil(e.target.value)} /></Field>
      </div>}
      <Enabled id={id + '-enabled'} label="Zona habilitada no catálogo" value={enabled} onChange={setEnabled} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar zona autônoma" cancel={close} />{action.message}
  </form>;
}

export function AvRegistryForms({ data, reload }: { data: AvRegistry; reload: () => void }) {
  return <div className="space-y-5">
    <p className="text-sm">{LIVE_RULE} As autorizações gerais de mobilidade continuam sendo conferidas separadamente.</p>
    <RegistryList title="Parceiros de veículo autônomo" add="Cadastrar parceiro autônomo" items={data.partners} identify={(p) => p.id} label={(p) => p.name}
      summary={(p) => <p className="text-sm">{p.enabled ? 'Habilitado' : 'Desabilitado'} · tecnologia {p.technology_partner} · contrato {p.contract_ref} · seguro {p.insurance_ref} · autorização {p.authorization_ref} · {untilText(p.valid_until)}</p>}
      form={(item, close) => <PartnerForm item={item} data={data} reload={reload} close={close} />} />
    <RegistryList title="Zonas autorizadas do parceiro" add="Cadastrar zona autônoma" items={data.zones} identify={(z) => z.id} label={(z) => `${z.partner_name} · ${z.name}`}
      summary={(z) => <p className="text-sm">{z.configured_enabled ? 'Habilitada' : 'Desabilitada'}{z.configured_enabled && !z.enabled ? ' · parceiro desabilitado' : ''} · {z.areas.join(', ')} · {z.open_from ? `${z.open_from} a ${z.open_until} (São Paulo)` : 'Sem limite diário de horário'} · {formatCents(z.fare_cents)} · {z.conditions}{z.paused_reason ? ` · suspensa: ${z.paused_reason}` : ''}</p>}
      form={(item, close) => <ZoneForm item={item} data={data} reload={reload} close={close} />} />
  </div>;
}
