import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { profileRow, type FakeSupabase } from '../web/fakeSupabase';
import { onOldScreens } from '../fixtures/telasAntigas';
import { pedido } from '../../copy/cliente/pedido';
import { aceite } from '../../copy/conta/aceite';
import { entrarSimples as entrar } from '../../copy/conta/entrarSimples';
import { expectAccessibleScreen } from './contract';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: Home } = await import('../../pages/Home');
const { default: Entrar } = await import('../../pages/conta/Entrar');
const { default: Pedido } = await import('../../pages/cliente/Pedido');
const fake = supabase as unknown as FakeSupabase;

const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/entrar" element={<Entrar />} />
          <Route path="/pedido" element={<Pedido />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  fake.reset();
  fake.tables = {
    profiles: () => ({ data: profileRow('user-1'), error: null }),
    neighborhoods: () => ({
      data: [
        { id: 'nb-lapa', city: 'São Paulo', name: 'Lapa', slug: 'lapa', zone: 'Oeste' },
        { id: 'nb-pinheiros', city: 'São Paulo', name: 'Pinheiros', slug: 'pinheiros', zone: 'Oeste' },
      ],
      error: null,
    }),
  };
  fake.rpcs = { is_admin: () => ({ data: false, error: null }) };
});

describe('/', () => {
  it('keeps the visible search label associated when the user enters a service', async () => {
    const user = userEvent.setup();
    renderAt('/');
    const search = await screen.findByRole('combobox', { name: 'O que você precisa?' });
    const label = screen.getByText('O que você precisa?', { selector: 'label' });

    await user.click(label);
    expect(search).toHaveFocus();
    await user.keyboard('diarista');
    expect(search).toHaveValue('diarista');
    expect(label).toBeVisible();
  });
});

describe('/entrar', () => {
  const askForCode = async (user: ReturnType<typeof userEvent.setup>) => {
    renderAt('/entrar');
    await user.type(await screen.findByLabelText(entrar.ask.email), 'maria@example.com');
    await user.click(screen.getByRole('button', { name: entrar.send }));
    return screen.findByLabelText(entrar.codeTitle);
  };

  it('names every control and ties a refusal to the field it is about', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    expect(await screen.findByRole('group', { name: entrar.channelGroup })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: entrar.channels.email })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: entrar.channels.phone }));
    const phone = screen.getByLabelText(entrar.ask.phone);
    expect(phone).not.toHaveAttribute('aria-invalid');
    expectAccessibleScreen();

    await user.type(phone, '98765');
    await user.click(screen.getByRole('button', { name: entrar.send }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Confira o número de telefone informado');
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    expect(phone).toHaveAccessibleDescription(/Confira o número de telefone informado/);
    expect(phone).toHaveAccessibleDescription(/Se o código não chegar pelo celular/);
    expect(phone).toHaveFocus();
    expectAccessibleScreen();
  });

  it('says next to the e-mail what is missing or incomplete, and takes the focus to it', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    const email = await screen.findByLabelText(entrar.ask.email);
    await user.click(screen.getByRole('button', { name: entrar.send }));
    expect(email).toHaveFocus();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveAccessibleDescription(`${entrar.missing.email} ${entrar.how}`);
    expectAccessibleScreen();
    await user.type(email, 'maria@example');
    await user.click(screen.getByRole('button', { name: entrar.send }));
    expect(email).toHaveFocus();
    expect(email).toHaveAccessibleDescription(`${entrar.incompleteEmail} ${entrar.how}`);
    expectAccessibleScreen();
  });

  it('puts the focus on the code field when the code step opens, names it and ties its refusal', async () => {
    const user = userEvent.setup();
    const code = await askForCode(user);
    expect(code).toHaveFocus();
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    expectAccessibleScreen();
    await user.type(code, '1234');
    await user.click(screen.getByRole('button', { name: entrar.verify }));
    expect(code).toHaveFocus();
    expect(code).toHaveAttribute('aria-invalid', 'true');
    expect(code.getAttribute('aria-describedby')).toContain('erro');
    expect(screen.getByRole('alert')).toHaveTextContent(entrar.shortCode);
    expectAccessibleScreen();
  });

  it('asks for the terms in a step of their own, and says at each box what is missing', async () => {
    const user = userEvent.setup();
    await user.type(await askForCode(user), '123456');
    expect(await screen.findByRole('heading', { level: 1, name: aceite.titleSignedIn })).toBeInTheDocument();
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: aceite.accept }));
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes.map(box => box.closest('label')?.textContent)).toEqual([aceite.terms, aceite.age]);
    expect(boxes[0]).toHaveFocus();
    for (const box of boxes) {
      expect(box).toHaveAttribute('aria-invalid', 'true');
      expect(box).toHaveAccessibleDescription(aceite.missing);
    }
    expectAccessibleScreen();
  });
});

