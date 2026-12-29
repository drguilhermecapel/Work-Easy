import { Suspense, type ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { pedidoVivo } from '../../copy/cliente/pedidoVivo';
import type { RequestRow } from '../../services/types';
import { profileRow, type FakeSupabase } from '../web/fakeSupabase';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
// The files of the pieces that load later never arrive here. React keeps the first answer of a piece for good,
// so the tests of its own screen, where it does arrive, cannot ask for this too.
const { lost } = vi.hoisted(() => ({
  lost: () => {
    throw new TypeError('Failed to fetch dynamically imported module');
  },
}));
vi.mock('../../components/avisos/DeviceNotices', lost);
vi.mock('../../components/avisos/PushOptIn', lost);
vi.mock('../../components/catalog/SearchFallback', lost);
vi.mock('../../components/cliente/CityInterest', lost);
vi.mock('../../components/conta/LegalSheet', lost);

const { supabase } = await import('../../lib/supabase');
const { lazyPiece } = await import('../../lib/lazyPiece');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: RequestLiveStatus } = await import('../../components/cliente/RequestLiveStatus');
const { default: TermsGate } = await import('../../components/TermsGate');
const { default: Conta } = await import('../../pages/conta/Conta');
const { default: HomeSimples } = await import('../../pages/HomeSimples');
const fake = supabase as unknown as FakeSupabase;

/** Each piece the screen has asked for has given its answer. */
const settle = () => act(async () => { await vi.dynamicImportSettled(); });
const draw = async (page: ReactNode) => {
  render(
    <AuthProvider>
      <MemoryRouter>{page}</MemoryRouter>
    </AuthProvider>,
  );
  await settle();
};

describe('a piece of the screen whose file does not arrive', () => {
  beforeEach(() => {
    localStorage.clear();
    fake.reset();
    fake.tables = { profiles: () => ({ data: profileRow('user-1'), error: null }), providers: () => ({ data: null, error: null }) };
    fake.rpcs = { is_admin: () => ({ data: false, error: null }), ride_network_open: () => ({ data: false, error: null }) };
  });

  it('leaves the Home with its question and with the city it serves', async () => {
    await draw(<HomeSimples />);
    expect(screen.getByRole('combobox', { name: 'O que você precisa?' })).toBeInTheDocument();
    expect(screen.getByText('É de outra cidade? Por enquanto atendemos só aqui.')).toBeInTheDocument();
  });

  it('keeps what is typed in the search', async () => {
    await draw(<HomeSimples />);
    await userEvent.type(screen.getByRole('combobox', { name: 'O que você precisa?' }), 'preciso de uma xyzzy');
    await settle();
    expect(screen.getByRole('combobox', { name: 'O que você precisa?' })).toHaveValue('preciso de uma xyzzy');
    // The ways out did not come, but the search still says how it ended
    expect(await screen.findByText('Não achamos um serviço para "preciso de uma xyzzy".')).toHaveAttribute('role', 'status');
  });

  it('leaves the account with the rest of its page', async () => {
    fake.session = { access_token: 't', user: { id: 'user-1', email: 'maria@example.com' } };
    await draw(<Conta />);
    expect(screen.getByRole('button', { name: 'Sair da conta' })).toBeInTheDocument();
  });

  it('leaves the request sent in sight, without the card of the notices', async () => {
    const request = {
      id: 'req-1', client_id: 'user-1', occupation_slug: 'diarista', neighborhood_id: 'nb-1', description: 'Faxina', preferred_dates: null, urgent: false,
      wanted_day: null, wanted_period: null, status: 'open', expires_at: '2100-01-08T12:00:00Z', created_at: '2100-01-01T12:00:00Z',
    } as RequestRow;
    await draw(
      <RequestLiveStatus
        request={request} live={null} moment="waiting" answered={false} chosenName="" bookingId={null} occupationName="Diarista" neighborhoodName="Lapa"
        userId="user-1" loadedAt={Date.parse(request.created_at)} dayPassed={false} callMissed={false} onEdit={() => undefined} edited={null} onChanged={() => undefined}
      />,
    );
    expect(screen.getByText(pedidoVivo.enviado)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says that the text of the terms did not come, and keeps the boxes already ticked', async () => {
    await draw(<TermsGate userId="user-1" page />);
    const terms = await screen.findByRole('checkbox', { name: 'Li e aceito os Termos de Uso e a Política de Privacidade.' });
    await userEvent.click(terms);
    await userEvent.click(screen.getByRole('button', { name: 'Ler os Termos de Uso' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Não deu para carregar o texto. Confira a sua internet.');
    expect(terms).toBeChecked();
  });

  it('is asked for again each time it opens, and shows up once the internet is back', async () => {
    let online = false;
    const load = vi.fn(async () => {
      if (!online) throw new TypeError('Failed to fetch dynamically imported module');
      return { default: ({ name }: { name: string }) => <p>Olá, {name}</p> };
    });
    const Piece = lazyPiece(load, ({ name }) => <p>Sem internet, {name}</p>);
    const page = <Suspense fallback={null}><Piece name="Ana" /></Suspense>;
    const first = render(page);
    expect(await screen.findByText('Sem internet, Ana')).toBeInTheDocument();
    first.unmount();
    online = true;
    render(page);
    expect(await screen.findByText('Olá, Ana')).toBeInTheDocument();
  });

  it('is asked for again in place, by a button of what shows instead', async () => {
    let online = false;
    const Piece = lazyPiece(async () => {
      if (!online) throw new TypeError('Failed to fetch dynamically imported module');
      return { default: () => <p>Chegou</p> };
    }, (_, retry) => <button type="button" onClick={retry}>De novo</button>);
    render(<Suspense fallback={null}><Piece /></Suspense>);
    const again = await screen.findByRole('button', { name: 'De novo' });
    online = true;
    await userEvent.click(again);
    expect(await screen.findByText('Chegou')).toBeInTheDocument();
  });
});
