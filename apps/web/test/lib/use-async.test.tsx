import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError } from '../../lib/errors';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';

// A screen that rereads itself every 10 seconds, on a network where an answer may take longer than that.

let answers: Array<(value: string) => void>;
let failures: Array<(reason: Error) => void>;
const load = () => new Promise<string>((resolve, reject) => { answers.push(resolve); failures.push(reject); });

const List = () => {
  const { data, error, loading, byClock, reload } = useAsync(load, 'lista');
  usePolling(reload);
  return (
    <>
      {error && <p role="alert">{error.code}</p>}
      {loading && byClock && <p>a pedido do relógio</p>}
      <p>{data ?? 'nada ainda'}</p>
      <p>{loading ? 'lendo' : 'pronto'}</p>
      <button type="button" onClick={() => reload()}>Atualizar</button>
    </>
  );
};

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const answer = (index: number, value: string) => act(async () => answers[index](value));
const fail = (index: number) => act(async () => failures[index](new AppError('network')));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  answers = [];
  failures = [];
});
afterEach(() => vi.useRealTimers());

describe('useAsync with usePolling', () => {
  it('the clock leaves alone the answer on its way, and asks again only once it is on the screen', async () => {
    render(<List />);
    await pass(25_000);
    expect(answers).toHaveLength(1);
    await answer(0, 'primeira');
    expect(screen.getByText('primeira')).toBeInTheDocument();
    expect(screen.getByText('pronto')).toBeInTheDocument();
    await pass(10_000);
    expect(answers).toHaveLength(2);
    // The list stays while the next one is read
    expect(screen.getByText('primeira')).toBeInTheDocument();
    await answer(1, 'segunda');
    expect(screen.getByText('segunda')).toBeInTheDocument();
  });

  it('gives up on an answer that takes too long, and the person can always ask', async () => {
    render(<List />);
    await pass(30_000);
    expect(answers).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    await act(async () => {});
    expect(answers).toHaveLength(3);
    // Only the last one counts: the others were given up
    await answer(0, 'velha');
    expect(screen.getByText('nada ainda')).toBeInTheDocument();
    await answer(2, 'nova');
    expect(screen.getByText('nova')).toBeInTheDocument();
  });

  it('coming back to the tab or to the internet asks at once', async () => {
    render(<List />);
    await pass(5_000);
    act(() => void window.dispatchEvent(new Event('online')));
    await act(async () => {});
    expect(answers).toHaveLength(2);
  });

  it('says whether the clock asked for the reading on its way', async () => {
    render(<List />);
    expect(screen.queryByText('a pedido do relógio')).not.toBeInTheDocument();
    await answer(0, 'primeira');
    await pass(10_000);
    expect(screen.getByText('a pedido do relógio')).toBeInTheDocument();
    await answer(1, 'segunda');
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    await act(async () => {});
    expect(screen.getByText('lendo')).toBeInTheDocument();
    expect(screen.queryByText('a pedido do relógio')).not.toBeInTheDocument();
  });

  it('keeps the notice of a failure while the clock asks again, and clears it when the person does', async () => {
    render(<List />);
    await answer(0, 'primeira');
    await pass(10_000);
    await fail(1);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    // Still without internet: the notice does not come and go at each reading
    await pass(10_000);
    expect(answers).toHaveLength(3);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await fail(2);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    await act(async () => {});
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await fail(3);
    await pass(10_000);
    await answer(4, 'voltou');
    expect(screen.getByText('voltou')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
