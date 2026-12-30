import { describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderCaptacao } from './render';
import { documentos } from '../../copy/trabalho/documentos';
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
    // Closed is said before the tap, not after an account is created (backend.test.tsx has it open)
    expect(choices[1]).toHaveTextContent(porta.dirigirFechado);
    expect(choices[1]).toHaveAttribute('href', WORK_DOOR_TARGETS.dirigir);
    for (const link of choices) expect(link.getAttribute('href')).not.toMatch(/^\/entrar/);
  });

  // Text at 16 px, buttons at 48 px and the closing links at 44 px (components/ui/simpleScope.ts)
  it('sizes the page for reading and touching', async () => {
    renderCaptacao('/para-profissionais');
    const heading = await screen.findByRole('heading', { level: 1, name: 'Quero trabalhar' });
    expect(heading.closest('[class*="--text-sm:1rem"]')).not.toBeNull();
    const seeAlso = screen.getByRole('navigation', { name: 'Veja também' });
    // The closing links have one of the same name
    const buttons = screen.getAllByRole('link', { name: 'Criar meu cadastro', hidden: true }).filter(link => !seeAlso.contains(link));
    expect(buttons).toHaveLength(2);
    for (const button of buttons) expect(button).toHaveClass('min-h-12!');
    const links = within(seeAlso).getAllByRole('link');
    for (const link of links) expect(link).toHaveClass('min-h-11');
  });

  // The owner's rule: no hidden fee. Whoever scans the poster reads it here, before the registration and without a tap
  it('says what it costs in sight, outside the folded page', async () => {
    renderCaptacao('/para-profissionais');
    const cost = await screen.findByRole('region', { name: porta.custoTitulo });
    expect(cost.closest('details')).toBeNull();
    expect(within(cost).getAllByRole('listitem').map(item => item.textContent)).toEqual([...porta.custo]);
    // Free sign-up, the 20 without a fee counted for everyone, who pays, how much, on repeats too, and nothing before a yes
    for (const said of ['grátis', 'primeiros 20 serviços', 'somando todo mundo', 'você paga 10%', 'quando o cliente repete', 'aceite por escrito']) {
      expect(porta.custo.join(' ')).toContain(said);
    }
  });

  it('says the facts in plain words, with every document to have at hand', async () => {
    renderCaptacao('/para-profissionais');
    const facts = within(await screen.findByRole('region', { name: porta.fatosTitulo })).getAllByRole('listitem');
    expect(facts.map(item => item.textContent)).toEqual([...porta.fatos]);
    for (const needed of ['RG', 'CNH', 'CPF', 'certidão de antecedentes']) expect(porta.fatos.join(' ')).toContain(needed);
    // The number changes with the profession, so no number is promised
    expect(porta.fatos.join(' ')).not.toMatch(/\d|\b(?:uma|duas|três|quatro) fotos?\b/);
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
    // The registration as it is today, and the documents by the names its steps use
    for (const { titulo, texto } of porta.passos) {
      expect(within(details!).getByRole('heading', { name: titulo })).toBeInTheDocument();
      expect(within(details!).getByText(texto)).toBeInTheDocument();
    }
    for (const name of Object.values(documentos.nomes)) expect(within(details!).getByText(name)).toBeInTheDocument();
  });
});
