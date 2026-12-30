import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { SECTION } from '../../catalog/prose.mjs';
import { busca } from '../../copy/cliente/busca';

// The rules of a service come in a file of their own, inside the closed "Ver detalhes". Without it the page of the
// service still opens, with its button: a person came to ask for the service, not to read the rules.

const rules = vi.hoisted(() => ({ online: false }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: false }));
vi.mock('virtual:policies-by-area', async () => {
  const policies = await import('../../catalog/policies.json');
  return {
    default: { limpeza: () => (rules.online ? Promise.resolve(policies) : Promise.reject(new TypeError('Failed to fetch dynamically imported module'))) },
  };
});

const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: OccupationPage } = await import('../../pages/OccupationPage');
const { default: OccupationNeighborhoodPage } = await import('../../pages/OccupationNeighborhoodPage');

const Address = () => <p data-testid="address">{useLocation().pathname}</p>;

const open = (path: string) =>
  act(async () => {
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/servicos/:slug" element={<OccupationPage />} />
            <Route path="/servicos/:slug/:bairro" element={<OccupationNeighborhoodPage />} />
          </Routes>
          <Address />
        </MemoryRouter>
      </AuthProvider>,
    );
  });

describe('a service whose rules do not arrive', () => {
  beforeEach(() => {
    rules.online = false;
  });

  it('still opens the page in a neighborhood', async () => {
    await open('/servicos/diarista/pinheiros');
    expect(await screen.findByRole('heading', { name: 'Diarista em Pinheiros' })).toBeInTheDocument();
    expect(await screen.findByText(busca.offline)).toBeInTheDocument();
  });

  it('still opens the page of the service, and brings the rules once the internet is back', async () => {
    await open('/servicos/diarista');
    expect(await screen.findByRole('heading', { name: 'Diarista' })).toBeInTheDocument();
    expect(await screen.findByText(busca.offline)).toBeInTheDocument();
    rules.online = true;
    // A failure is forgotten 2 seconds later (catalog/index.ts)
    await act(() => new Promise(resolve => setTimeout(resolve, 2_100)));
    // The rules are read with use(): the tap goes inside an awaited act so that Suspense settles
    await act(async () => fireEvent.click(screen.getByRole('button', { name: busca.retry })));
    expect(await screen.findByText(SECTION.hiring)).toBeInTheDocument();
    expect(screen.queryByText(busca.offline)).not.toBeInTheDocument();
  });
});

describe('a service that became part of a main one (DD253)', () => {
  it.each([
    ['/servicos/limpeza-pesada-e-pre-mudanca', '/servicos/limpeza-pos-obra', 'Limpeza pós-obra'],
    ['/servicos/limpeza-pesada-e-pre-mudanca/pinheiros', '/servicos/limpeza-pos-obra/pinheiros', 'Limpeza pós-obra em Pinheiros'],
  ])('%s opens the main one, at its own address', async (old, address, heading) => {
    rules.online = true;
    await open(old);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(screen.getByTestId('address')).toHaveTextContent(address);
  });
});
