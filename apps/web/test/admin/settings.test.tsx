import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../lib/supabase', async () => {
  const { createAdminFake, current } = await import('./fake');
  return { supabase: createAdminFake(() => current.world), backendEnabled: true };
});

const { callsOf, fake, renderAdmin, resetWorld } = await import('./harness');
const { explainAdminError, NUMBER_LIMITS, NUMBER_SETTINGS, parseNumberSetting, phraseMatches } = await import('../../services/admin');

const NOTICE = 'Depende de parecer jurídico e de conta Asaas configurada.';

describe('configurações', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    resetWorld();
  });

  const open = async () => {
    renderAdmin('/admin/configuracoes');
    await screen.findByRole('heading', { name: 'Configurações da plataforma' });
  };

  it('shows the money features off, each with the fixed legal notice', async () => {
    await open();
    expect(screen.getAllByRole('note').filter(n => n.textContent === NOTICE)).toHaveLength(3);
    expect(screen.getAllByText('Desligada')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Ligar comissão recorrente de 10%' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ligar comissão da plataforma' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ligar pagamento retido' })).toBeInTheDocument();
    expect(screen.getByText(/Habilita a comissão de 10% em cada serviço intermediado, sem teto/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/plano Pro|plano gratuito|R\$\s49,00|12,00%|pro_price_cents|commission_cap_cents|pro_trial_days|free_proposals_per_month/);
  });

  it('does not promise held payments or commission while the features are off', async () => {
    await open();
    expect(screen.getByText('Desligada, novos aceites ficam sem comissão. Atendimentos já aceitos preservam o valor contratado.')).toBeInTheDocument();
    expect(screen.getByText(/Desligado, o pagamento novo segue direto para o profissional/)).toBeInTheDocument();
    expect(screen.getByText(/A comissão depende de parecer jurídico\. O pagamento retido depende da resposta por escrito do Asaas/)).toBeInTheDocument();
  });

  it('keeps the notice when a feature is on', async () => {
    (await import('./fake')).current.world.tables.platform_settings[0].value = true;
    await open();
    expect(screen.getAllByRole('note').filter(n => n.textContent === NOTICE)).toHaveLength(3);
    expect(screen.getByText('Ligada')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Desligar comissão da plataforma' })).toBeInTheDocument();
    // The "while off" sentence is gone for the feature that is on, and stays for the other
    expect(screen.queryByText('Desligada, novos aceites ficam sem comissão. Atendimentos já aceitos preservam o valor contratado.')).not.toBeInTheDocument();
    expect(screen.getByText(/Desligado, o pagamento novo segue direto/)).toBeInTheDocument();
  });

  it('turns a money feature on only after the confirmation phrase', async () => {
    await open();
    await user.click(screen.getByRole('button', { name: 'Ligar comissão da plataforma' }));
    const form = screen.getByRole('form', { name: 'Ligar: Comissão da plataforma' });
    expect(within(form).getByText(NOTICE)).toBeInTheDocument();

    // Nothing typed
    await user.click(within(form).getByRole('button', { name: 'Ligar' }));
    expect(within(form).getByText(/Digite a frase exatamente como mostrada: ligar comissão/)).toBeInTheDocument();
    expect(callsOf('admin_set_setting')).toHaveLength(0);

    // Wrong phrase
    await user.type(within(form).getByLabelText('Para confirmar, digite: ligar comissão'), 'ligar escrow');
    await user.click(within(form).getByRole('button', { name: 'Ligar' }));
    expect(callsOf('admin_set_setting')).toHaveLength(0);

    // Right phrase (case and accents do not matter)
    const input = within(form).getByLabelText('Para confirmar, digite: ligar comissão');
    await user.clear(input);
    await user.type(input, 'LIGAR Comissao');
    await user.click(within(form).getByRole('button', { name: 'Ligar' }));

    await waitFor(() => expect(callsOf('admin_set_setting')).toHaveLength(1));
    expect(callsOf('admin_set_setting')[0].args).toEqual({ p_key: 'commission_enabled', p_value: true });
    expect(await screen.findByRole('button', { name: 'Desligar comissão da plataforma' })).toBeInTheDocument();
  });

  it('turns the held payment on only with the phrase typed (DD240)', async () => {
    await open();
    await user.click(screen.getByRole('button', { name: 'Ligar pagamento retido' }));
    const form = screen.getByRole('form', { name: 'Ligar: Pagamento retido' });
    await user.type(within(form).getByRole('textbox'), 'sim');
    await user.click(within(form).getByRole('button', { name: 'Ligar' }));
    expect(callsOf('admin_set_setting')).toHaveLength(0);
    await user.clear(within(form).getByRole('textbox'));
    await user.type(within(form).getByRole('textbox'), 'assumo o risco sem advogado');
    await user.click(within(form).getByRole('button', { name: 'Ligar' }));
    await waitFor(() => expect(callsOf('admin_set_setting')[0]?.args).toEqual({ p_key: 'escrow_enabled', p_value: true }));
    expect(within(screen.getByText(/As demais chaves/)).getByRole('link', { name: 'O que está ligado' })).toHaveAttribute('href', '/admin/ligado');
  });

  it('turns a feature off after a confirmation, without a phrase', async () => {
    (await import('./fake')).current.world.tables.platform_settings[2].value = true;
    await open();
    await user.click(screen.getByRole('button', { name: 'Desligar pagamento retido' }));
    const form = screen.getByRole('form', { name: 'Desligar: Pagamento retido' });
    expect(within(form).queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Desligar' }));
    await waitFor(() => expect(callsOf('admin_set_setting')).toHaveLength(1));
    expect(callsOf('admin_set_setting')[0].args).toEqual({ p_key: 'escrow_enabled', p_value: false });
  });

  it('changes a number only after reviewing and confirming it', async () => {
    await open();
    const input = screen.getByLabelText('Quantidade máxima');
    await user.clear(input);
    await user.type(input, '5');
    await user.click(screen.getAllByRole('button', { name: 'Revisar alteração' })[0]);

    const form = await screen.findByRole('form', { name: 'Alterar: Propostas por pedido' });
    expect(form).toHaveTextContent('De 3 para 5');
    expect(callsOf('admin_set_setting')).toHaveLength(0);

    await user.click(within(form).getByRole('button', { name: 'Confirmar alteração' }));
    await waitFor(() => expect(callsOf('admin_set_setting')).toHaveLength(1));
    expect(callsOf('admin_set_setting')[0].args).toEqual({ p_key: 'proposal_limit', p_value: 5 });
    await waitFor(() => expect(screen.getByLabelText('Quantidade máxima')).toHaveValue('5'));
  });

  it('does not send an invalid number', async () => {
    await open();
    const input = screen.getByLabelText('Quantidade máxima');
    await user.clear(input);
    await user.type(input, '9999');
    await user.click(screen.getAllByRole('button', { name: 'Revisar alteração' })[0]);
    expect(await screen.findByText('O limite de propostas por pedido vai de 1 a 10.')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: /Alterar/ })).not.toBeInTheDocument();

    await user.clear(input);
    await user.type(input, '12,5');
    await user.click(screen.getAllByRole('button', { name: 'Revisar alteração' })[0]);
    expect(await screen.findByText('Informe um número inteiro.')).toBeInTheDocument();
    expect(callsOf('admin_set_setting')).toHaveLength(0);
  });

  it('refuses the value that is already set', async () => {
    await open();
    await user.click(screen.getAllByRole('button', { name: 'Revisar alteração' })[0]);
    expect(await screen.findByText('Este já é o valor atual.')).toBeInTheDocument();
    expect(callsOf('admin_set_setting')).toHaveLength(0);
  });

  it('shows the server refusal when the change is not allowed', async () => {
    resetWorld({ isAdmin: true });
    await open();
    (await import('./fake')).current.world.isAdmin = false; // the session lost the role after the page loaded
    const input = screen.getByLabelText('Quantidade máxima');
    await user.clear(input);
    await user.type(input, '4');
    await user.click(screen.getAllByRole('button', { name: 'Revisar alteração' })[0]);
    const form = await screen.findByRole('form', { name: 'Alterar: Propostas por pedido' });
    await user.click(within(form).getByRole('button', { name: 'Confirmar alteração' }));
    expect(await within(form).findByText('Você não tem permissão para fazer isso.')).toBeInTheDocument();
  });
});

