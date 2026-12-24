import { useState, type FormEvent } from 'react';
import { Field } from '../../components/admin/ui';
import { inputClass } from '../../components/admin/styles';
import FieldError from '../../components/FieldError';
import { useModeAction } from '../../components/mobility/modes/modeState';
import Button from '../../components/ui/Button';
import Chips from '../../components/ui/Chips';
import { tarifas } from '../../copy/admin/tarifas';
import { saoPauloDateTime, todayInSaoPaulo } from '../../lib/timezone';
import { addDays } from '../../services/proFormat';
import { rideActivation } from '../../services/rideActivation';
import type { WaitRule } from '../../services/rideTariffs';
import { DisableForm } from './rideActivation/ui';

const t = tarifas.espera;
const OPTIONS = [3, 5, 8, 10, 15].map(n => ({ value: String(n), label: t.minutos(n) }));

function MarketWait({ rule, reload }: { rule: WaitRule; reload: () => void }) {
  const id = `espera-${rule.market}`;
  const action = useModeAction(reload);
  const [minutes, setMinutes] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const found = !minutes ? t.escolha : !reason.trim() ? tarifas.erros.motivo : '';
    setProblem(found);
    if (found) return;
    // The console asks for an end; this rule has none, so any day after the 72 hours of the proposal serves
    const validUntil = saoPauloDateTime(addDays(todayInSaoPaulo(), 30), '12:00')!.toISOString();
    const input = { domain: 'cancellation_rule', target: { market: rule.market }, payload: { no_show_minutes: Number(minutes) }, evidenceRef: reason.trim(), validUntil };
    void action.run(JSON.stringify(input), async key => {
      await rideActivation.propose(input, key);
      setMinutes(null);
      setReason('');
      return tarifas.enviada;
    });
  }
  return <section aria-labelledby={id} className="space-y-3 border-t border-gray-200 pt-4">
    <h3 id={id} className="text-base font-bold text-gray-900">{t.praca(rule.market)}</h3>
    <p className="text-base text-gray-700">{rule.enabled && rule.no_show_minutes ? t.hoje(rule.no_show_minutes) : t.desligada}</p>
    <form aria-labelledby={id} className="space-y-3" onSubmit={submit} noValidate>
      <Chips legend={t.quanto} options={OPTIONS} value={minutes} onChange={setMinutes} />
      <Field id={`${id}-motivo`} label={tarifas.motivo} hint={tarifas.motivoDica}>
        <input id={`${id}-motivo`} type="text" className={inputClass} required maxLength={160} value={reason} onChange={e => setReason(e.target.value)} />
      </Field>
      {problem && <FieldError id={`${id}-erro`}>{problem}</FieldError>}
      <Button type="submit" variant="secondary" disabled={action.busy} aria-busy={action.busy}>{tarifas.enviar}</Button>
      {action.message}
    </form>
    {rule.enabled && <DisableForm id={`${id}-desligar`} domain="cancellation_rule" target={{ market: rule.market }} what={t.desligar} reload={reload} />}
  </section>;
}

/** How long a driver waits at the pickup before ending a ride nobody came to, per market (plan DM-13). */
export default function RideWaitRules({ rules, reload }: { rules: WaitRule[]; reload: () => void }) {
  return <>
    <h2 className="text-lg font-bold text-gray-900">{t.titulo}</h2>
    <p className="text-base text-gray-700">{t.intro}</p>
    <p className="text-base text-gray-700">{t.gratis}</p>
    {rules.map(rule => <MarketWait key={rule.market} rule={rule} reload={reload} />)}
  </>;
}
