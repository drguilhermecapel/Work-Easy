/** Local recovery rehearsal in two disposable databases with synthetic accounts. */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { act, dumpTestDatabase, run, withRaceDatabase } from './ride-race-harness.mjs';

await withRaceDatabase({ prefix: 'backup_source_' }, async (source) => {
  const before = await run(source, "select tests.create_user('before_restore_point', 'Perfil de ensaio');");
  const snapshot = await dumpTestDatabase(source, '--data-only', '-t', 'auth.users', '-t', 'public.profiles');
  const after = await run(source, "select tests.create_user('after_restore_point');");
  assert.notEqual(before, after);

  await withRaceDatabase({ prefix: 'backup_target_' }, async (target) => {
    // The snapshot already contains profiles. Avoid the sign-up side effect during recovery.
    await run(target, [
      'begin;',
      'alter table auth.users disable trigger on_auth_user_created;',
      snapshot,
      'alter table auth.users enable trigger on_auth_user_created;',
      'commit;',
    ].join('\n'));
    assert.equal(await run(target, 'select id from auth.users;'), before);
    assert.equal(await run(target, 'select id from public.profiles;'), before);
    assert.equal(await act(target, 'before_restore_point', 'select full_name from public.profiles'), 'Perfil de ensaio');

    const newUser = await run(target, "select tests.create_user('after_restore', 'Cadastro após restauro');");
    assert.equal(await act(target, 'after_restore', 'select id from public.profiles'), newUser);
  });
});

// The owner's manual copy (docs/operacao/29-copia-e-restauracao.md): the data of three schemas into a new project that
// already has the migrations and their first rows. Same options as `supabase db dump --data-only -s public,private,auth`.
const prepare = await readFile(new URL('../supabase/ops/restaurar-dados.sql', import.meta.url), 'utf8');
const copyOf = async (database, ...schemas) =>
  'set session_replication_role = replica;\n' + (await dumpTestDatabase(database, '--data-only', ...schemas.flatMap((name) => ['-n', name]))) + '\nreset all;\n';
const seeds = await copyOf(process.env.PGDATABASE ?? 'postgres', 'public', 'private');
const count = (database) =>
  run(
    database,
    `select format('%s.%s=%s', n.nspname, c.relname, (xpath('/row/c/text()',
       query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1])
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'private', 'auth') and c.relkind = 'r' order by 1;`,
  );
await withRaceDatabase({ prefix: 'copy_source_', markets: false }, async (source) => {
  await run(source, seeds);
  await run(source, "select tests.setup_fixture(); update public.platform_settings set value = '7' where key = 'proposal_limit';");
  // A job of the own agenda without an end, written before the rule of the two dates: the copy brings it back.
  await run(source, `begin; set local session_replication_role = replica;
    insert into public.bookings (provider_id, occupation_slug, period, price_cents, status, origin)
      select tests.uid('provider_a'), 't-domestica', tstzrange('2100-01-01', 'infinity'), 10000, 'accepted', 'own'; commit;`);
  const copy = await copyOf(source, 'public', 'private', 'auth');
  await withRaceDatabase({ prefix: 'copy_target_', markets: false }, async (target) => {
    await run(target, seeds);
    await run(target, 'begin;\n' + prepare + copy + 'commit;');
    assert.equal(await count(target), await count(source));
    assert.equal(await run(target, "select value from public.platform_settings where key = 'proposal_limit';"), '7');
    const newUser = await run(target, "select tests.create_user('after_copy', 'Cadastro após a cópia');");
    assert.equal(await act(target, 'after_copy', 'select id from public.profiles'), newUser);
    await assert.rejects(run(target, 'begin;\n' + prepare + 'commit;'), /já tem contas/);
  });
});

console.log('Restauro sintético de Auth e perfis validado em banco descartável.');
