import { useState } from 'react';
import { ocorrencia as t } from '../../../copy/corrida/ajuda';
import { safety, type SafetyStatus } from '../../../services/rideSafety';
import Button from '../../ui/Button';
import Chips from '../../ui/Chips';
import { Case, LostChecks } from './Incident';
import { label, useAction } from './state';

const KINDS = Object.entries(t.tipos).map(([value, name]) => ({ value, label: name }));

/** What happened, in plain words, and one button (O35). The call to the emergency number stays above it, on the sheet, once. */
export default function SimpleIncident({ leg, status, refresh }: { leg: string; status: SafetyStatus; refresh: () => void }) {
  const a = useAction(refresh);
  const [kind, setKind] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  const report = (category: string) => void a.run('report:' + category, async key => t.avisado(await safety.report(leg, category, key)));
  return <div className="space-y-4">
    {status.wellness && <div role="status" className="space-y-2 rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p>{t.checagem[status.wellness] ?? label(status.wellness)} {t.precisaAjuda}</p>
      <Button type="button" variant="simpleSecondary" disabled={a.busy} onClick={() => void a.run('ok', async () => {
        await safety.acknowledge(leg);
        return t.respondido;
      })}>{t.bem}</Button>
      <Button type="button" variant="simple" disabled={a.busy} onClick={() => report('wellness')}>{t.precisa}</Button>
    </div>}
    <Chips legend={t.titulo} options={KINDS} value={kind} error={missing && !kind ? t.escolha : null} onChange={setKind} />
    <Button type="button" variant="simple" disabled={a.busy} onClick={() => kind ? report(kind) : setMissing(true)}>{t.avisar}</Button>
    <p>{t.naoLiga}</p>
    {a.message}
    <LostChecks status={status} action={a} />
    {status.cases.map(item => <Case key={item.protocol} item={item} status={status} refresh={refresh} />)}
  </div>;
}
