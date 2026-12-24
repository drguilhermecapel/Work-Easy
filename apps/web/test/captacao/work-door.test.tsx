import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderCaptacao } from './render';
import { porta } from '../../copy/trabalho/porta';
import { WORK_DOOR_TARGETS } from '../../components/captacao/workDoorTargets';

// Demo mode even when a developer's .env.local configures Supabase
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: false }));

describe('the "Quero trabalhar" door of /para-profissionais (plan QT-01)', () => {
  it('opens with one heading and two big choices that start at once, before any login', async () => {
    renderCaptacao('/para-profissionais');
    expect(await screen.findByRole('heading', { level: 1, name: 'Quero trabalhar' })).toBeInTheDocument();
    const choices = within(screen.getByRole('region', { name: porta.pergunta })).getAllByRole('link');
    expect(choices).toHaveLength(2);
    expect(choices[0]).toHaveAccessibleName(new RegExp(porta.servicos));
    expect(choices[0]).toHaveAttribute('href', WORK_DOOR_TARGETS.servicos);
    expect(choices[1]).toHaveAccessibleName(new RegExp(porta.dirigir));
    expect(choices[1]).toHaveAttribute('href', WORK_DOOR_TARGETS.dirigir);
    for (const link of choices) expect(link.getAttribute('href')).not.toMatch(/^\/entrar/);
  });

  it('says the three facts in plain words', async () => {
    renderCaptacao('/para-profissionais');
    const facts = within(await screen.findByRole('region', { name: porta.fatosTitulo })).getAllByRole('listitem');
    expect(facts.map(item => item.textContent)).toEqual([...porta.fatos]);
  });

  it('keeps the long page, folded under "Saiba mais", in the document', async () => {
    const { container } = renderCaptacao('/para-profissionais');
    await screen.findByRole('heading', { level: 1, name: 'Quero trabalhar' });
    const details = container.querySelector('details');
    expect(details).not.toBeNull();
    expect(details!.open).toBe(false);
    expect(within(details!).getByText(porta.saibaMais)).toBeInTheDocument();
    for (const title of ['Ferramentas sem mensalidade', 'Recebimentos e comissões', 'O que o WorkEasy não promete']) {
      expect(within(details!).getByRole('heading', { name: title })).toBeInTheDocument();
    }
  });
});
