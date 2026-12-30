import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import type { FakeSupabase } from './fakeSupabase';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { loadPublicSettings } = await import('../../config/features');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: AppShell } = await import('../../AppShell');
const fake = supabase as unknown as FakeSupabase;

const answer = (staffing: boolean) => {
  fake.tables.platform_settings = () => ({ data: [{ key: 'surface_staffing', value: staffing }], error: null });
};
const staffing = async () => (await loadPublicSettings()).surfaces.staffing;

// The old screens re-read the switches on nearly every page; with them gone, the app itself does (DD250)
it('an app left open sees the switch the owner changed when the person comes back to it, on any page', async () => {
  fake.reset();
  answer(false);
  const view = render(<AuthProvider><MemoryRouter initialEntries={['/categorias']}><AppShell /></MemoryRouter></AuthProvider>);
  await screen.findByRole('main');
  expect(await staffing()).toBe(false);
  answer(true);
  expect(await staffing()).toBe(false);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(await staffing()).toBe(true);
  // Closed, it stops reading
  view.unmount();
  answer(false);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(await staffing()).toBe(true);
});
