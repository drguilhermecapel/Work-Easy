import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import BottomSheet from '../../components/ui/BottomSheet';
import StepFlow from '../../components/ui/StepFlow';
import ActionBar from '../../components/ui/ActionBar';
import Chips from '../../components/ui/Chips';
import Tabs from '../../components/ui/Tabs';
import LargeChoice from '../../components/ui/LargeChoice';
import Select from '../../components/ui/Select';
import Loading from '../../components/ui/Loading';
import EmptyState from '../../components/ui/EmptyState';
import { simpleButton, simpleInput, simpleLabel } from '../../components/ui/classes';
import { expectAccessibleScreen } from '../a11y/contract';

const trackStep = vi.hoisted(() => vi.fn());
vi.mock('../../lib/journey', () => ({ trackStep }));

beforeEach(() => {
  localStorage.clear();
  trackStep.mockClear();
});
afterEach(() => localStorage.clear());

describe('BottomSheet', () => {
  const Harness = ({ modal = true }: { modal?: boolean }) => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>Abrir</button>
        <BottomSheet open={open} title="Escolha" onClose={() => setOpen(false)} modal={modal} footer={<button type="button">Confirmar</button>}>
          <button type="button">Opção</button>
        </BottomSheet>
      </>
    );
  };

  it('holds the focus, closes with Escape and gives the focus back', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    await user.click(opener);
    const sheet = screen.getByRole('dialog', { name: 'Escolha' });
    expect(sheet).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('button', { name: 'Fechar' })).toHaveFocus();
    expectAccessibleScreen();
    await user.tab();
    await user.tab();
    await user.tab();
    expect(sheet.contains(document.activeElement)).toBe(true);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('sits over a map without a backdrop or a held focus when not modal', async () => {
    const user = userEvent.setup();
    render(<Harness modal={false} />);
    await user.click(screen.getByRole('button', { name: 'Abrir' }));
    const sheet = screen.getByRole('dialog', { name: 'Escolha' });
    expect(sheet).not.toHaveAttribute('aria-modal');
    expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('StepFlow', () => {
  const Flow = ({ onFinish = vi.fn() }: { onFinish?: () => void }) => {
    const [what, setWhat] = useState<string | null>(null);
    return (
      <StepFlow
        draftKey="teste"
        track={{ journey: 'pedido', hasAccount: false }}
        onFinish={onFinish}
        steps={[
          { id: 'o-que', title: 'O que você precisa?', canContinue: what !== null, content: <Chips legend="Serviço" hideLegend options={[{ value: 'diarista', label: 'Diarista' }]} value={what} onChange={setWhat} /> },
          { id: 'onde', title: 'Onde?', content: <p>Bairro</p> },
          { id: 'quando', title: 'Quando?', content: <p>Dia</p> },
        ]}
      />
    );
  };

  it('goes forward and back, says where the person is and puts the question first', async () => {
    const user = userEvent.setup();
    render(<Flow />);
    expect(screen.getByText('Passo 1 de 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Diarista' }));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('heading', { name: 'Onde?' })).toHaveFocus();
    expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('heading', { name: 'O que você precisa?' })).toHaveFocus();
  });

  it('does not measure the end of a flow that did not end', async () => {
    const user = userEvent.setup();
    render(<Flow onFinish={() => Promise.resolve(false)} />);
    await user.click(screen.getByRole('radio', { name: 'Diarista' }));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(trackStep).not.toHaveBeenCalledWith('pedido', 'jornada', 'done', expect.anything());
  });

  it('keeps the step in the draft and measures the start and the end', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    const { unmount } = render(<Flow onFinish={onFinish} />);
    expect(trackStep).toHaveBeenCalledWith('pedido', 'jornada', 'start', { hasAccount: false, uiVersion: 'nova' });
    await user.click(screen.getByRole('radio', { name: 'Diarista' }));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    unmount();
    render(<Flow onFinish={onFinish} />);
    expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(trackStep).toHaveBeenLastCalledWith('pedido', 'jornada', 'done', { hasAccount: false, uiVersion: 'nova' });
  });
});

describe('ActionBar', () => {
  it('stays in reach at the bottom, above the phone menu and the home bar', () => {
    render(<ActionBar><button type="button" className={simpleButton}>Pedir</button></ActionBar>);
    const bar = screen.getByRole('button', { name: 'Pedir' }).parentElement;
    expect(bar).toHaveClass('sticky', 'bottom-0', 'max-md:bottom-[calc(3.5rem+env(safe-area-inset-bottom))]');
    expect(simpleButton).toContain('min-h-12');
    expect(simpleButton).toContain('text-base');
    expect(simpleInput).toContain('min-h-12');
    expect(simpleLabel).toContain('text-base');
  });
});

