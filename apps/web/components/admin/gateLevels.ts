import { portoes as t } from '../../copy/admin/portoes';
import { formatDateBR } from '../../lib/timezone';
import type { LiquidityGates } from '../../services/admin';

// The 4 gate levels of O08 (plan LO-06), built from the read: each item with today's value, the target and
// what is missing. Items that live outside the database come back as "À mão" (ok = null).

export interface GateItem {
  key: string;
  label: string;
  /** Today's value as shown, or null for an item checked by hand. */
  value: string | null;
  target: string;
  /** What is missing as shown, or null when reached or by hand. */
  missing: string | null;
  ok: boolean | null;
}

const count = (key: string, label: string, value: number, target: number): GateItem =>
  ({ key, label, value: String(value), target: String(target), missing: value >= target ? null : String(target - value), ok: value >= target });
const percent = (key: string, label: string, part: number, whole: number, target: number, below = false): GateItem => {
  const value = whole ? Math.round((100 * part) / whole) : 0;
  const ok = whole > 0 && (below ? value < target : value >= target);
  return { key, label, value: whole ? `${value}%` : '—', target: `${below ? '< ' : ''}${target}%`, ok,
    missing: ok ? null : below ? (whole ? `${value - target + 1} p.p.` : null) : `${target - value} p.p.` };
};
const yes = (key: string, label: string, value: boolean): GateItem =>
  ({ key, label, value: value ? t.sim : t.nao, target: t.sim, missing: null, ok: value });
const byHand = (key: string, label: string): GateItem => ({ key, label, value: null, target: t.aMao, missing: null, ok: null });

const day = (iso: string) => formatDateBR(iso).slice(0, 5);

/** Groups of items per level, from the read. */
export function gateLevels(g: LiquidityGates) {
  const names: Record<string, string> = { diarista: 'Diarista', passadeira: 'Passadeira' };
  const categoria = g.cell.map(c => ({
    title: `${names[c.occupation] ?? c.occupation} · ${c.district_name}`,
    items: [count('aprovados', t.itens.aprovados, c.approved, 5), count('pedidos14', t.itens.pedidos14, c.requests_14d, 3), yes('politica', t.itens.politica, c.policy)],
  }));
  const distrito = g.districts.map(d => ({
    title: d.district_name,
    items: [
      ...d.weeks.flatMap(w => [
        count('semana-' + w.week, t.itens.semana(day(w.week)), w.requests, 8),
        percent('semana2h-' + w.week, t.itens.semana2h(day(w.week)), w.in_2h, w.requests, 70),
      ]),
      count('aprovados', t.itens.aprovados, d.approved, 5),
      byHand('horas', t.itens.horasDono),
    ],
  }));
  const c = g.city;
  const cidade = [{ title: t.niveis.cidade.titulo, items: [
    count('distritos', t.itens.distritosVerdes, c.districts_green_8w, 3),
    count('pagosTotal', t.itens.pagosTotal, c.paid_total, 200),
    count('pagos30', t.itens.pagos30, c.paid_30d, 100),
    percent('recompra', t.itens.recompra, c.repurchase.again, c.repurchase.clients, 30),
    percent('disputas', t.itens.disputas, c.disputed, c.paid_total, 5, true),
    yes('comissao', t.itens.comissao, c.commission_on),
    byHand('conciliada', t.itens.conciliada), byHand('semToque', t.itens.semToque),
    byHand('segunda', t.itens.segunda), byHand('local', t.itens.local),
  ] }];
  const pais = [{ title: t.niveis.pais.titulo, items: [
    byHand('cidades', t.itens.cidades),
    count('pagosMes', t.itens.pagosMes, g.country.paid_30d, 1000),
    byHand('custoFixo', t.itens.custoFixo), byHand('moeda', t.itens.moeda), byHand('parecer', t.itens.parecer),
  ] }];
  return [
    { key: 'categoria', ...t.niveis.categoria, groups: categoria },
    { key: 'distrito', ...t.niveis.distrito, groups: distrito },
    { key: 'cidade', ...t.niveis.cidade, groups: cidade },
    { key: 'pais', ...t.niveis.pais, groups: pais },
  ];
}
