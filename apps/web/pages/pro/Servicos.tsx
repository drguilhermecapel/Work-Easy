import React from 'react';
import ProPage from '../../components/pro/ProPage';
import { preco } from '../../copy/trabalho/preco';
import PrecoSimples from './PrecoSimples';

/** "Quanto você cobra?": one number per work (plan QT-05). */
const Servicos: React.FC = () => (
  <ProPage title={preco.titulo}>
    <PrecoSimples />
  </ProPage>
);

export default Servicos;