describe('/entrar on the old screens', () => {
  onOldScreens();

  it('names every control and ties a refusal to the field it is about', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    expect(await screen.findByRole('group', { name: 'Receber o código por' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /E-mail/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(screen.getByRole('button', { name: /Celular/ }));
    const phone = screen.getByLabelText('Seu celular com DDD');
    expect(phone).not.toHaveAttribute('aria-invalid');
    expectAccessibleScreen();

    await user.type(phone, '98765');
    await user.click(screen.getByRole('checkbox', { name: /Li e aceito/ }));
    await user.click(screen.getByRole('checkbox', { name: /18 anos/ }));
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Confira o número de telefone informado');
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    expect(phone).toHaveAccessibleDescription(/Confira o número de telefone informado/);
    expect(phone).toHaveAccessibleDescription(/O envio por SMS depende do provedor/);
    expectAccessibleScreen();
  });

  it('puts the focus on the code field when the code step opens, and names it', async () => {
    const user = userEvent.setup();
    renderAt('/entrar');
    await user.type(await screen.findByLabelText('Seu e-mail'), 'maria@example.com');
    await user.click(screen.getByRole('checkbox', { name: /Li e aceito/ }));
    await user.click(screen.getByRole('checkbox', { name: /18 anos/ }));
    await user.click(screen.getByRole('button', { name: 'Enviar código' }));
    const code = await screen.findByLabelText('Código');
    expect(code).toHaveFocus();
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    expectAccessibleScreen();
  });
});

describe('/pedido', () => {
  it('asks one thing per screen, takes the focus to each question and keeps the contract on every one', async () => {
    const user = userEvent.setup();
    const early = () => user.click(screen.getByRole('button', { name: 'Continuar' }));
    renderAt('/pedido');
    const what = await screen.findByRole('textbox', { name: pedido.oQue });
    expectAccessibleScreen();
    await early();
    expect(what).toHaveAttribute('aria-invalid', 'true');
    expect(what).toHaveAccessibleDescription(pedido.falta.escreverServico);
    expect(what).toHaveFocus();
    expectAccessibleScreen();
    await user.type(what, 'diarista');
    await user.click(await screen.findByRole('button', { name: 'Diarista' }));

    expect(await screen.findByRole('heading', { name: pedido.onde })).toHaveFocus();
    const where = screen.getByRole('textbox', { name: pedido.onde });
    await early();
    expect(where).toHaveAttribute('aria-invalid', 'true');
    expect(where).toHaveAccessibleDescription(pedido.falta.escreverBairro);
    expect(where).toHaveFocus();
    expectAccessibleScreen();
    await user.type(where, 'pinh');
    const option = await screen.findByRole('button', { name: 'Pinheiros' });
    expect(where).not.toHaveAttribute('aria-invalid');
    expectAccessibleScreen();
    await user.click(option);

    expect(await screen.findByRole('heading', { name: pedido.quando })).toHaveFocus();
    const days = screen.getByRole('group', { name: pedido.quando });
    expectAccessibleScreen();
    await early();
    expect(days).toHaveAccessibleDescription(pedido.falta.tocarDia);
    expect(within(days).getAllByRole('button')[0]).toHaveFocus();
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: pedido.outroDia }));
    const calendar = screen.getByLabelText(pedido.diaEscolhido);
    expect(calendar).toHaveFocus();
    await early();
    expect(calendar).toHaveAccessibleDescription(pedido.falta.calendario);
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: /^Hoje/ }));
    // The time of the day appeared below the finger: it is told, not only drawn
    expect(screen.getByRole('group', { name: pedido.periodoLegenda })).toBeInTheDocument();
    expect(screen.getByText(pedido.periodoLegenda)).toHaveFocus();
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: pedido.quantoAntes }));

    expect(await screen.findByRole('heading', { name: pedido.confirmar })).toHaveFocus();
    expect(screen.getByRole('textbox', { name: pedido.mais })).toHaveAccessibleDescription(pedido.maisAjuda);
    expectAccessibleScreen();
  });

  it('never acts on the arrow keys, which a screen reader uses to read the options', async () => {
    const user = userEvent.setup();
    renderAt('/pedido');
    await user.type(await screen.findByRole('textbox', { name: pedido.oQue }), 'pia vazando');
    const [first] = within(await screen.findByRole('list', { name: pedido.opcoes })).getAllByRole('button');
    first.focus();
    await user.keyboard('{ArrowDown}{ArrowUp}{ArrowRight}');
    expect(first).toHaveFocus();
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    for (const option of within(screen.getByRole('list', { name: pedido.opcoes })).getAllByRole('button')) {
      expect(option).toHaveAttribute('aria-pressed', 'false');
    }
    expect(screen.getByRole('heading', { name: pedido.oQue })).toBeInTheDocument();
  });
});

