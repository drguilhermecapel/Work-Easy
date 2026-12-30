import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';

/** /pro/recebimentos and /pro/assinatura, the addresses from before (e-mails, notices, bookmarks): the earnings answer for both (plan QT-11). */
const Recebimentos: React.FC = () => {
  const { hash } = useLocation();
  return <Navigate to={{ pathname: '/pro/ganhos', hash }} replace />;
};

export default Recebimentos;
