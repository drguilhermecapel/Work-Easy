import assert from 'node:assert/strict';

// Fictitious, independent requests in a single stratum. No services or files are
// read. The normal interval is suitable for illustrating the decision rule,
// with paired or clustered analysis reserved for the design of the real pilot.
const serviceArms = {
  offer: { completed: 21, confirmed: 22, onTime: 20, contributionBase: 2800, failedCost: 300, support: 12, repurchases: 6, mature: 17 },
  comparison: { completed: 20, confirmed: 21, onTime: 20, contributionBase: 2900, failedCost: 200, support: 8, repurchases: 5, mature: 17 },
};
const pilotDays = 28;
const observedThroughDay = 35;
const repurchaseDays = 30;
const average = values => values.reduce((sum, value) => sum + value, 0) / values.length;
const variance = values => {
  const mean = average(values);
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
};
const median = values => {
  const sorted = [...values].sort((left, right) => left - right);
  return average(sorted.slice(Math.floor((sorted.length - 1) / 2), Math.floor(sorted.length / 2) + 1));
};
const money = cents => round(cents / 100);
const round = ratio => Number(ratio.toFixed(2));
const percent = ratio => round(ratio * 100);
const makeGroup = (name, specification) => Array.from({ length: 30 }, (_, index) => ({
  id: `FICTICIO-O08-${name}-${index + 1}`,
  client: `FICTICIO-CLIENTE-${name}-${index + 1}`,
  completedOn: index >= specification.completed ? null : index < specification.mature ? 5 : pilotDays - 1,
  completed: index < specification.completed,
  confirmed: index < specification.confirmed,
  onTime: index < specification.onTime,
  contribution: index < specification.completed
    ? specification.contributionBase + 100 * (index % 5)
    : index < specification.completed + 3 ? -specification.failedCost : 0,
  supportMinutes: specification.support,
  netHourlyIncome: (name === 'offer' ? 4900 : 5000) + 100 * (index % 5),
}));
const followUps = (group, count) => group.slice(0, count).map((row, index) => ({
  id: `${row.id}-recompra`,
  client: row.client,
  completedOn: row.completedOn + (index === 0 ? repurchaseDays : 12),
}));

// The first completed service in the cohort anchors each client's observation
// window. Subsequent services may complete after enrollment ends.
function measureRepurchase(group, subsequentServices, throughDay) {
  const firstByClient = new Map();
  const completed = group.filter(row => row.completedOn !== null && row.completedOn <= throughDay);
  for (const row of completed) {
    const previous = firstByClient.get(row.client);
    if (!previous || row.completedOn < previous.completedOn) firstByClient.set(row.client, row);
  }
  const mature = [...firstByClient.values()].filter(row => row.completedOn + repurchaseDays <= throughDay);
  const services = [...completed, ...subsequentServices];
  const repeated = mature.filter(first => services.some(row => row.client === first.client && row.id !== first.id
    && row.completedOn !== null && row.completedOn > first.completedOn && row.completedOn <= first.completedOn + repurchaseDays));
  return {
    matureClients: mature.length,
    pendingClients: firstByClient.size - mature.length,
    repeatClients: repeated.length,
  };
}

const offer = makeGroup('oferta', serviceArms.offer);
const comparison = makeGroup('controle', serviceArms.comparison);
const summarize = (group, subsequentServices) => ({
  eligible: group.length,
  completed: group.filter(row => row.completed).length,
  punctuality: group.filter(row => row.onTime).length / group.filter(row => row.confirmed).length,
  income: median(group.filter(row => row.completed).map(row => row.netHourlyIncome)),
  support: average(group.map(row => row.supportMinutes)),
  contribution: average(group.map(row => row.contribution)),
  repurchase: measureRepurchase(group, subsequentServices, observedThroughDay),
});
const display = ({ eligible, completed, punctuality, income, support, contribution, repurchase }) => ({
  elegiveis: eligible, concluidos: completed, conversaoPct: percent(completed / eligible),
  pontualidadePct: percent(punctuality), rendaLiquidaMedianaPorHoraReais: money(income),
  minutosSuportePorElegivel: support, contribuicaoPorElegivelReais: money(contribution),
  clientesComJanelaDeRecompraCompleta: repurchase.matureClients,
  clientesAguardandoJanelaDeRecompra: repurchase.pendingClients,
  clientesComRecompra: repurchase.repeatClients,
  recompraEm30DiasPct: repurchase.matureClients ? percent(repurchase.repeatClients / repurchase.matureClients) : null,
});
const offerResult = summarize(offer, followUps(offer, serviceArms.offer.repurchases));
const comparisonResult = summarize(comparison, followUps(comparison, serviceArms.comparison.repurchases));
const difference = offerResult.contribution - comparisonResult.contribution;
const standardError = Math.sqrt(
  variance(offer.map(row => row.contribution)) / offer.length
  + variance(comparison.map(row => row.contribution)) / comparison.length,
);
const lower = difference - 1.96 * standardError;
const upper = difference + 1.96 * standardError;