describe('/pedido on the old screens', () => {
  onOldScreens();

  it('announces the current step and keeps the contract in every step', async () => {
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    const steps = await screen.findByRole('list', { name: 'Etapas do pedido' });
    expect(within(steps).getAllByRole('listitem')[0]).toHaveAttribute('aria-current', 'step');
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(within(steps).getAllByRole('listitem')[1]).toHaveAttribute('aria-current', 'step');
    expect(await screen.findByLabelText(/Bairro onde/)).toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('step 1: points the empty search to the message and moves the focus to it', async () => {
    const user = userEvent.setup();
    renderAt('/pedido');
    const search = await screen.findByLabelText('O que você precisa?');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha o serviço que você precisa.');
    expect(search).toHaveAttribute('aria-invalid', 'true');
    expect(search).toHaveAccessibleDescription('Escolha o serviço que você precisa.');
    expect(search).toHaveFocus();
    expectAccessibleScreen();
  });

  it('step 2: the neighborhood list is invalid until one is chosen', async () => {
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await user.click(await screen.findByRole('button', { name: 'Continuar' }));
    const select = await screen.findByLabelText(/Bairro onde/);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha o bairro onde o serviço será feito.');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveFocus();
    await user.selectOptions(select, 'Pinheiros');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByLabelText('Descreva o que você precisa')).toBeInTheDocument();
  });

  it('step 3: the description is read with its help and with the message', async () => {
    const user = userEvent.setup();
    renderAt('/pedido?servico=diarista');
    await user.click(await screen.findByRole('button', { name: 'Continuar' }));
    await user.selectOptions(await screen.findByLabelText(/Bairro onde/), 'Pinheiros');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    const description = await screen.findByLabelText('Descreva o que você precisa');
    expect(description).toHaveAccessibleDescription(/caracteres, mínimo/);
    await user.type(description, 'curto');
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Descreva o que precisa com');
    expect(description).toHaveAttribute('aria-invalid', 'true');
    expect(description).toHaveAccessibleDescription(/caracteres, mínimo[\s\S]*Descreva o que precisa com/);
    expect(description).toHaveFocus();
    expectAccessibleScreen();
  });
});
