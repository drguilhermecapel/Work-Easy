import React from 'react';
import { Navigate, Outlet, useParams } from 'react-router-dom';
import { useRidesShown } from '../lib/useRidesShown';
import PageStatus from './PageStatus';

/** Around every address of the rides (DD238): while they are out of the site, an old link opens the Home, or the booking it came from. */
const RidesGate: React.FC = () => {
  const { id } = useParams();
  const { shown, loading } = useRidesShown();
  if (loading) return <PageStatus variant="skeleton" />;
  return shown ? <Outlet /> : <Navigate to={id ? `/atendimentos/${id}` : '/'} replace />;
};

export default RidesGate;
