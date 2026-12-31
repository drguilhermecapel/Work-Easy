import React from 'react';

/** Playbook BaaS: use the provider-hosted, account-specific public asset.
 * The white background keeps the positive seal legible, including in native shells.
 * Only the origin is sent to the CDN; never put payment/account data in this URL.
 */
export const ASAAS_SEAL_URL = 'https://baas.asaas.com/selos/Servicos_financeiros_Asaas-Reduzida-Positivo.svg?id=587f3d3f-f24e-4e76-a239-ad9a13b2c576';

const AsaasFinancialNotice: React.FC = () => (
  <div className="space-y-2 rounded-xl border border-gray-200 bg-white p-3 text-sm text-gray-700">
    <a href="https://www.asaas.com/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center">
      <img src={ASAAS_SEAL_URL} alt="Serviços financeiros Asaas" width={160} height={48}
        referrerPolicy="strict-origin-when-cross-origin" className="block h-auto max-w-full" />
    </a>
    <p>Os serviços financeiros de pagamento disponíveis nesta integração são prestados pelo Asaas. O Work Easy atua como plataforma de serviços.</p>
    <p>Suporte financeiro: <a className="text-primary underline" href="mailto:contato@asaas.com.br">contato@asaas.com.br</a>{' · '}
      <a className="text-primary underline" href="tel:08000090037">0800 009 0037 (PJ)</a>.</p>
  </div>
);

export default AsaasFinancialNotice;