const publicRequests = 12;
const publicCompleted = 9;
const fare = 1700;
const commission = 170;
const pspFee = 75;
const driverSplit = fare - commission;
const publicDriverCost = 330;
const publicDriverOnlineMinutes = 42;
const publicIncome = (driverSplit - publicDriverCost) * 60 / publicDriverOnlineMinutes;
const publicIncomeFloor = 1600;
const budget = 500_000;
const externalCommitment = 73_000;
const confirmedTrips = publicCompleted + offerResult.completed;
const reserved = externalCommitment + confirmedTrips * fare;
const canReserve = additional => reserved + additional <= budget;
const eligible = new Set([...offer, ...comparison].map(row => row.id)).size + publicRequests;
const checks = {
  janelaExploratoria: eligible >= 50 && eligible <= 100,
  pontualidade: offerResult.punctuality >= 0.9 && comparisonResult.punctuality - offerResult.punctuality <= 0.05,
  rendaNoRecorteVinculado: offerResult.income >= 0.95 * comparisonResult.income,
  suporte: offerResult.support <= 15,
  pisoAvulsa: publicIncome >= publicIncomeFloor,
  margemAvulsa: commission - pspFee > 0,
  teto: canReserve(0),
  horizonteDeRecompraCompleto: [offerResult, comparisonResult].every(({ repurchase }) =>
    repurchase.matureClients > 0 && repurchase.pendingClients === 0),
  contribuicaoIncrementalPositiva: lower > 0,
};
const boundaryCohort = [
  { id: 'a1', client: 'a', completedOn: 5 },
  { id: 'a1', client: 'a', completedOn: 5 },
  { id: 'b1', client: 'b', completedOn: 5 },
  { id: 'c1', client: 'c', completedOn: 6 },
  { id: 'd1', client: 'd', completedOn: null },
];
const boundaryFollowUps = [
  { id: 'a2', client: 'a', completedOn: 35 },
  { id: 'a2', client: 'a', completedOn: 35 },
  { id: 'b2', client: 'b', completedOn: 36 },
  { id: 'c2', client: 'c', completedOn: 29 },
  { id: 'd2', client: 'd', completedOn: 13 },
];
assert.deepEqual(measureRepurchase(boundaryCohort, boundaryFollowUps, 35), { matureClients: 2, pendingClients: 1, repeatClients: 1 });
assert.deepEqual(measureRepurchase(boundaryCohort, boundaryFollowUps, 36), { matureClients: 3, pendingClients: 0, repeatClients: 2 });
const immature = measureRepurchase(boundaryCohort, boundaryFollowUps, 34);
assert.deepEqual(immature, { matureClients: 0, pendingClients: 3, repeatClients: 0 });
assert.equal(display({ ...offerResult, repurchase: immature }).recompraEm30DiasPct, null);
assert.deepEqual(offerResult.repurchase, { matureClients: 17, pendingClients: 4, repeatClients: 6 });
assert.deepEqual(comparisonResult.repurchase, { matureClients: 17, pendingClients: 3, repeatClients: 5 });
assert.equal(eligible, 72);
assert.ok(lower < 0 && upper > 0);
assert.equal(fare, pspFee + driverSplit + (commission - pspFee));
assert.equal(reserved, 124_000);
assert.ok(canReserve(budget - reserved));
assert.equal(canReserve(budget - reserved + 1), false);
assert.equal(Object.values(checks).every(Boolean), false);

console.log(JSON.stringify({
  ambiente: 'SIMULAÇÃO — DADOS FICTÍCIOS',
  janelaDias: pilotDays,
  diaDeCorteDaObservacao: observedThroughDay,
  elegiveis: eligible,
  transporteVinculado: {
    oferta: display(offerResult),
    controle: display(comparisonResult),
    apresentadas: 28,
    aceitas: 22,
    aceiteSobreApresentadasPct: percent(22 / 28),
    contribuicaoIncrementalPorElegivelReais: money(difference),
    intervaloAproximado95Reais: [money(lower), money(upper)],
  },
  avulsas: {
    elegiveis: publicRequests,
    concluidas: publicCompleted,
    conversaoPct: percent(publicCompleted / publicRequests),
    rendaLiquidaPorHoraOnlineReais: money(publicIncome),
    pisoFicticioPorHoraReais: money(publicIncomeFloor),
    margemPorCorridaReais: money(commission - pspFee),
  },
  conciliacaoPorCorridaReais: {
    bruto: money(fare), comissao: money(commission), taxaPsp: money(pspFee),
    liquidoAposTaxa: money(fare - pspFee), repasse: money(driverSplit), saldoOperacional: money(commission - pspFee),
  },
  reservaFicticia: {
    tetoReais: money(budget), compromissosExternosReais: money(externalCommitment),
    reservaTotalReais: money(reserved), saldoReais: money(budget - reserved),
  },
  guardas: checks,
  decisao: Object.values(checks).every(Boolean) ? 'Expandir no cenário' : 'Encerrar a janela simulada sem expandir',
}, null, 2));
