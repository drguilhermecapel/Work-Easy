import { useState } from 'react';
import { inputClass } from '../../../components/admin/styles';
import { useModeAction } from '../../../components/mobility/modes/modeState';
import { liveOf, rideActivation, type ActivationOverview } from '../../../services/rideActivation';
import { PROPOSAL_NOTE } from './format';
import { StopForm } from './PspPanel';
import { ProposeFrame, StateList, TextInput, type PanelProps } from './ui';
import { useEvidence } from './useEvidence';

interface FleetAuthorization {
  id: string;
  version: number;
  account_id: string;
  account_name: string;
  wallet_id: string;
  contract_ref: string;
  ownership_ref: string;
  psp_ref: string;
  fiscal_ref: string;
  evidence_ref: string;
  valid_until: string;
  revoked_at: string | null;
  active: boolean;
}
interface FleetReceivingLive {
  accounts: { id: string; name: string; verified: boolean }[];
  authorizations: FleetAuthorization[];
}
const WALLET = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function FleetReceivingPanel({ overview, reload }: PanelProps & { overview: ActivationOverview }) {
  const live = liveOf<FleetReceivingLive>(overview, 'fleet_receiving');
  const action = useModeAction(reload);
  const evidence = useEvidence();
  const [account, setAccount] = useState('');
  const [wallet, setWallet] = useState('');
  const [contract, setContract] = useState('');
  const [ownership, setOwnership] = useState('');
  const [psp, setPsp] = useState('');
  const [fiscal, setFiscal] = useState('');
  const [problem, setProblem] = useState('');
  function submit() {
    if (!live?.accounts.some((a) => a.id === account && a.verified)) return setProblem('Selecione uma frota com conferência válida.');
    if (!WALLET.test(wallet.trim())) return setProblem('Informe o identificador da carteira Asaas no formato 8-4-4-4-12.');
    if (![contract, ownership, psp, fiscal].every((r) => r.trim()))
      return setProblem('Informe as referências do contrato, da titularidade, do credenciamento no PSP e da definição fiscal.');
    if (evidence.problem) return setProblem(evidence.problem);
    setProblem('');
    const input = {
      domain: 'fleet_receiving',
      target: { account_id: account },
      payload: {
        wallet_id: wallet.trim().toLowerCase(),
        contract_ref: contract.trim(),
        ownership_ref: ownership.trim(),
        psp_ref: psp.trim(),
        fiscal_ref: fiscal.trim(),
      },
      evidenceRef: evidence.ref,
      validUntil: evidence.instant!,
    };
    void action.run('fleet-receiving:' + JSON.stringify(input), async (key) => {
      await rideActivation.propose(input, key);
      return `Proposta de recebimento da frota enviada. ${PROPOSAL_NOTE}`;
    });
  }
  return (
    <div className="space-y-5">
      <section aria-labelledby="frota-recebimento" className="space-y-3">
        <h3 id="frota-recebimento" className="text-lg font-semibold text-gray-900">Recebimento da frota no ambiente real</h3>
        <p className="text-sm text-gray-700">
          A cessão precisa indicar a frota como beneficiária. O contrato, a titularidade da carteira, o credenciamento
          para split e a definição fiscal precisam estar documentados antes desta aprovação. A parcela contratual da
          tarifa e da espera vai para a frota; a gorjeta continua indo para o motorista. Os valores e a comissão da corrida permanecem os mesmos.
        </p>
        <p className="text-sm text-gray-700">
          A autorização mais recente orienta novas corridas. Cada compromisso guarda sua carteira: trocar o cadastro
          não muda uma dívida anterior. Para renovar a permissão de uma dívida, informe a mesma carteira e o mesmo
          contrato. Parar uma autorização também para suas renovações desse destino e contrato; cobranças já emitidas
          continuam sendo conciliadas e estornadas no destino original.
        </p>
        {(live?.authorizations ?? []).length === 0 && <p className="text-sm text-gray-700">Nenhum recebimento da frota aprovado no ambiente real.</p>}
        {(live?.authorizations ?? []).map((authorization) => {
          const { id, account_name, version, ...state } = authorization;
          const newest = !live?.authorizations.some((a) => a.account_id === authorization.account_id && a.version > version);
          return (
            <div key={id} className="space-y-3 rounded-xl border border-gray-200 p-4">
              <StateList title={`${account_name} · versão ${version}`} state={{ authorization_id: id, ...state }} />
              <p className="text-sm text-gray-700">
                {newest ? 'Esta é a versão mais recente para novas corridas.' : 'Esta versão permanece vinculada aos compromissos que a registraram.'}
                {!authorization.active && ' A autorização não está em vigor.'}
              </p>
              {!authorization.revoked_at && (
                <StopForm id={'frota-parar-' + id} domain="fleet_receiving"
                  target={{ account_id: authorization.account_id, authorization_id: id }}
                  what={`o recebimento de ${account_name}, versão ${version}`} reload={reload} />
              )}
            </div>
          );
        })}
      </section>
      <ProposeFrame id="proposta-recebimento-frota" title="Propor recebimento da frota"
        intro="Dois administradores financeiros ativos, sem participação na frota, conferem a proposta. Os demais portões financeiros continuam necessários. Registre apenas identificadores e referências; não informe segredos nem dados pessoais."
        busy={action.busy} onSubmit={submit} message={<>{problem && <p role="alert" className="text-sm text-red-700">{problem}</p>}{action.message}</>}>
        <label className="grid gap-1 text-sm font-medium text-gray-800" htmlFor="frota-recebedora">
          Frota
          <select id="frota-recebedora" className={inputClass} value={account} onChange={(event) => setAccount(event.target.value)}>
            <option value="">Selecione uma frota</option>
            {(live?.accounts ?? []).map((a) => <option key={a.id} value={a.id} disabled={!a.verified}>
              {a.name}{a.verified ? '' : ' · conferência pendente ou vencida'}
            </option>)}
          </select>
        </label>
        <TextInput id="frota-carteira" label="Carteira Asaas da frota" value={wallet} onChange={setWallet} max={36} />
        <TextInput id="frota-contrato" label="Referência do contrato de recebimento" value={contract} onChange={setContract} />
        <TextInput id="frota-titularidade" label="Referência da titularidade da carteira" value={ownership} onChange={setOwnership} />
        <TextInput id="frota-psp" label="Referência do credenciamento para split" value={psp} onChange={setPsp} />
        <TextInput id="frota-fiscal" label="Referência da definição fiscal" value={fiscal} onChange={setFiscal} />
        {evidence.fields('frota-recebimento')}
      </ProposeFrame>
    </div>
  );
}
