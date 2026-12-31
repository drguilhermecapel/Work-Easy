import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import InvoicePayment from '../../components/mobility/business/InvoicePayment';
import OrgBillingPanel from '../../pages/admin/rideActivation/OrgBillingPanel';
import type { InvoicePayment as Payment } from '../../services/rideBusiness';
import { rideActivation, type ActivationOverview } from '../../services/rideActivation';
import { expectAccessibleScreen } from '../a11y/contract';

const wire = vi.hoisted(() => ({ rpc: vi.fn(), invoke: vi.fn() }));
vi.mock('../../services/client', async (original) => ({
  ...(await original<typeof import('../../services/client')>()),
  db: () => ({ rpc: wire.rpc }), invokeFunction: wire.invoke,
}));
vi.mock('../../services/rideActivation', async (original) => ({
  ...(await original<typeof import('../../services/rideActivation')>()),
  rideActivation: { propose: vi.fn(), disable: vi.fn(), invoiceCollection: vi.fn() },
}));
const invoice = '718bb286-2ed9-439d-9b87-e648efdfac51';
const account = '2362aa7a-234e-4423-99ab-d8f84fa983ac';
const program = '50ee764b-029e-48b6-8f64-af9f2617bac8';
const reload = vi.fn();
const overview: ActivationOverview = {
  environment: 'live', active_admins: 2, readiness: { area_quote: false, area_dispatch: false, area_monetization: false, modality_car: false, finance_release: false, safety_policy: false },
  finance_release: { enabled: false, evidence_ref: null, until_at: null }, pending: [], decisions: [], stops: [],
  domains: [{ domain: 'org_billing', label: 'Cobrança de empresas', live: { contracts: [], organizations: [{ id: account, name: 'Empresa A', verified: true,
    programs: [{ id: program, label: 'Visitas futuras', funding_ref: 'CTR-31', contract_id: null, used: false },
      { id: 'old', label: 'Verba anterior', funding_ref: 'CTR-31', contract_id: null, used: true }] }] } }],
};
beforeEach(() => vi.resetAllMocks());

