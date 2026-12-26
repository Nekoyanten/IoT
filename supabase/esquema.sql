-- Casa inteligente: tablas y permisos.
-- Ejecútalo completo en el SQL Editor de Supabase. Se puede repetir sin perder datos.

-- ---------- Tablas ----------
create table if not exists public.lecturas_dht11 (   -- conserva el nombre original; hoy mide un DHT22
  id       bigint generated always as identity primary key,
  fecha    timestamptz not null default now(),
  temp_dht float,
  humedad  float,
  calent   boolean default false                     -- aviso de calor encendido
);
create index if not exists lecturas_por_fecha on public.lecturas_dht11 (fecha desc);

create table if not exists public.control (          -- órdenes de la app, una sola fila
  id int primary key default 1 check (id = 1),
  sala   boolean not null default false,
  cuarto boolean not null default false,
  cocina boolean not null default false,
  puerta boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.control (id) values (1) on conflict do nothing;

create table if not exists public.dispositivo (      -- red actual del ESP32
  id int primary key,
  ip text, ssid text,
  updated_at timestamptz default now()
);

create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists control_upd on public.control;
create trigger control_upd before update on public.control
  for each row execute function public.set_updated_at();
drop trigger if exists dispositivo_upd on public.dispositivo;
create trigger dispositivo_upd before update on public.dispositivo
  for each row execute function public.set_updated_at();

-- ---------- Quién puede entrar ----------
-- La clave "anon" va dentro de la app, así que cualquiera puede leerla: no protege nada.
-- Por eso el ESP32 se identifica con su propia clave y la app con tu usuario.
create schema if not exists privado;
revoke all on schema privado from public;
grant usage on schema privado to anon, authenticated;

create table if not exists privado.dispositivos (nombre text primary key, clave_sha256 text not null);
create table if not exists privado.duenos (usuario uuid primary key);
revoke all on privado.dispositivos, privado.duenos from public, anon, authenticated;

create or replace function privado.es_dispositivo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from privado.dispositivos
    where clave_sha256 = encode(sha256(convert_to(
      coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-clave-dispositivo', ''), 'UTF8')), 'hex')
  );
$$;

create or replace function privado.es_dueno() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from privado.duenos where usuario = (select auth.uid()));
$$;

alter table public.lecturas_dht11 enable row level security;
alter table public.control        enable row level security;
alter table public.dispositivo    enable row level security;

-- Quita las reglas anteriores, que dejaban entrar a cualquiera
drop policy if exists "lecturas_select" on public.lecturas_dht11;
drop policy if exists "lecturas_insert" on public.lecturas_dht11;
drop policy if exists "control_select"  on public.control;
drop policy if exists "control_update"  on public.control;
drop policy if exists "disp_all"        on public.dispositivo;

drop policy if exists "dispositivo_guarda_lecturas" on public.lecturas_dht11;
drop policy if exists "leer_lecturas"               on public.lecturas_dht11;
drop policy if exists "leer_ordenes"                on public.control;
drop policy if exists "dueno_da_ordenes"            on public.control;
drop policy if exists "dispositivo_registra_red"    on public.dispositivo;
drop policy if exists "dueno_ve_red"                on public.dispositivo;

create policy "dispositivo_guarda_lecturas" on public.lecturas_dht11 for insert to anon with check ((select privado.es_dispositivo()));
create policy "leer_lecturas"    on public.lecturas_dht11 for select to anon, authenticated using ((select privado.es_dispositivo()) or (select privado.es_dueno()));
create policy "leer_ordenes"     on public.control for select to anon, authenticated using ((select privado.es_dispositivo()) or (select privado.es_dueno()));
create policy "dueno_da_ordenes" on public.control for update to authenticated using ((select privado.es_dueno())) with check ((select privado.es_dueno()));
create policy "dispositivo_registra_red" on public.dispositivo for all to anon using ((select privado.es_dispositivo())) with check ((select privado.es_dispositivo()));
create policy "dueno_ve_red"     on public.dispositivo for select to authenticated using ((select privado.es_dueno()));

grant select, insert on public.lecturas_dht11 to anon;
grant select on public.lecturas_dht11, public.control, public.dispositivo to authenticated;
grant select on public.control to anon;
grant update on public.control to authenticated;
grant select, insert, update on public.dispositivo to anon;

-- ---------- Tiempo real ----------
do $$ begin alter publication supabase_realtime add table public.lecturas_dht11;
exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.control;
exception when duplicate_object then null; end $$;
