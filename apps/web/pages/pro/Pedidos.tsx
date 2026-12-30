import React from 'react';
import ProPage from '../../components/pro/ProPage';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import PedidosAoVivo from './PedidosAoVivo';

const Pedidos: React.FC = () => (
  <ProPage title={t.titulo}>
    <PedidosAoVivo />
  </ProPage>
);

export default Pedidos;
