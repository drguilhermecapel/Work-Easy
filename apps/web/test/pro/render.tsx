/* eslint-disable react-refresh/only-export-components -- test helper, not a hot-reloaded module */
import { Suspense, useEffect } from 'react';
import { act, configure, render } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider } from '../../contexts/AuthContext';
import { proRoutes } from '../../pages/pro/routes';

// Lazy route chunks, the session and the terms check load in sequence: give slow machines room
configure({ asyncUtilTimeout: 5000 });

const Where = () => {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{`${pathname}${search}`}</p>;
};

let goBack = () => {};
const Phone = () => {
  const navigate = useNavigate();
  useEffect(() => {
    goBack = () => void navigate(-1);
  }, [navigate]);
  return null;
};
/** The Back button of the phone itself. */
export const phoneBack = () => act(() => goBack());

/** Renders the real Pro route table inside the auth provider (lib/supabase must be mocked by the test file). */
export const renderPro = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Phone />
        <Suspense fallback={<p role="status">Carregando…</p>}>
          <Routes>
            {proRoutes}
            <Route path="/entrar" element={<Where />} />
            <Route path="*" element={<Where />} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    </AuthProvider>,
  );