describe('configurações de propostas', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    resetWorld();
  });

  const open = async () => {
    renderAdmin('/admin/configuracoes');
    await screen.findByRole('heading', { name: 'Configurações da plataforma' });
  };

  it('shows the refusal of the database about a value in the sentence of the screen, not the English detail', async () => {
    fake.rpcs.admin_set_setting = () => ({
      data: null,
      error: { code: '23514', message: 'invalid_setting', details: 'proposal_limit is a whole number from 1 to 10' },
    });
    await open();
    const input = screen.getByLabelText('Quantidade máxima');
    await user.clear(input);
    await user.type(input, '7');
    await user.click(screen.getAllByRole('button', { name: 'Revisar alteração' })[0]);
    const form = await screen.findByRole('form', { name: 'Alterar: Propostas por pedido' });
    await user.click(within(form).getByRole('button', { name: 'Confirmar alteração' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('O banco recusou o valor. O limite de propostas por pedido vai de 1 a 10.');
    expect(form).not.toHaveTextContent('whole number');
  });
});

describe('regras de validação das configurações', () => {
  it('checks the ranges of each number', () => {
    expect(parseNumberSetting('proposal_limit', '0')).toHaveProperty('error');
    expect(parseNumberSetting('proposal_limit', '10')).toEqual({ value: 10 });
    expect(parseNumberSetting('proposal_limit', '11')).toHaveProperty('error');
    expect(parseNumberSetting('labor_lock_days_per_week', '8')).toHaveProperty('error');
    expect(parseNumberSetting('proposal_limit', ' ')).toEqual({ error: 'Informe um valor.' });
    expect(parseNumberSetting('labor_lock_days_per_week', '-1')).toEqual({ error: 'Informe um número inteiro.' });
  });

  it('compares the typed phrase without case, accents or extra spaces', () => {
    expect(phraseMatches('  LIGAR   comissao ', 'ligar comissão')).toBe(true);
    expect(phraseMatches('ligar', 'ligar comissão')).toBe(false);
  });

  it('keeps the ranges of the screen equal to the ones admin_set_setting checks in the database', () => {
    // The last migration that defines the function is the one that counts
    const dir = join(process.cwd(), 'supabase', 'migrations');
    const defining = readdirSync(dir)
      .filter(name => name.endsWith('.sql'))
      .sort()
      .filter(name => /create (or replace )?function public\.admin_set_setting/.test(readFileSync(join(dir, name), 'utf8')))
      .at(-1);
    expect(defining).toBeDefined();
    const sql = readFileSync(join(dir, defining as string), 'utf8');
    const table = /from \(values([\s\S]*?)\) as r\(k, lo, hi\)/.exec(sql)?.[1] ?? '';
    const inDatabase = Object.fromEntries([...table.matchAll(/\('([a-z_]+)',\s*(\d+),\s*(\d+)\)/g)].map(([, key, lo, hi]) => [key, { min: Number(lo), max: Number(hi) }]));
    const onScreen = Object.fromEntries(NUMBER_SETTINGS.map(key => [key, { min: NUMBER_LIMITS[key].min, max: NUMBER_LIMITS[key].max }]));
    // The database also accepts historical keys. The screen can only edit these two.
    expect(NUMBER_SETTINGS).toEqual(['proposal_limit', 'labor_lock_days_per_week']);
    expect(inDatabase).toMatchObject(onScreen);
  });

  it('puts a refusal of the database about a value in the sentence of the screen', () => {
    const refusal = (details: string | null) => ({ code: '23514', message: 'invalid_setting', details });
    expect(explainAdminError(refusal('proposal_limit is a whole number from 1 to 10')).message).toBe(
      'O banco recusou o valor. O limite de propostas por pedido vai de 1 a 10.',
    );
    expect(explainAdminError(refusal('escrow_enabled is true or false')).message).toBe('O banco recusou o valor: esta configuração só aceita ligada ou desligada.');
    expect(explainAdminError(refusal('x_unknown is a whole number')).message).toBe('O banco recusou o valor: confira a faixa aceita para esta configuração.');
    expect(explainAdminError(refusal(null)).message).toBe('O banco recusou o valor: confira a faixa aceita para esta configuração.');
    // Another 23514 (a check constraint) is not a refused setting
    expect(explainAdminError({ code: '23514', message: 'new row violates check constraint "x"' }).message).toBe(
      'Confira os dados informados e tente de novo.',
    );
  });
});
