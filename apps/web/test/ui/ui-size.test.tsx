import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UiSizeToggle from '../../components/UiSizeToggle';
import { RideDisplayMode } from '../../components/mobility/safety/common';
import { activeUiSize, applyUiSize, setUiSize, storedUiSize } from '../../lib/uiSize';

beforeEach(() => localStorage.clear());
afterEach(() => {
  applyUiSize('normal');
  localStorage.clear();
});

describe('Letras e botões maiores (plan FD-06)', () => {
  it('is off unless the person turns it on', () => {
    expect(storedUiSize()).toBe('normal');
    expect(document.documentElement).not.toHaveAttribute('data-ui-size');
  });

  it('remembers the choice and marks the document', async () => {
    render(<UiSizeToggle />);
    const toggle = screen.getByRole('switch', { name: 'Letras e botões maiores' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement).toHaveAttribute('data-ui-size', 'large');
    expect(localStorage.getItem('workeasy:size')).toBe('large');
    await userEvent.click(toggle);
    expect(document.documentElement).not.toHaveAttribute('data-ui-size');
    expect(storedUiSize()).toBe('normal');
  });

  it('keeps the old ride "modo simplificado" of people who had it on', () => {
    localStorage.setItem('ride-simple', 'on');
    expect(storedUiSize()).toBe('large');
    setUiSize('normal');
    expect(localStorage.getItem('ride-simple')).toBeNull();
    expect(storedUiSize()).toBe('normal');
  });

  it('is the same switch on the ride screens and in the footer', async () => {
    render(
      <>
        <RideDisplayMode />
        <UiSizeToggle />
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Modo simplificado desativado' }));
    expect(activeUiSize()).toBe('large');
    expect(screen.getByRole('switch', { name: 'Letras e botões maiores' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('button', { name: 'Modo simplificado ativado' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('is applied before React paints and grows every rem by a quarter (20 px text, 60 px button)', () => {
    const entry = readFileSync(join(process.cwd(), 'index.tsx'), 'utf8');
    expect(entry.indexOf('applyUiSize(storedUiSize())')).toBeGreaterThan(-1);
    expect(entry.indexOf('applyUiSize(storedUiSize())')).toBeLessThan(entry.indexOf('mountWithStaticHandoff('));
    const css = readFileSync(join(process.cwd(), 'index.css'), 'utf8');
    expect(css).toContain("html[data-ui-size='large'] { font-size: 125%; }");
    expect(css).not.toContain('ride-simple');
  });
});
