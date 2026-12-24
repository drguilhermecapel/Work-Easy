import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import { portoes as t } from '../../copy/admin/portoes';
import { gateLevels } from '../../components/admin/gateLevels';
import type { LiquidityGates } from '../../services/admin';

vi.mock('../../lib/supabase', async () => {
  const { createAdminFake, current } = await import('./fake');
  return { supabase: createAdminFake(() => current.world), backendEnabled: true };
});

const { renderAdmin, resetWorld } = await import('./harness');

// Plan LO-06: each gate shows today's value, the target and what is missing.
const gates: LiquidityGates & Record<string, unknown> = {
  today: '2026-12-21',
  cell: [{ occupation: 'diarista', district: 'moema', district_name: 'Moema', approved: 3, requests_14d: 4, in_2h_14d: 3, paid_30d: 1, policy: true }],
  districts: [{
    district: 'moema', district_name: 'Moema', approved: 5, green_weeks_8: 2, ok: true,
    weeks: [{ week: '2026-12-14', requests: 8, in_2h: 6 }, { week: '2026-12-07', requests: 9, in_2h: 7 }],
  }],
  city: { districts_green_8w: 0, paid_total: 12, paid_30d: 4, repurchase: { clients: 4, again: 1 }, disputed: 1, commission_on: false },
  country: { paid_30d: 4 },
};
const row = (table: HTMLElement, label: string | RegExp) => within(table).getByRole('row', { name: label });

describe('gate scoreboard (plan LO-06)', () => {
  it('builds the 4 levels with value, target and what is missing', () => {
    const levels = gateLevels(gates);
    expect(levels.map(level => level.key)).toEqual(['categoria', 'distrito', 'cidade', 'pais']);
    const [aprovados, pedidos, politica] = levels[0].groups[0].items;
    expect(levels[0].groups[0].title).toBe('Diarista · Moema');
    expect(aprovados).toMatchObject({ value: '3', target: '5', missing: '2', ok: false });
    expect(pedidos).toMatchObject({ value: '4', target: '3', missing: null, ok: true });
    expect(politica).toMatchObject({ value: t.sim, ok: true });
    const semana = levels[1].groups[0].items;
    expect(semana[0]).toMatchObject({ label: t.itens.semana('14/12'), value: '8', ok: true });
    expect(semana[1]).toMatchObject({ value: '75%', target: '70%', ok: true });
    expect(semana.find(item => item.key === 'horas')).toMatchObject({ value: null, target: t.aMao, ok: null });
    const cidade = levels[2].groups[0].items;
    expect(cidade.find(item => item.key === 'pagosTotal')).toMatchObject({ value: '12', target: '200', missing: '188', ok: false });
    expect(cidade.find(item => item.key === 'recompra')).toMatchObject({ value: '25%', missing: '5 p.p.', ok: false });
    expect(cidade.find(item => item.key === 'disputas')).toMatchObject({ value: '8%', target: '< 5%', ok: false });
    expect(levels[3].groups[0].items.find(item => item.key === 'pagosMes')).toMatchObject({ value: '4', target: '1000', missing: '996' });
  });

  describe('on the Painel', () => {
    beforeEach(() => {
      resetWorld({ tables: { admin_liquidity_gates: [gates] } });
    });

    it('shows the 4 levels with today, target and missing', async () => {
      renderAdmin('/admin/painel');
      const section = await screen.findByRole('region', { name: t.titulo });
      const cell = await within(section).findByRole('table', { name: 'Diarista · Moema' });
      for (const level of ['Categoria', 'Distrito', 'Cidade', 'País']) {
        expect(within(section).getByRole('heading', { name: level, level: 3 })).toBeInTheDocument();
      }
      expect(row(cell, /Profissionais aprovados/)).toHaveTextContent(/352/);
      expect(row(cell, /Pedidos válidos em 14 dias/)).toHaveTextContent(t.pronto);
      const city = within(section).getByRole('table', { name: 'Cidade' });
      expect(row(city, /Serviços pagos no total/)).toHaveTextContent(/12200188/);
      expect(row(city, /Segunda pessoa operando/)).toHaveTextContent(t.aMao);
    });

    it('says when the cell was not saved yet', async () => {
      resetWorld({ tables: { admin_liquidity_gates: [{ ...gates, cell: [], districts: [] }] } });
      renderAdmin('/admin/painel');
      expect(await screen.findByText(t.semCelula)).toBeInTheDocument();
    });
  });
});
