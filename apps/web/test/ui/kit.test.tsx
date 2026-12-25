import { createRef, lazy, Suspense, useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import BottomSheet from '../../components/ui/BottomSheet';
import StepFlow from '../../components/ui/StepFlow';
import ActionBar from '../../components/ui/ActionBar';
import Button from '../../components/ui/Button';
import Chips from '../../components/ui/Chips';
import Tabs from '../../components/ui/Tabs';
import FoldRow from '../../components/ui/FoldRow';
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
  const OPTIONS = [{ value: 'diarista', label: 'Diarista' }];
  const Flow = ({ onFinish = vi.fn(), missing, answered }: { onFinish?: () => void; missing?: string; answered?: boolean }) => {
    const [what, setWhat] = useState<string | null>(null);
    return (
      <StepFlow
        draftKey="teste"
        track={{ journey: 'pedido', hasAccount: false }}
        onFinish={onFinish}
        steps={[
          {
            id: 'o-que', title: 'O que você precisa?', canContinue: what !== null, missing, answered,
            content: ({ next }) => (
              <>
                <Chips legend="Serviço" hideLegend options={OPTIONS} value={what} onChange={setWhat} />
                <button type="button" onClick={() => { setWhat('diarista'); next(); }}>Pedir diarista</button>
              </>
            ),
          },
          { id: 'onde', title: 'Onde?', content: <p>Bairro</p> },
          { id: 'quando', title: 'Quando?', content: ({ next }) => <button type="button" onClick={next}>Hoje</button> },
        ]}
      />
    );
  };
  const Back = () => {
    const navigate = useNavigate();
    return <button type="button" onClick={() => navigate(-1)}>Voltar do celular</button>;
  };
  const open = (flow: React.ReactElement) => render(<MemoryRouter>{flow}<Back /></MemoryRouter>);
  const answer = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('radio', { name: 'Diarista' }));
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
  };

  it('goes forward and back, says where the person is and puts the question first', async () => {
    const user = userEvent.setup();
    open(<Flow />);
    expect(screen.getByText('Passo 1 de 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument();
    await answer(user);
    expect(screen.getByRole('heading', { name: 'Onde?' })).toHaveFocus();
    expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('heading', { name: 'O que você precisa?' })).toHaveFocus();
  });

  it('goes on by itself when an answer is tapped, but never ends the flow that way', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    open(<Flow onFinish={onFinish} />);
    await user.click(screen.getByRole('button', { name: 'Pedir diarista' }));
    expect(screen.getByRole('heading', { name: 'Onde?' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByRole('button', { name: 'Hoje' }));
    expect(screen.getByRole('heading', { name: 'Quando?' })).toBeInTheDocument();
    expect(onFinish).not.toHaveBeenCalled();
  });

  it('says what is missing when "Continuar" is tapped too early', async () => {
    const user = userEvent.setup();
    open(<Flow missing="Toque em um serviço para continuar." />);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Toque em um serviço para continuar.');
    expect(screen.getByRole('radio', { name: 'Diarista' })).toHaveFocus();
    await user.click(screen.getByRole('radio', { name: 'Diarista' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('returns one question with the Back of the phone, in the same way as "Voltar"', async () => {
    const user = userEvent.setup();
    open(<Flow />);
    await answer(user);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('heading', { name: 'Quando?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar do celular' }));
    expect(screen.getByRole('heading', { name: 'Onde?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByRole('heading', { name: 'O que você precisa?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('heading', { name: 'Onde?' })).toBeInTheDocument();
  });

  it('does not measure the end of a flow that did not end', async () => {
    const user = userEvent.setup();
    open(<Flow onFinish={() => Promise.resolve(false)} />);
    await answer(user);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(trackStep).not.toHaveBeenCalledWith('pedido', 'jornada', 'done', expect.anything());
  });

  it('keeps the step in the draft and measures the start and the end', async () => {
    const user = userEvent.setup();
    const onFinish = vi.fn();
    const { unmount } = open(<Flow onFinish={onFinish} />);
    expect(trackStep).toHaveBeenCalledWith('pedido', 'jornada', 'start', { hasAccount: false, uiVersion: 'nova' });
    await answer(user);
    unmount();
    open(<Flow onFinish={onFinish} answered />);
    expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(trackStep).toHaveBeenLastCalledWith('pedido', 'jornada', 'done', { hasAccount: false, uiVersion: 'nova' });
  });

  /** A flow whose last screen opens a question to change its answer, as "Confira o seu pedido" does. */
  const Review = ({ onExit }: { onExit?: () => void }) => {
    const [where, setWhere] = useState('');
    const [sure, setSure] = useState(false);
    return (
      <StepFlow
        draftKey="teste"
        onFinish={vi.fn()}
        onExit={onExit}
        steps={[
          {
            id: 'onde', title: 'Onde?', canContinue: where.length > 3, missing: 'Escreva o bairro.',
            content: ({ next, missingId }) => (
              <>
                <input aria-label="Bairro" aria-describedby={missingId} value={where} onChange={event => setWhere(event.target.value)} />
                <button type="button" onClick={() => { setWhere('Lapa'); next(); }}>Lapa</button>
              </>
            ),
          },
          { id: 'quando', title: 'Quando?', content: ({ next }) => <button type="button" onClick={next}>Hoje</button> },
          {
            id: 'conferir', title: sure ? 'Tem certeza?' : 'Confira',
            content: ({ goTo }) => (
              <>
                <button type="button" onClick={() => goTo('onde')}>{`Mudar o bairro: ${where}`}</button>
                <button type="button" onClick={() => setSure(true)}>Conferi</button>
              </>
            ),
          },
        ]}
      />
    );
  };
  const reviewed = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('button', { name: 'Lapa' }));
    await user.click(screen.getByRole('button', { name: 'Hoje' }));
    expect(screen.getByRole('heading', { name: 'Confira' })).toHaveFocus();
  };

  it('opens one question to change its answer and returns to the screen that asked', async () => {
    const user = userEvent.setup();
    open(<Review />);
    await reviewed(user);
    // Without a new answer: "Voltar", "Continuar" and the Back of the phone all return
    for (const way of ['Voltar', 'Continuar', 'Voltar do celular']) {
      await user.click(screen.getByRole('button', { name: 'Mudar o bairro: Lapa' }));
      expect(screen.getByRole('heading', { name: 'Onde?' })).toHaveFocus();
      // One answer to change, not the first of three steps to walk again
      expect(screen.queryByText(/^Passo/)).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: way }));
      expect(screen.getByRole('heading', { name: 'Confira' })).toHaveFocus();
    }
    await user.click(screen.getByRole('button', { name: 'Mudar o bairro: Lapa' }));
    await user.clear(screen.getByRole('textbox', { name: 'Bairro' }));
    await user.click(screen.getByRole('button', { name: 'Lapa' }));
    expect(screen.getByRole('heading', { name: 'Confira' })).toBeInTheDocument();
    // The question opened to be changed is no longer on the way back
    await user.click(screen.getByRole('button', { name: 'Voltar do celular' }));
    expect(screen.getByRole('heading', { name: 'Quando?' })).toBeInTheDocument();
    expect(screen.getByText('Passo 2 de 3')).toBeInTheDocument();
  });

  it('does not turn the page while an answer is typed', async () => {
    const user = userEvent.setup();
    localStorage.setItem('workeasy:rascunho:teste:passo', JSON.stringify({ savedAt: Date.now(), value: 'conferir' }));
    open(<Review />);
    // The saved screen waits for this answer, and "Vila Maria" is on the way to "Vila Mariana"
    await user.type(screen.getByRole('textbox', { name: 'Bairro' }), 'Vila Mariana');
    expect(screen.getByRole('heading', { name: 'Onde?' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Bairro' })).toHaveValue('Vila Mariana');
    await user.keyboard('{Enter}');
    expect(screen.getByRole('heading', { name: 'Quando?' })).toBeInTheDocument();
  });

  it('ties what is missing to the field, and lets it go once the person starts to answer', async () => {
    const user = userEvent.setup();
    open(<Review />);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    const field = screen.getByRole('textbox', { name: 'Bairro' });
    expect(field).toHaveFocus();
    expect(field).toHaveAccessibleDescription('Escreva o bairro.');
    expect(screen.getByRole('button', { name: 'Continuar' })).toHaveAccessibleDescription('Escreva o bairro.');
    await user.type(field, 'L');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('brings the line into view, and lets it go with a tap that is only the beginning of an answer', async () => {
    const seen = vi.fn();
    Element.prototype.scrollIntoView = seen;
    onTestFinished(() => void Reflect.deleteProperty(Element.prototype, 'scrollIntoView'));
    const user = userEvent.setup();
    open(
      <StepFlow
        onFinish={vi.fn()}
        steps={[{ id: 'quando', title: 'Quando?', canContinue: false, missing: 'Toque no dia.', content: <button type="button">Outro dia</button> }]}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    expect(seen.mock.contexts).toEqual([screen.getByRole('alert')]);
    await user.click(screen.getByRole('button', { name: 'Outro dia' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('takes a double tap as one answer', async () => {
    const user = userEvent.setup();
    open(<Review />);
    await user.type(screen.getByRole('textbox', { name: 'Bairro' }), 'Lapa');
    await user.dblClick(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('heading', { name: 'Quando?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('heading', { name: 'Confira' })).toBeInTheDocument();
  });

  it('puts the new title first when the same screen turns into another one', async () => {
    const user = userEvent.setup();
    open(<Review />);
    await reviewed(user);
    await user.click(screen.getByRole('button', { name: 'Conferi' }));
    expect(screen.getByRole('heading', { name: 'Tem certeza?' })).toHaveFocus();
  });

  it('leaves by "Voltar" on the first question when the screen knows where to go', async () => {
    const user = userEvent.setup();
    const onExit = vi.fn();
    open(<Review onExit={onExit} />);
    await user.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('a rule that arrives after the person left does not bring them back, and its question waits for them', async () => {
    const user = userEvent.setup();
    /** The file of this screen never arrives: the address changes and the flow stays drawn. */
    const Slow = lazy(() => new Promise<never>(() => {}));
    let arrives!: () => void;
    const Asked = () => {
      const [ruled, setRuled] = useState(false);
      const [number, setNumber] = useState('');
      useEffect(() => {
        arrives = () => setRuled(true);
      }, []);
      return (
        <StepFlow
          onFinish={vi.fn()}
          steps={[
            { id: 'o-que', title: 'O que você faz?', content: null },
            ...(ruled
              ? [{
                  id: 'registro',
                  title: 'Qual é o número do seu registro?',
                  canContinue: number.length >= 4,
                  content: <input aria-label="Número" value={number} onChange={event => setNumber(event.target.value)} />,
                }]
              : []),
            { id: 'onde', title: 'Onde?', content: null },
          ]}
        />
      );
    };
    window.history.replaceState(null, '', '/cadastro');
    onTestFinished(() => window.history.replaceState(null, '', '/'));
    render(
      <BrowserRouter>
        <Link to="/demora">Outra tela</Link>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/cadastro" element={<Asked />} />
            <Route path="/demora" element={<Slow />} />
          </Routes>
        </Suspense>
      </BrowserRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    expect(screen.getByRole('heading', { name: 'Onde?' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Outra tela' }));
    act(() => arrives());
    expect(window.location.pathname).toBe('/demora');
    // Back before that screen opens: the page does not turn while the number is being typed
    const back = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
    await act(async () => {
      window.history.back();
      await back;
    });
    await user.type(await screen.findByLabelText('Número'), '123456');
    expect(screen.getByRole('heading', { name: 'Qual é o número do seu registro?' })).toBeInTheDocument();
    expect(screen.getByLabelText('Número')).toHaveValue('123456');
  });

  it('ignores the step a former version kept as a number', () => {
    localStorage.setItem('workeasy:rascunho:teste:passo', JSON.stringify({ savedAt: Date.now(), value: 2 }));
    open(<Review />);
    expect(screen.getByRole('heading', { name: 'Onde?' })).toBeInTheDocument();
  });

  it('never opens past a question without an answer', async () => {
    const user = userEvent.setup();
    const { unmount } = open(<Flow />);
    await answer(user);
    unmount();
    // The answer of this harness is not kept: the saved screen is "Onde?", and the first question is open again
    open(<Flow />);
    expect(screen.getByText('Passo 1 de 3')).toBeInTheDocument();
  });
});

describe('Button', () => {
  it('keeps the focus after a wait in which it was off, unless the person went somewhere else', async () => {
    let answer: () => void = () => undefined;
    const Harness = () => {
      const [busy, setBusy] = useState(false);
      return (
        <>
          <Button disabled={busy} onClick={() => { setBusy(true); answer = () => setBusy(false); }}>{busy ? 'Enviando…' : 'Enviar'}</Button>
          <input aria-label="Outro campo" />
        </>
      );
    };
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    // What the browser does to a button that is turned off
    screen.getByRole('button', { name: 'Enviando…' }).blur();
    expect(document.body).toHaveFocus();
    act(() => answer());
    expect(screen.getByRole('button', { name: 'Enviar' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Enviar' }));
    screen.getByRole('button', { name: 'Enviando…' }).blur();
    await user.click(screen.getByLabelText('Outro campo'));
    act(() => answer());
    expect(screen.getByLabelText('Outro campo')).toHaveFocus();
  });

  it('gives its element to whoever passes a ref', () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Button ref={ref}>Enviar</Button>);
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Enviar' }));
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

describe('FoldRow', () => {
  it('comes into view when it opens, and only then, with the focus still on its title', async () => {
    const shown: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) { shown.push(this); };
    onTestFinished(() => void Reflect.deleteProperty(Element.prototype, 'scrollIntoView'));
    const user = userEvent.setup();
    render(<FoldRow title="Bairros"><p>Lapa</p></FoldRow>);
    const row = screen.getByRole('group');
    const title = row.querySelector('summary')!;
    await user.click(title);
    await waitFor(() => expect(shown).toEqual([row]));
    expect(screen.getByText('Lapa')).toBeVisible();
    expect(title).toHaveFocus();

    await user.click(title);
    expect(row).not.toHaveAttribute('open');
    // The row asks for the view on the next frame
    await new Promise(requestAnimationFrame);
    expect(shown).toEqual([row]);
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
