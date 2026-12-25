import React from 'react';
import { aprovacao as t } from '../../copy/trabalho/aprovacao';
import { inicio } from '../../copy/trabalho/inicio';
import type { ProviderStatus } from '../../services/types';
import EmptyState from '../ui/EmptyState';
import { HELP } from './nextStep';
import NextStepCard from './NextStepCard';

const { titulo, texto, botao } = inicio.passos.suspenso;
const suspended = { id: 'suspenso', title: titulo, text: texto, button: botao, to: HELP };

/** In place of a screen that only works after the approval: why it is empty and what to do, by the state of the registration. */
const BeforeApproval: React.FC<{ status: Exclude<ProviderStatus, 'approved'>; screen: 'pedidos' | 'cobrancas' | 'agenda' }> = ({ status, screen }) => {
  if (status === 'suspended') return <NextStepCard step={suspended} />;
  if (status === 'pending_review') return <EmptyState title={t.emAnalise} text={t[screen].depois} />;
  return <EmptyState title={t[screen].falta} action={{ label: t.terminar, to: '/pro/cadastro' }} />;
};

export default BeforeApproval;
