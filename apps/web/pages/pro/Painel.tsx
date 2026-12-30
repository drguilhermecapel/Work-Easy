import React from 'react';
import { inicio } from '../../copy/trabalho/inicio';
import ProPage from '../../components/pro/ProPage';
import { simpleScope } from '../../components/ui/simpleScope';
import Inicio from './Inicio';

/** /pro: one next step (plan QT-07), also for who has no registration yet. */
const Painel: React.FC = () => (
  <ProPage title={inicio.titulo} needsProvider={false}>
    {/* The shared alert and the loading line read at 16 px here */}
    <div className={simpleScope}><Inicio /></div>
  </ProPage>
);

export default Painel;
