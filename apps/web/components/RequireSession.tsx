import React, { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import PageStatus from './PageStatus';

/** Backend screens for signed-in users: waits for the session, else sends to /entrar and back. */
const RequireSession: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  const location = useLocation();
  if (loading) return <PageStatus />;
  if (!isAuthenticated) {
    // Keep the receiving step across OTP without copying arbitrary fragments into login URLs.
    const step = location.pathname === '/pro/ganhos' && ['#conta', '#recebimento'].includes(location.hash) ? location.hash : '';
    const next = `${location.pathname}${location.search}${step}`;
    return <Navigate to={`/entrar?next=${encodeURIComponent(next)}`} replace />;
  }
  return <>{children}</>;
};

export default RequireSession;
