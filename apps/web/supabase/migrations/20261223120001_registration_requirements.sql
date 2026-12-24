-- Plan FD-08: what a registration asks, by country, as data. It describes what São Paulo asks today and decides nothing:
-- the server still checks a provider by occupation_policies.verification and a driver by ride_submit_dossier.
create table public.registration_requirements (
  id bigint generated always as identity primary key,
  country text not null check (country ~ '^[A-Z]{2}$'),
  role text not null check (role in ('provider', 'driver')),
  -- Null: asked of everyone in the role
  occupation_slug text references public.occupations (slug) on delete cascade,
  requirement_key text not null check (requirement_key ~ '^[a-z][a-z_]{1,39}$'),
  kind text not null check (kind in ('document', 'selfie', 'field', 'check')),
  required boolean not null default true,
  position smallint not null check (position > 0),
  check (occupation_slug is null or role = 'provider'),
  constraint registration_requirements_once unique nulls not distinct (country, role, occupation_slug, requirement_key)
);
create index registration_requirements_occupation on public.registration_requirements (occupation_slug) where occupation_slug is not null;
comment on table public.registration_requirements is
  'O que o cadastro pede, por país e papel. O que varia por ocupação no Brasil continua em occupation_policies.verification.';

insert into public.registration_requirements (country, role, requirement_key, kind, position)
select 'BR', v.role, v.key, v.kind, row_number() over (partition by v.role order by v.n)
  from (values
    -- The simple registration (start_provider and the phone of the account), then the steps every occupation asks
    (1, 'provider', 'display_name', 'field'), (2, 'provider', 'occupation', 'field'),
    (3, 'provider', 'neighborhood', 'field'), (4, 'provider', 'phone', 'field'),
    (5, 'provider', 'documento', 'document'), (6, 'provider', 'selfie', 'selfie'), (7, 'provider', 'cadastro_fiscal', 'check'),
    -- The driver: ride_apply_driver, ride_begin_dossier and ride_set_vehicle_color, then the files of the dossier
    (11, 'driver', 'vehicle', 'field'), (12, 'driver', 'display_name', 'field'), (13, 'driver', 'public_driver_number', 'field'),
    (14, 'driver', 'vehicle_model', 'field'), (15, 'driver', 'vehicle_plate', 'field'), (16, 'driver', 'vehicle_color', 'field'),
    (17, 'driver', 'privacy_version', 'check'),
    (18, 'driver', 'driver_photo', 'selfie'), (19, 'driver', 'driver_license', 'document'), (20, 'driver', 'municipal_permit', 'document'),
    (21, 'driver', 'vehicle_photo', 'document'), (22, 'driver', 'vehicle_license', 'document'),
    (23, 'driver', 'vehicle_certificate', 'document'), (24, 'driver', 'insurance', 'document')
  ) v(n, role, key, kind);

alter table public.registration_requirements enable row level security;
revoke all on public.registration_requirements from public, anon, authenticated, service_role;
grant select on public.registration_requirements to anon, authenticated, service_role;
create policy registration_requirements_read on public.registration_requirements for select to anon, authenticated using (true);
