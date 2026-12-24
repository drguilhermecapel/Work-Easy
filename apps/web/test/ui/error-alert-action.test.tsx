import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import { AppError, ERROR_ACTIONS, ERROR_MESSAGES, errorAction } from '../../lib/errors';
import { ERROR_ACTION_LABELS, HIDDEN_PRODUCT_ERROR_CODES, OPERATOR_ERROR_CODES } from '../../copy/comum/erros';

const show = (error: unknown, props: { onRetry?: () => void } = {}) =>
  render(
    <MemoryRouter>
      <ErrorAlert error={error} withAction {...props} />
    </MemoryRouter>,
  );

afterEach(() => vi.unstubAllEnvs());

describe('ERROR_ACTIONS', () => {
  it('gives every code a person can meet one next action', () => {
    const exempt = new Set<string>([...OPERATOR_ERROR_CODES, ...HIDDEN_PRODUCT_ERROR_CODES]);
    const person = Object.keys(ERROR_MESSAGES).filter(code => !exempt.has(code));
    expect(person.filter(code => !(code in ERROR_ACTIONS))).toEqual([]);
    expect(Object.keys(ERROR_ACTIONS).filter(code => exempt.has(code))).toEqual([]);
  });

  it('sends exempt codes to a person', () => {
    expect(errorAction(new AppError('ride_activation_stale'))).toBe('human');
    expect(errorAction(new AppError('session_expired'))).toBe('signin');
  });
});

describe('ErrorAlert with an action', () => {
  it('keeps the old look without withAction', () => {
    render(<ErrorAlert error={new AppError('network')} />);
    expect(screen.getByRole('alert').tagName).toBe('P');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('offers "Tentar de novo" only when the screen says what to retry', () => {
    const onRetry = vi.fn();
    show(new AppError('network'), { onRetry });
    fireEvent.click(screen.getByRole('button', { name: ERROR_ACTION_LABELS.retry }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('shows no retry button without onRetry', () => {
    show(new AppError('network'));
    expect(screen.getByRole('alert')).toHaveTextContent(ERROR_MESSAGES.network);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('links to sign in when the session is over', () => {
    show(new AppError('session_expired'));
    expect(screen.getByRole('link', { name: ERROR_ACTION_LABELS.signin })).toHaveAttribute('href', '/entrar');
  });

  it('offers to go back, and nothing while the person must wait', () => {
    const { unmount } = show(new AppError('not_allowed'));
    expect(screen.getByRole('button', { name: ERROR_ACTION_LABELS.back })).toBeInTheDocument();
    unmount();
    show(new AppError('rate_limited'));
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('opens WhatsApp with the error sentence when a person can help', () => {
    vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '5511900000000');
    show(new AppError('user_banned'));
    const link = screen.getByRole('link', { name: ERROR_ACTION_LABELS.human });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/wa\.me\/5511900000000\?text=/);
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain(ERROR_MESSAGES.user_banned);
  });

  it('shows nothing extra for a person-help error when no number is set', () => {
    vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '');
    show(new AppError('user_banned'));
    expect(screen.queryByRole('link')).toBeNull();
  });
});
