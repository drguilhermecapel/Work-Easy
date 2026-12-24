import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import LiveStatus from '../../components/ui/LiveStatus';
import { aoVivo as t } from '../../copy/comum/ao-vivo';

const NOW = new Date('2030-01-02T12:00:00Z').getTime();
const setOnline = (value: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
  window.dispatchEvent(new Event(value ? 'online' : 'offline'));
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  setOnline(true);
  vi.useRealTimers();
});

describe('LiveStatus (plan FD-07)', () => {
  it('says the state, the next step and how old the data is, and announces only the sentence', () => {
    const view = render(<LiveStatus updatedAt={NOW} next="Quando alguém responder, aparece aqui." />);
    const sentence = screen.getByRole('status');
    expect(sentence).toHaveTextContent(`Quando alguém responder, aparece aqui. ${t.sozinha}`);
    expect(sentence).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByText(t.agora)).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(20_000));
    expect(screen.getByText('Atualizado há 20 segundos.')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText('Atualizado há 1 minuto.')).toBeInTheDocument();
    expect(sentence).not.toHaveTextContent('Atualizado');
    view.rerender(<LiveStatus updatedAt={Date.now()} />);
    expect(screen.getByText(t.agora)).toBeInTheDocument();
  });

  it('does not promise anything without internet', () => {
    render(<LiveStatus updatedAt={NOW} next="Quando alguém responder, aparece aqui." />);
    act(() => setOnline(false));
    expect(screen.getByRole('status')).toHaveTextContent(t.semInternet);
    expect(screen.queryByText(/aparece aqui/)).not.toBeInTheDocument();
    act(() => setOnline(true));
    expect(screen.getByRole('status')).toHaveTextContent(t.sozinha);
  });

  it('shows the way to a person when the screen passes one', () => {
    render(<LiveStatus updatedAt={NOW} help={<a href="https://example.com">Falar com uma pessoa</a>} />);
    expect(screen.getByRole('link', { name: 'Falar com uma pessoa' })).toBeInTheDocument();
  });
});
