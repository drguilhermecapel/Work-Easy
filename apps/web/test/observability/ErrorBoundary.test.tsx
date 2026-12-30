import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ErrorBoundary from '../../components/ErrorBoundary';

const observability = vi.hoisted(() => ({ captureError: vi.fn() }));

vi.mock('../../lib/observability', () => ({ captureError: observability.captureError }));

const Broken: React.FC = () => {
  throw new Error('falha interna com ana@exemplo.com');
};

describe('ErrorBoundary', () => {
  beforeEach(() => {
    observability.captureError.mockReset();
    // React reports caught render errors on the console; the test checks the fallback instead.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the children when nothing fails', () => {
    render(
      <ErrorBoundary>
        <p>Conteúdo normal</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('Conteúdo normal')).toBeInTheDocument();
    expect(observability.captureError).not.toHaveBeenCalled();
  });

  it('shows a pt-BR message instead of the raw error and reports it', () => {
    render(
      <ErrorBoundary>
        <Broken />
      </ErrorBoundary>,
    );

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Algo não funcionou como esperado');
    expect(alert).toHaveTextContent('Recarregar página');
    expect(alert).not.toHaveTextContent('falha interna');
    expect(observability.captureError).toHaveBeenCalledTimes(1);
    expect(observability.captureError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'falha interna com ana@exemplo.com' }),
      { componentStack: expect.any(String) },
    );
  });

  // Chrome, Firefox, Safari (offline and right after a new version) and Vite, in this order
  it.each(['Failed to fetch dynamically imported module: https://x/a.js', 'error loading dynamically imported module', 'Importing a module script failed.', "'text/html' is not a valid JavaScript MIME type.", 'Unable to preload CSS for /assets/a.css'])(
    'blames the internet when the file of the page did not arrive (%s)',
    message => {
      const NoFile: React.FC = () => {
        throw new TypeError(message);
      };
      render(
        <ErrorBoundary>
          <NoFile />
        </ErrorBoundary>,
      );
      const alert = screen.getByRole('alert');
      expect(alert).toHaveTextContent('Não deu para carregar');
      expect(alert).toHaveTextContent('Confira a sua internet');
      expect(alert).not.toHaveTextContent('Algo não funcionou');
      expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();
    },
  );

  it("draws the page before again when the phone's Back is used", () => {
    let broken = true;
    const Page: React.FC = () => {
      if (broken) throw new Error('falha');
      return <p>Página de antes</p>;
    };
    const { unmount } = render(
      <ErrorBoundary>
        <Page />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    broken = false;
    fireEvent(window, new PopStateEvent('popstate'));
    expect(screen.getByText('Página de antes')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    unmount();
    // Nothing is left listening
    expect(() => fireEvent(window, new PopStateEvent('popstate'))).not.toThrow();
  });

  // Drawing the page again is not enough: React keeps the failed answer of the file
  it.each([
    ['Recarregar página', 'falha interna'],
    ['Tentar de novo', 'Failed to fetch dynamically imported module: https://x/a.js'],
  ])('loads the page again with "%s"', async (name, message) => {
    const Fails: React.FC = () => {
      throw new Error(message);
    };
    const reload = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, reload } });
    try {
      render(
        <ErrorBoundary>
          <Fails />
        </ErrorBoundary>,
      );
      await userEvent.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });
});
