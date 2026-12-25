import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// A rules chunk that fails to load (the network drops, a deploy replaces the files) must not stay failed
// for the whole session: an ask a moment later tries again. Not at once: the page that waits for it with React's `use`
// asks on every try to draw itself, and asked for the same file 2,215 times in 8.5 s.

/** The failure is forgotten after this long (catalog/index.ts). */
const LATER = 2_000;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.resetModules();
  vi.doUnmock('virtual:policies-by-area');
});

describe('catalog rules loading', () => {
  it('asks again after a failed load instead of remembering the failure', async () => {
    let attempts = 0;
    vi.doMock('virtual:policies-by-area', () => ({
      default: {
        limpeza: () => {
          attempts += 1;
          return attempts === 1 ? Promise.reject(new Error('Failed to fetch')) : Promise.resolve({ default: { diarista: { regulated: false } } });
        },
      },
    }));
    const { loadAreaPolicies } = await import('../catalog');
    await expect(loadAreaPolicies('limpeza')).rejects.toThrow('Failed to fetch');
    // At once the answer is the same one, and nothing is asked for again
    for (let ask = 0; ask < 5; ask += 1) await expect(loadAreaPolicies('limpeza')).rejects.toThrow('Failed to fetch');
    expect(attempts).toBe(1);
    vi.advanceTimersByTime(LATER);
    await expect(loadAreaPolicies('limpeza')).resolves.toEqual({ diarista: { regulated: false } });
    expect(attempts).toBe(2);
  });

  it('forgets a failure of the index module too', async () => {
    let attempts = 0;
    vi.doMock('virtual:policies-by-area', () => {
      attempts += 1;
      if (attempts === 1) throw new Error('index chunk failed');
      return { default: { limpeza: () => Promise.resolve({ default: { diarista: {} } }) } };
    });
    const { loadAreaPolicies } = await import('../catalog');
    await expect(loadAreaPolicies('limpeza')).rejects.toThrow();
    vi.advanceTimersByTime(LATER);
    await expect(loadAreaPolicies('limpeza')).resolves.toEqual({ diarista: {} });
  });

  it('shares one load between callers while it is going on, and keeps a good result', async () => {
    let attempts = 0;
    vi.doMock('virtual:policies-by-area', () => ({
      default: { limpeza: () => (attempts += 1, Promise.resolve({ default: { diarista: {} } })) },
    }));
    const { loadAreaPolicies } = await import('../catalog');
    const [a, b] = await Promise.all([loadAreaPolicies('limpeza'), loadAreaPolicies('limpeza')]);
    expect(a).toBe(b);
    await loadAreaPolicies('limpeza');
    expect(attempts).toBe(1);
  });

  it('loadPolicies forgets a failure too, and merges every area when it works', async () => {
    let fail = true;
    vi.doMock('virtual:policies-by-area', () => ({
      default: {
        'area-a': () => (fail ? Promise.reject(new Error('offline')) : Promise.resolve({ default: { servico_a: { a: 1 } } })),
        'area-b': () => Promise.resolve({ default: { servico_b: { b: 2 } } }),
      },
    }));
    const { loadPolicies } = await import('../catalog');
    await expect(loadPolicies()).rejects.toThrow('offline');
    fail = false;
    vi.advanceTimersByTime(LATER);
    await expect(loadPolicies()).resolves.toEqual({ servico_a: { a: 1 }, servico_b: { b: 2 } });
  });
});
