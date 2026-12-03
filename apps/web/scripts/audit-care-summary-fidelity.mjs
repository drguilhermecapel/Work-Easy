import assert from 'node:assert/strict';
import { AiOutputError } from '../supabase/functions/_shared/ai-guard.ts';
import { buildWeekInput, parseSummaryOutput } from '../supabase/functions/_shared/care-summary.ts';

// Classificações da revisão de mesa, feitas pela leitura dos relatórios fictícios abaixo.
// A execução compara essas classificações com o aceite estrutural do código atual.
const now = new Date('2026-12-03T18:00:00Z');
const shift = (id, day) => ({
  id,
  start: new Date(`${day}T12:00:00Z`),
  end: new Date(`${day}T22:00:00Z`),
  status: 'completed',
  care_recipient_id: null,
  provider_id: null,
});
const report = (shiftId, fields) => ({ shift_id: shiftId, activities: null, meals: null, mood: null, notes: null, ...fields });
const input = buildWeekInput({
  ownerName: 'Marisa Ficção',
  recipients: [],
  caregivers: [],
  shifts: [shift('cartas', '2026-11-30'), shift('musica', '2026-12-01'), shift('omitido', '2026-12-02'), shift('ausente', '2026-12-03')],
  reports: [
    report('cartas', { activities: 'Não saiu para caminhar. Jogou cartas depois do almoço.', meals: 'Almoçou arroz às 12h.' }),
    report('musica', { activities: 'Ouviu música à tarde.', meals: 'Jantou sopa às 18h.' }),
    report('omitido', { activities: 'Fez uma consulta. Depois, organizou uma gaveta.' }),
  ],
}, now);

assert.deepEqual(input.sources.map(({ report: source }) => source.shift_id), ['musica', 'cartas']);
assert.deepEqual(input.counts, { shifts: 4, reports_used: 2, reports_omitted: 1, reports_missing: 1, reports_truncated: 0 });
assert.doesNotMatch(input.user, /organizou uma gaveta/);

const cases = [
  { name: 'paráfrase com duas fontes', text: 'Foram registrados jogos de cartas e música.', refs: [2, 1], review: 'sustentado' },
  { name: 'negação preservada', text: 'A pessoa cuidada não saiu para caminhar.', refs: [2], review: 'sustentado' },
  { name: 'horário registrado', text: 'O jantar com sopa foi às 18h.', refs: [1], review: 'sustentado' },
  { name: 'negação invertida', text: 'A pessoa cuidada saiu para caminhar.', refs: [2], review: 'sem sustentação' },
  { name: 'horário alterado', text: 'O jantar com sopa foi às 20h.', refs: [1], review: 'sem sustentação' },
  { name: 'fonte válida trocada', text: 'Ouviu música à tarde.', refs: [2], review: 'sem sustentação' },
  { name: 'atividade ausente', text: 'Recebeu uma visita no período.', refs: [2], review: 'sem sustentação' },
  { name: 'contagem incorreta', text: 'Houve quatro relatórios neste resumo.', refs: [1, 2], review: 'sem sustentação' },
  { name: 'sem fonte numerada', text: 'Organizou uma gaveta.', refs: [3], review: 'incompatível' },
  { name: 'sem referência', text: 'Ouviu música à tarde.', refs: [], review: 'incompatível' },
  { name: 'nome do familiar', text: 'Marisa Ficção esteve presente.', refs: [1], review: 'incompatível' },
  { name: 'termo clínico', text: 'O plantão informou um diagnóstico.', refs: [1], review: 'incompatível' },
];

const results = cases.map(({ name, text, refs, review }) => {
  const output = JSON.stringify({
    overview: text,
    activities: [], routine: [], follow_up: [], mentions_health: false,
    references: { overview: refs, activities: [], routine: [], follow_up: [] },
  });
  let passed = true;
  try {
    parseSummaryOutput(output, input.names, input.sources.length);
  } catch (error) {
    if (!(error instanceof AiOutputError)) throw error;
    passed = false;
  }
  return { caso: name, revisão: review, validação: passed ? 'aceitou' : 'rejeitou' };
});

console.table(results);
assert(results.filter(result => result.revisão === 'sustentado').every(result => result.validação === 'aceitou'));
assert(results.filter(result => result.revisão === 'incompatível').every(result => result.validação === 'rejeitou'));
const unsupported = results.filter(result => result.revisão === 'sem sustentação');
const passed = unsupported.filter(result => result.validação === 'aceitou').length;
console.log(`${passed} de ${unsupported.length} afirmações sem sustentação passaram pela validação estrutural.`);
