import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { cleanup, configure, getConfig } from '@testing-library/react';

// What a screen does in an effect (give the focus, ask the server) runs in the turn after it is drawn. Without that turn
// a test that looks right after findBy* fails now and then on a busy machine, with nothing wrong in the screen.
const nextTurn = globalThis.setImmediate; // the real one, also under fake timers
const { asyncWrapper } = getConfig();

// findBy*/waitFor wait 1 s by default, which is too short on a busy CI runner
// or while other jobs use the CPU; a longer wait only slows down real failures.
configure({
  asyncUtilTimeout: 5000,
  asyncWrapper: callback =>
    asyncWrapper(async () => {
      const result: unknown = await callback();
      await new Promise(resolve => nextTurn(resolve));
      return result;
    }),
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
