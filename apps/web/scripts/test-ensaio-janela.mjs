/** supabase/ops/ensaio-janela.sql on a disposable database with every migration (plan EN-01):
 * it refuses a database without the ensaio mark, refuses a duty roster with fewer than 2 admins,
 * opens the 30-day window and can run again without duplicating anything. Synthetic accounts only.
 *   RIDE_TEST_DB_CONTAINER=supabase_db_workeasy PGHOST=127.0.0.1 PGPORT=5432 node scripts/test-ensaio-janela.mjs */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { run, withRaceDatabase } from './ride-race-harness.mjs';

const janela = await readFile(new URL('../supabase/ops/ensaio-janela.sql', import.meta.url), 'utf8');
const marca = await readFile(new URL('../supabase/ops/ensaio-marca.sql', import.meta.url), 'utf8');

/** What the workflow puts in front of the file: the accounts from the secrets of the environment. */
const contas = (rows) =>
  'create temp table ensaio_contas (papel text, email text);\n' +
  (rows.length ? 'insert into ensaio_contas values ' + rows.map(([p, e]) => `('${p}', '${e}')`).join(', ') + ';\n' : '');

const refuses = async (db, sql, message) => {
  await assert.rejects(run(db, sql), (error) => error.message.includes(message));
};

await withRaceDatabase(
  {
    prefix: 'ensaio_janela_',
    referenceTables: [
      'private.ride_deployment',
      'private.ride_network',
      'private.ride_markets',
      'private.ride_signal_settings',
      'private.ride_receipt_policy',
      'public.platform_settings',
    ],
  },
  async (db) => {
    for (const key of ['ensaio_admin_1', 'ensaio_admin_2', 'ensaio_motorista_1', 'ensaio_passageiro_1'])
      await run(db, `select tests.create_user('${key}');`);
    const all = contas([
      ['admin', 'ensaio_admin_1@test.local'],
      ['admin', 'ensaio_admin_2@test.local'],
      ['motorista', 'ensaio_motorista_1@test.local'],
      ['passageiro', 'ensaio_passageiro_1@test.local'],
    ]);

    // Without the mark nothing changes: production can never be seeded by mistake
    await refuses(db, all + janela, 'banco sem a marca de ensaio');
    assert.equal(await run(db, 'select environment from private.ride_deployment;'), 'simulation');

    await run(db, marca);
    // Without the list of accounts, or with a single admin, the roster cannot be staffed
    await refuses(db, janela, 'faltou a lista de contas');
    await refuses(db, contas([['admin', 'ensaio_admin_1@test.local']]) + janela, '2 contas administrativas');

    const summary = await run(db, all + janela);
    assert.match(summary, /^live\|3\|/m, 'real mode with the three districts open');

    const state = async () =>
      run(
        db,
        `select concat_ws('|',
          (select environment from private.ride_deployment),
          (select count(*) from private.ride_network where environment = 'live' and module_enabled and quote_enabled and dispatch_enabled and not monetization_enabled),
          (select count(*) from private.ride_area_authorizations where until_at > now() + interval '29 days'),
          (select count(*) from private.ride_approach_routes where environment = 'live' and reference = 'ENSAIO-MATRIZ'),
          (select count(*) from private.ride_tariffs where environment = 'live'),
          (select count(*) from private.ride_route_areas where environment = 'live' and source_ref = 'ENSAIO-RETANGULO'),
          (select count(*) from private.ride_market_areas where environment = 'live' and market = 'sao-paulo'),
          (select count(*) from public.admins),
          (select count(*) from private.ride_pilot where approved_ref = 'ENSAIO-JANELA'),
          (select count(*) from private.ride_coverage),
          (select count(*) from private.ride_coverage where lead_id <> backup_id),
          (select count(*) from private.ride_support_channels),
          (select location_enabled from private.ride_signal_settings),
          (select value::text from public.platform_settings where key = 'journey_tracking_enabled'),
          (select export_enabled from private.ride_receipt_policy where environment = 'live'));`,
      );
    const expected = 'live|1|3|9|1|3|3|2|1|1|1|1|t|true|t';
    assert.equal(await state(), expected);

    // Running again extends the window and duplicates nothing
    await run(db, all + janela);
    assert.equal(await state(), expected);

    // The support channel is the address of one of the two test admins (from the secret, not the repository)
    assert.match(await run(db, 'select address from private.ride_support_channels;'), /^ensaio_admin_[12]@test\.local$/);
  },
);

console.log('Roteiro da janela do ensaio validado em banco descartável.');
