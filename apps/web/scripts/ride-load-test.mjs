/** Load of the dispatch by position on a local PostgreSQL (plan DM-14): made-up drivers send contacts while made-up
 * passengers ask for rides. It works on a disposable copy that it creates and drops, never on a hosted project, and
 * refuses a database in the real mode. It needs pgbench, which comes with the PostgreSQL client.
 *   PGHOST=127.0.0.1 PGPORT=54322 node scripts/ride-load-test.mjs --scenario pequeno [--seconds 60]
 * Prints one JSON. What it does not measure: the network, the API in front of the database and the delivery of the
 * live messages. The server of the hosting is another one: compare the shape, and repeat there before opening. */
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { run, withRaceDatabase } from './ride-race-harness.mjs';

const SCENARIOS = {
  pequeno: { drivers: 50, perMinute: 10 },
  medio: { drivers: 500, perMinute: 100 },
  grande: { drivers: 2000, perMinute: 400 },
};
const option = (name, fallback) => {
  const at = process.argv.indexOf('--' + name);
  return at < 0 ? fallback : process.argv[at + 1];
};
const name = option('scenario', 'pequeno');
const seconds = Number(option('seconds', 60));
const scenario = SCENARIOS[name];
if (!scenario) throw new Error('Cenário inválido. Use: ' + Object.keys(SCENARIOS).join(', ') + '.');
if (!Number.isInteger(seconds) || seconds < 10 || seconds > 600) throw new Error('Use de 10 a 600 segundos.');
if (process.env.RIDE_TEST_DB_CONTAINER) throw new Error('A carga usa o pgbench desta máquina: aponte PGHOST e PGPORT para a porta do banco local.');
if ((await run(process.env.PGDATABASE ?? 'postgres', 'select environment from private.ride_deployment;')) === 'live')
  throw new Error('Este banco está no modo real. A carga só roda na simulação local.');

// As on the hosting (read on 2026-12-23), where the server does not compile queries. With it on, the compilation of a
// short query takes hundreds of milliseconds, and the test would measure that. Read by psql and by pgbench.
process.env.PGOPTIONS = [process.env.PGOPTIONS, '-c jit=off'].filter(Boolean).join(' ');

const percentile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)] : null);
const summary = (values) => {
  const sorted = values.toSorted((a, b) => a - b);
  const ms = (p) => (sorted.length ? Math.round(percentile(sorted, p) * 10) / 10 : null);
  return { count: sorted.length, p50_ms: ms(0.5), p95_ms: ms(0.95), p99_ms: ms(0.99), max_ms: ms(1) };
};

const report = await withRaceDatabase({ prefix: 'ride_load_test_', fixture: './fixtures/243_ride_proximity.sql' }, async (database) => {
  const { drivers, perMinute } = scenario;
  const passengers = Math.ceil((perMinute * seconds) / 60) + 5;
  await run(database, 'begin;\n' + (await readFile(new URL('./fixtures/256_ride_load.sql', import.meta.url), 'utf8')) + `\nselect tests.load_people(${drivers}, ${passengers});\ncommit;\nanalyze;`);
  const folder = await mkdtemp(join(tmpdir(), 'ride-load-'));
  try {
    // One pgbench per kind of call. `rate` is per second; the delay of a late start counts as waiting time
    const streams = {
      beat: { rate: drivers / 12, clients: 8, sql: `\\set n random(1, ${drivers})\nselect tests.load_beat(:n);` },
      trip: { rate: perMinute / 5, clients: 4, sql: 'select tests.load_trip();' },
      ask: { rate: perMinute / 60, clients: 6, sql: "select nextval('tests.load_ask_n') as n \\gset\nselect tests.load_price(:n);\nselect tests.load_ask(:n);" },
      accept: { rate: perMinute / 20, clients: 4, sql: 'select tests.load_accept() as n \\gset\n\\if :n\nselect tests.load_leave(:n);\n\\endif' },
      view: { rate: perMinute / 5, clients: 4, sql: 'select tests.load_view();' },
      search: { rate: 5, clients: 1, sql: 'select tests.load_search();' },
      job: { clients: 1, sql: 'select private.recover_proximity_dispatch();\n\\sleep 5 s' },
    };
    const before = JSON.parse(await run(database, "select json_build_object('wal', pg_current_wal_lsn(), 'size', pg_database_size(current_database()));"));
    await Promise.all(Object.entries(streams).map(async ([key, { rate, clients, sql }]) => {
      const file = join(folder, key + '.sql');
      await writeFile(file, sql + '\n');
      const args = ['-n', '-T', String(seconds), '-c', String(clients), '-j', '1', '-f', file, '-l', '--log-prefix', join(folder, key),
        ...(rate ? ['-R', String(rate)] : []), '-h', process.env.PGHOST ?? '/tmp', '-p', process.env.PGPORT ?? '54322', '-U', process.env.PGUSER ?? 'postgres', database];
      await new Promise((resolve, reject) => {
        const child = spawn('pgbench', args, { stdio: ['ignore', 'ignore', 'pipe'] });
        let err = '';
        child.stderr.on('data', (chunk) => (err += chunk));
        child.on('error', reject);
        child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(key + ': ' + err.trim()))));
      });
    }));
    // Time of each transaction, in microseconds: third column of the log
    const files = await readdir(folder);
    const times = async (key) => {
      const logs = await Promise.all(files.filter((file) => file.startsWith(key + '.') && !file.endsWith('.sql')).map((file) => readFile(join(folder, file), 'utf8')));
      return summary(logs.join('').split('\n').filter(Boolean).map((line) => Number(line.split(' ')[2]) / 1000));
    };
    const inside = JSON.parse(await run(database, `select json_build_object(
      'offer', (select coalesce(json_agg(ms), '[]') from (select extract(epoch from (select min(h.at) from private.ride_offer_history h where h.leg_id = r.leg and h.state = 'offered') - r.asked_at) * 1000 as ms
        from tests.load_rides r where r.leg is not null) x where ms is not null),
      'asked', (select count(*) from tests.load_rides where leg is not null),
      'accepted', (select count(*) from private.ride_events where to_status = 'accepted'),
      'messages', (select count(*) from realtime.messages),
      'errors', (select coalesce(json_object_agg(k, n), '{}') from (select step || ': ' || message as k, count(*) as n from tests.load_errors group by 1) e),
      'wal', pg_wal_lsn_diff(pg_current_wal_lsn(), '${before.wal}'), 'size', pg_database_size(current_database()) - ${before.size});`));
    const { count: offered, ...firstOffer } = summary(inside.offer);
    return {
      scenario: name, drivers, requests_per_minute: perMinute, seconds, cpus: cpus().length,
      postgres: await run(database, 'show server_version;'),
      heartbeat: await times('beat'), heartbeat_in_ride: await times('trip'), price_and_request: await times('ask'), first_offer: { requests: inside.asked, offered, ...firstOffer },
      accept: { rides: inside.accepted }, passenger_view: await times('view'), nearby_search: await times('search'),
      live_messages: { sent: inside.messages, per_ride: inside.accepted ? Math.round((inside.messages / inside.accepted) * 10) / 10 : null },
      database: { wal_mb: Math.round(inside.wal / 1e5) / 10, growth_mb: Math.round(inside.size / 1e5) / 10 },
      errors: inside.errors,
    };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
console.log(JSON.stringify(report, null, 2));
