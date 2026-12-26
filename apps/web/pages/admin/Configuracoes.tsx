import React from 'react';
import { Link } from 'react-router-dom';
import { BooleanSetting, NumberSetting } from '../../components/admin/SettingRows';
import LaunchSettings from '../../components/admin/LaunchSettings';
import { BOOLEAN_DEFS, NUMBER_DEFS } from '../../components/admin/settingDefs';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { ligado } from '../../copy/admin/ligado';
import { useAsync } from '../../lib/useAsync';
import { listSettings } from '../../services/admin';

const Configuracoes: React.FC = () => {
  const settings = useAsync(listSettings, 'settings');
  if (settings.loading && !settings.data) return <PageStatus />;
  const rows = settings.data ?? [];

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-800">Configurações da plataforma</h1>
        <p className="text-sm text-gray-500 mt-1">Cada mudança fica no histórico de auditoria, com o valor anterior e o novo.</p>
      </header>
      <ErrorAlert error={settings.error} />

      {settings.data && (
        <>
          <section aria-labelledby="cfg-dinheiro" className="space-y-3">
            <h2 id="cfg-dinheiro" className="text-lg font-bold text-gray-800">Recursos com dinheiro</h2>
            <p className="text-sm text-gray-600">
              A comissão depende de parecer jurídico. O pagamento retido depende da resposta por escrito do Asaas de que aceita este uso. Os dois precisam
              da conta Asaas configurada, começam desligados e só se ligam depois de digitar uma frase de confirmação.
            </p>
            {BOOLEAN_DEFS.map(def => (
              <BooleanSetting key={`${def.key}:${String(rows.find(r => r.key === def.key)?.value)}`} def={def} rows={rows} onSaved={settings.reload} />
            ))}
          </section>

          <LaunchSettings rows={rows} onSaved={settings.reload} />

          <section aria-labelledby="cfg-valores" className="space-y-3">
            <h2 id="cfg-valores" className="text-lg font-bold text-gray-800">Valores e limites</h2>
            {NUMBER_DEFS.map(def => (
              <NumberSetting key={`${def.key}:${String(rows.find(r => r.key === def.key)?.value)}`} def={def} rows={rows} onSaved={settings.reload} />
            ))}
          </section>

          <p className="text-sm text-gray-700">
            As demais chaves, com o efeito de cada uma e a última mudança, estão em{' '}
            <Link to="/admin/ligado" className="font-semibold text-primary underline">{ligado.titulo}</Link>.
          </p>
        </>
      )}
    </div>
  );
};

export default Configuracoes;