describe('Chips', () => {
  it('is a real radio group: the arrows move the answer', async () => {
    const user = userEvent.setup();
    const Harness = () => {
      const [value, setValue] = useState<string | null>('manha');
      return <Chips legend="Quando?" options={[{ value: 'manha', label: 'Manhã' }, { value: 'tarde', label: 'Tarde' }]} value={value} onChange={setValue} />;
    };
    render(<Harness />);
    expect(screen.getByRole('group', { name: 'Quando?' })).toBeInTheDocument();
    screen.getByRole('radio', { name: 'Manhã' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'Tarde' })).toBeChecked();
    expectAccessibleScreen();
  });

  it('takes several answers as checkboxes and ties the error to the group', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Chips multiple legend="Dias" options={[{ value: 'seg', label: 'Segunda' }, { value: 'ter', label: 'Terça' }]} value={['seg']} onChange={onChange} error="Escolha um dia" />);
    await user.click(screen.getByRole('checkbox', { name: 'Terça' }));
    expect(onChange).toHaveBeenCalledWith(['seg', 'ter']);
    expect(screen.getByRole('group', { name: 'Dias' })).toHaveAccessibleDescription('Escolha um dia');
  });
});

describe('Tabs', () => {
  it('moves with the arrows, Home and End, and names each panel by its tab', async () => {
    const user = userEvent.setup();
    const Harness = () => {
      const [value, setValue] = useState('a');
      return <Tabs label="Área" value={value} onChange={setValue} items={[{ id: 'a', label: 'Início', content: 'um' }, { id: 'b', label: 'Pedidos', content: 'dois' }, { id: 'c', label: 'Ganhos', content: 'três' }]} />;
    };
    render(<Harness />);
    const first = screen.getByRole('tab', { name: 'Início' });
    expect(first).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Pedidos' })).toHaveAttribute('tabindex', '-1');
    first.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Pedidos' })).toHaveFocus();
    expect(screen.getByRole('tabpanel', { name: 'Pedidos' })).toHaveTextContent('dois');
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Ganhos' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: 'Início' })).toHaveFocus();
    await user.keyboard('{End}{Home}');
    expect(screen.getByRole('tab', { name: 'Início' })).toHaveAttribute('aria-selected', 'true');
    expectAccessibleScreen();
  });
});

describe('LargeChoice', () => {
  it('keeps the icon with its words and makes the whole card the target', async () => {
    const onClick = vi.fn();
    render(
      <MemoryRouter>
        <LargeChoice icon={<svg />} label="Preciso de um serviço" description="Diarista, passadeira" to="/pedido" />
        <LargeChoice icon={<svg />} label="Quero trabalhar" onClick={onClick} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /Preciso de um serviço/ })).toHaveAttribute('href', '/pedido');
    await userEvent.click(screen.getByRole('button', { name: 'Quero trabalhar' }));
    expect(onClick).toHaveBeenCalled();
    expectAccessibleScreen();
  });
});

describe('Select', () => {
  const few = [{ value: 'a', label: 'Manhã' }, { value: 'b', label: 'Tarde' }];
  const many = ['Vila Mariana', 'Saúde', 'Moema', 'Ipiranga', 'Jabaquara', 'Cursino'].map(label => ({ value: label, label }));

  it('shows up to 5 answers as chips', () => {
    render(<Select label="Período" options={few} value={null} onChange={vi.fn()} />);
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(document.querySelector('select')).toBeNull();
  });

  it('opens the full list in a bottom sheet above 5 and gives the focus back', async () => {
    const user = userEvent.setup();
    const Harness = () => {
      const [value, setValue] = useState<string | null>(null);
      return <Select label="Bairro" options={many} value={value} onChange={setValue} />;
    };
    render(<Harness />);
    const button = screen.getByRole('button', { name: 'Bairro Escolher' });
    await user.click(button);
    await user.click(screen.getByRole('button', { name: 'Moema' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bairro Moema' })).toHaveFocus();
    expectAccessibleScreen();
  });
});

describe('Loading and EmptyState', () => {
  it('announces the wait once and holds the room of what is coming', () => {
    render(<Loading lines={2} />);
    expect(screen.getByRole('status')).toHaveTextContent('Carregando…');
  });

  it('says what is missing and gives one way forward', async () => {
    const onClick = vi.fn();
    render(<EmptyState title="Nada por aqui" text="Quando chegar, aparece aqui." action={{ label: 'Pedir', onClick }} />);
    expect(screen.getByRole('heading', { name: 'Nada por aqui' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pedir' }));
    expect(onClick).toHaveBeenCalled();
  });

  it('keeps the old form for the lists that still use it', () => {
    render(<EmptyState>Sem pedidos.</EmptyState>);
    expect(screen.getByText('Sem pedidos.').tagName).toBe('P');
  });
});
