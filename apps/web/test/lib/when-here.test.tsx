import { lazy, Suspense, useEffect, useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import { BrowserRouter, MemoryRouter, Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { atPath, stillAt, useGoOn, useStillAt, useWhenHere } from '../../lib/whenHere';

let whenHere: ReturnType<typeof useWhenHere>;
let next: ReturnType<typeof useGoOn>;
let go: NavigateFunction;
const Form = () => {
  const move = useWhenHere();
  const goOn = useGoOn();
  const navigate = useNavigate();
  useEffect(() => {
    whenHere = move;
    next = goOn;
    go = navigate;
  });
  return <p>formulário</p>;
};
/** The file of this screen never arrives. */
const Slow = lazy(() => new Promise<never>(() => {}));
const screens = (
  <Suspense fallback={null}>
    <Routes>
      <Route path="/formulario" element={<Form />} />
      <Route path="/demora" element={<Slow />} />
      <Route path="*" element={<p>outra tela</p>} />
    </Routes>
  </Suspense>
);
const move = (...to: [string | number]) => act(async () => void (go as (to: string | number) => void)(...to));
const phoneBack = async () => {
  const back = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
  await act(async () => {
    window.history.back();
    await back;
  });
};

describe('useWhenHere', () => {
  beforeEach(() => window.history.replaceState(null, '', '/formulario'));

  it('moves at once who is on the screen, in any of its steps, and never who left it', async () => {
    const moved = vi.fn();
    render(<BrowserRouter>{screens}</BrowserRouter>);
    whenHere(moved);
    expect(moved).toHaveBeenCalledTimes(1);
    await move('/formulario?passo=2');
    whenHere(moved);
    expect(moved).toHaveBeenCalledTimes(2);
    await phoneBack();
    whenHere(moved);
    expect(moved).toHaveBeenCalledTimes(3);
    await move('/outra');
    expect(screen.getByText('outra tela')).toBeInTheDocument();
    whenHere(moved);
    await phoneBack();
    expect(screen.getByText('formulário')).toBeInTheDocument();
    expect(moved).toHaveBeenCalledTimes(3);
  });

  it('while the next screen loads it waits, and moves who comes back before it opened, once', async () => {
    const moved = vi.fn();
    render(<BrowserRouter>{screens}</BrowserRouter>);
    await move('/demora');
    expect(screen.getByText('formulário')).toBeInTheDocument();
    whenHere(moved);
    expect(moved).not.toHaveBeenCalled();
    await phoneBack();
    expect(moved).toHaveBeenCalledTimes(1);
    await move('/demora');
    await phoneBack();
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('knows another entry and another copy of the same page', async () => {
    const moved = vi.fn();
    render(<BrowserRouter>{screens}</BrowserRouter>);
    await move('/formulario?passo=2');
    const step = (window.history.state as { key: string }).key;
    await phoneBack();
    whenHere(moved, { at: step });
    expect(moved).not.toHaveBeenCalled();
    await act(async () => {
      const forward = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
      window.history.forward();
      await forward;
    });
    expect(moved).toHaveBeenCalledTimes(1);
    whenHere(moved, { at: 'outra', path: '/formulario' });
    expect(moved).toHaveBeenCalledTimes(2);
  });

  it('works with a router in memory, which leaves the history of the browser alone', async () => {
    const moved = vi.fn();
    render(<MemoryRouter initialEntries={['/formulario']}>{screens}</MemoryRouter>);
    whenHere(moved);
    expect(moved).toHaveBeenCalledTimes(1);
    await move('/outra');
    whenHere(moved);
    expect(moved).toHaveBeenCalledTimes(1);
  });
});

describe('useGoOn', () => {
  it('is going while the next screen loads, and no longer for who tapped another one or came back', async () => {
    window.history.replaceState(null, '', '/formulario');
    render(<BrowserRouter>{screens}</BrowserRouter>);
    expect(next.going()).toBe(false);
    await act(async () => next.goOn('/demora'));
    expect(window.location.pathname).toBe('/demora');
    expect(next.going()).toBe(true);
    await phoneBack();
    expect(next.going()).toBe(false);
    await act(async () => next.goOn('/demora'));
    await move('/demora?outra');
    expect(next.going()).toBe(false);
  });
});

describe('useStillAt', () => {
  it('draws again with a yes when the person comes back before the next screen opens', async () => {
    let answered!: () => void;
    const Late = () => {
      const [ready, setReady] = useState(false);
      const here = useStillAt(useLocation().key);
      const navigate = useNavigate();
      useEffect(() => {
        answered = () => setReady(true);
        go = navigate;
      }, [navigate]);
      return <p>{ready ? (here ? 'segue' : 'espera') : 'perguntando'}</p>;
    };
    window.history.replaceState(null, '', '/formulario');
    render(
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/formulario" element={<Late />} />
            <Route path="/demora" element={<Slow />} />
          </Routes>
        </Suspense>
      </BrowserRouter>,
    );
    await move('/demora');
    act(() => answered());
    expect(screen.getByText('espera')).toBeInTheDocument();
    await phoneBack();
    expect(screen.getByText('segue')).toBeInTheDocument();
  });
});

describe('stillAt in the app', () => {
  beforeEach(() => vi.stubEnv('VITE_ROUTER', 'hash'));
  afterEach(() => vi.unstubAllEnvs());

  it('takes a screen opened by a link or a notice as another one, although the router did not write its entry', () => {
    window.history.replaceState({ idx: 1, key: 'cliente' }, '', '/#/pro/clientes');
    expect(stillAt('cliente')).toBe(true);
    // What platform/native.ts does
    window.location.hash = '/pedido?servico=diarista';
    expect(stillAt('cliente')).toBe(false);
    expect(stillAt('default')).toBe(true);
  });
});

describe('atPath', () => {
  it('reads the address of the site and of the app, without what comes after the path', () => {
    window.history.replaceState(null, '', '/pedido?servico=diarista#conteudo');
    expect(atPath('/pedido')).toBe(true);
    expect(atPath('/pedidos')).toBe(false);
    window.history.replaceState(null, '', '/index.html#/pedido?servico=diarista');
    expect(atPath('/pedido')).toBe(true);
    expect(atPath('/index.html')).toBe(false);
  });
});
