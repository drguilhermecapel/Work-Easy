import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ThemeToggle from '../../components/ThemeToggle';
import { activeTheme, setTheme } from '../../lib/theme';

// The stylesheet cannot be fetched: offline, or a deploy replaced the file this page knows
vi.mock('../../theme-dark.css', () => { throw new Error('offline'); });

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

it('goes back to light when the stylesheet does not arrive, and keeps the choice for the next visit', async () => {
  await expect(setTheme('dark')).resolves.toBe('light');
  expect(activeTheme()).toBe('light');
  expect(document.documentElement.dataset.theme).toBeUndefined();
  expect(window.localStorage.getItem('workeasy:theme')).toBe('dark');
});

it('the button says the theme is off and that it could not be loaded; another click tries again', async () => {
  render(<ThemeToggle />);
  const button = screen.getByRole('button', { name: 'Tema escuro (experimental)' });
  fireEvent.click(button);
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível carregar o tema escuro agora. Tente de novo.');
  expect(button).toHaveAttribute('aria-pressed', 'false');
  expect(document.documentElement.dataset.theme).toBeUndefined();
  fireEvent.click(button);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(button).toHaveAttribute('aria-pressed', 'false');
});