describe('pagamento corporativo na tela da fatura', () => {
  it('consulta não cobra; a ação usa o ID da fatura e os valores permanecem no servidor', async () => {
    const ready: Payment = { status: 'ready', can_prepare: true, amount_cents: 4800, due_date: '2030-01-25' };
    wire.rpc.mockResolvedValue({ data: ready, error: null });
    wire.invoke.mockResolvedValue({ ...ready, status: 'pending', invoice_url: 'https://www.asaas.com/i/company' });
    const view = render(<InvoicePayment id={invoice} payment={{ status: 'available', can_prepare: true }} reload={reload} />);
    expect(wire.rpc).not.toHaveBeenCalled(); expect(wire.invoke).not.toHaveBeenCalled();
    expectAccessibleScreen(view.container);
    fireEvent.click(screen.getByRole('button', { name: 'Preparar pagamento Pix da empresa' }));
    await waitFor(() => expect(wire.invoke).toHaveBeenCalledWith('ride-invoice-checkout', { leg_id: invoice }));
    expect(wire.rpc).toHaveBeenCalledWith('ride_open_invoice_payment', { p_invoice: invoice });
    expect(reload).toHaveBeenCalled();
  });

  it('crédito que cobre a competência não chama o PSP', async () => {
    wire.rpc.mockResolvedValue({ data: { status: 'credit', can_prepare: false, amount_cents: 0, credit_remaining: 400 }, error: null });
    render(<InvoicePayment id={invoice} payment={{ status: 'available', can_prepare: true }} reload={reload} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preparar pagamento Pix da empresa' }));
    await screen.findByText('Crédito aplicado. Esta competência não exige pagamento.');
    expect(wire.invoke).not.toHaveBeenCalled();
  });

  it('um timeout conserva a ação de atualização e relê o estado, sem alterar destino nem valor no navegador', async () => {
    wire.rpc.mockResolvedValue({ data: { status: 'unknown', can_prepare: true, amount_cents: 4800 }, error: null });
    wire.invoke.mockRejectedValue(new Error('situação desconhecida'));
    render(<InvoicePayment id={invoice} payment={{ status: 'unknown', can_prepare: true }} reload={reload} />);
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar pagamento da empresa' }));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/Nenhum segundo pagamento/)).toBeInTheDocument();
    expect(wire.invoke).toHaveBeenCalledTimes(1);
  });

  it('somente link hospedado conferido aparece, e crédito/devolução ficam claros', () => {
    const payment: Payment = { status: 'pending', can_prepare: true, amount_cents: 4800, due_date: '2030-01-25', credit_used: 400,
      invoice_url: 'https://www.asaas.com/i/company' };
    const view = render(<InvoicePayment id={invoice} payment={payment} reload={reload} />);
    expect(screen.getByRole('link', { name: 'Abrir Pix no Asaas' })).toHaveAttribute('href', payment.invoice_url);
    expect(screen.getByText(/Crédito de competências anteriores/)).toHaveTextContent('4,00');
    view.rerender(<InvoicePayment id={invoice} payment={{ ...payment, invoice_url: 'https://www.asaas.com.attacker.test/i/company' }} reload={reload} />);
    expect(screen.queryByRole('link', { name: 'Abrir Pix no Asaas' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link').map(link => link.getAttribute('href')).sort()).toEqual([
      'https://www.asaas.com/', 'mailto:contato@asaas.com.br', 'tel:08000090037',
    ]);
    view.rerender(<InvoicePayment id={invoice} payment={{ status: 'available', can_prepare: false, finance_review: true }} reload={reload} />);
    expect(screen.getByText(/Novas cobranças e vouchers ficam suspensos/)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('contrato de cobrança corporativa', () => {
  it('consulta uma obrigação antiga pela referência exata e não conserva o resultado depois de falha', async () => {
    let resolve!: (value: Awaited<ReturnType<typeof rideActivation.invoiceCollection>>) => void;
    vi.mocked(rideActivation.invoiceCollection).mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    render(<OrgBillingPanel overview={overview} reload={reload} />);
    const field = screen.getByLabelText('Referência da fatura');
    fireEvent.change(field, { target: { value: invoice } });
    fireEvent.click(screen.getByRole('button', { name: 'Consultar recebimento' }));
    expect(field).toBeDisabled();
    expect(rideActivation.invoiceCollection).toHaveBeenCalledWith(invoice);
    resolve({ invoice_id: invoice, month: '2030-01-01', account_name: 'Empresa antiga', payment_id: 'pay_frozen',
      status: 'refunded', can_prepare: false, finance_review: true, statement_cents: 5000, amount_cents: 4800,
      received_cents: 4800, refunded_cents: 500, fee_cents: 100 });
    expect(await screen.findByText(/Empresa antiga/)).toBeVisible();
    expect(screen.getByText('pay_frozen')).toBeVisible();
    expect(screen.getByText(/Novas obrigações suspensas/)).toBeVisible();
    expect(field).toBeEnabled();
    vi.mocked(rideActivation.invoiceCollection).mockRejectedValueOnce(new Error('not_allowed'));
    fireEvent.change(field, { target: { value: account } });
    expect(screen.queryByText('pay_frozen')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Consultar recebimento' }));
    await screen.findByRole('alert');
    expect(screen.queryByText(/Empresa antiga/)).not.toBeInTheDocument();
    expect(wire.invoke).not.toHaveBeenCalled();
  });

  it('programa legado não é selecionável e a proposta contém os termos conferidos, sem emitir pagamento', async () => {
    vi.mocked(rideActivation.propose).mockResolvedValue({ id: 'proposal' } as never);
    const view = render(<OrgBillingPanel overview={overview} reload={reload} />);
    const fill = (name: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
    fill('Empresa', account);
    expect(screen.getByLabelText(/Verba anterior/)).toBeDisabled();
    fireEvent.click(screen.getByLabelText('Visitas futuras'));
    fill('Cliente empresarial no Asaas', 'cus_company');
    fill('Referência do contrato pós-pago', 'CTR-31');
    fill('Referência da validação fiscal', 'FISC-31');
    fill('Referência da homologação no PSP', 'PSP-31');
    fill('Prazo após preparar a fatura (dias)', '15');
    fill('Limite de crédito contratado (R$)', '500.00');
    fill('Referência da evidência', 'ATO-31');
    fill('Validade (horário de São Paulo)', '2090-01-25T12:00');
    expectAccessibleScreen(view.container);
    fireEvent.click(screen.getByRole('button', { name: 'Enviar proposta' }));
    await waitFor(() => expect(rideActivation.propose).toHaveBeenCalledTimes(1));
    expect(rideActivation.propose).toHaveBeenCalledWith(expect.objectContaining({
      domain: 'org_billing', target: { id: expect.any(String), account_id: account },
      payload: { customer: 'cus_company', contract_ref: 'CTR-31', fiscal_ref: 'FISC-31', psp_ref: 'PSP-31', due_days: 15, credit_limit_cents: 50000, programs: [program] },
    }), expect.any(String));
    expect(wire.invoke).not.toHaveBeenCalled();
    await screen.findByText(/outro administrador financeiro ativo aprovar/);
  });
});
