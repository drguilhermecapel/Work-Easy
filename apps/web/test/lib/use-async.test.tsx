import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';

// A screen that rereads itself every 10 seconds, on a network where an answer may take longer than that.

let answers: Array<(value: string) => void>;
const load = () => new Promise<string>(resolve => { answers.push(resolve); });

const List = () => {
  const { data, loading, reload } = useAsync(load, 'lista');
  usePolling(reload);
  return (
    <>
      <p>{data ?? 'nada ainda'}</p>
      <p>{loading ? 'lendo' : 'pronto'}</p>
      <button type="button" onClick={() => reload()}>Atualizar</button>
    </>
  );
};

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const answer = (index: number, value: string) => act(async () => answers[index](value));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  answers = [];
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
});
