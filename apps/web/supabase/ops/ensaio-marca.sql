-- Marks a database as the rehearsal (ensaio) project. Run ONLY by .github/workflows/ensaio.yml,
-- right after the rebuild, in the GitHub environment "ensaio" (plan EN-01). Production never runs
-- this file: the workflow refuses the production project before any step, and
-- supabase/ops/ensaio-janela.sql aborts on a database without this mark.
create table if not exists private.ensaio_marker (
  singleton boolean primary key default true check (singleton),
  marked_at timestamptz not null default now(),
  note text not null default 'Projeto de ensaio: dados de teste, nunca produção'
);
revoke all on private.ensaio_marker from public, anon, authenticated, service_role;
insert into private.ensaio_marker default values on conflict (singleton) do nothing;
