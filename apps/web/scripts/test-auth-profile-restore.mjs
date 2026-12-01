/** Local recovery rehearsal in two disposable databases with synthetic accounts. */
import assert from 'node:assert/strict';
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

console.log('Restauro sintético de Auth e perfis validado em banco descartável.');
