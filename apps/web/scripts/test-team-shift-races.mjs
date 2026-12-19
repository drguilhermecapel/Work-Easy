// Use the same disposable database and real two-session barrier as the other CI races.
import assert from 'node:assert/strict';
import { act, race, run, withRaceDatabase } from './ride-race-harness.mjs';

const rpc = (action, data) =>
  "select public.team_shifts_action('" + action + "', '" + JSON.stringify(data).replaceAll("'", "''") + "'::jsonb)";
const contenders = ['provider_c', 'provider_d'];
const oneWinner = (results, expectedError) => {
  const winners = results.filter(result => result.status === 'fulfilled');
  assert.equal(winners.length, 1, results.map(r => r.reason?.message ?? r.value).join('\n'));
  const loser = results.find(result => result.status === 'rejected');
  assert.match(loser.reason.message, expectedError);
  return results.indexOf(winners[0]);
};

await withRaceDatabase({ prefix: 'team_shift_test_' }, async database => {
  await run(database, "select tests.setup_fixture(); update public.occupation_policies set price_units='{plantao}' where occupation_slug='t-reparo';");
  const perform = async (role, action, body) => JSON.parse((await act(database, role, rpc(action, body))).split('\n').at(-1));
  const manage = (action, body) => perform('client_a', action, body);
  const { id: team_id } = await manage('create_team', { name: 'Equipe local', sector: 'Setor', unit: 'Unidade' });
  const { code } = await manage('invite', { team_id });
  const first = oneWinner(await race(database, contenders.map(role => [role, rpc('join', { code })])), /team_invite_invalid/);
  const invite = async role => perform(role, 'join', await manage('invite', { team_id }));
  await invite(contenders[1 - first]);
  await invite('provider_e');
  const start = Date.now() + 7 * 86400000;
  const { id: shift_id } = await manage('publish', {
    team_id, occupation_slug: 't-reparo', rate_cents: 10000, intermediated: false,
    starts_at: new Date(start).toISOString(), ends_at: new Date(start + 3600000).toISOString(),
  });
  const uid = role => run(database, "select tests.uid('" + role + "');");
  await perform('provider_e', 'apply', { shift_id });
  const owner = await uid('provider_e');
  await manage('select', { shift_id, provider_id: owner });
  const { id: change_id } = await perform('provider_e', 'change', { shift_id, kind: 'cover' });
  const winner = oneWinner(await race(database, contenders.map(role => [role, rpc('accept_change', { change_id })])), /not_allowed/);
  const assignee = () => run(database, "select provider_id from private.team_shifts where id='" + shift_id + "';");
  assert.equal(await assignee(), owner, 'a aceitação depende da decisão do gestor');
  oneWinner(await race(database, [0, 1].map(() => ['client_a', rpc('approve_change', { change_id })])), /team_shift_closed/);
  assert.equal(await assignee(), await uid(contenders[winner]), 'o gestor confirmou um único substituto');
  assert.equal(await act(database, contenders[1 - winner], 'select public.team_shift_agenda()'), '[]');
  console.log('Plantões: convite, substituição e aprovação concorrentes passaram.');
});
