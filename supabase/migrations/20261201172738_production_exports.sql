create table public.production_drive_connection (
  singleton boolean primary key default true check (singleton),
  client_id text not null,
  encrypted_refresh_token text not null
);

create table public.production_exports (
  order_id uuid not null references public.design_orders(id) on delete cascade,
  root_id text not null,
  folder_id text not null,
  file_id text not null,
  folder_name text not null,
  lease uuid,
  lease_until timestamptz,
  primary key (order_id, root_id)
);

alter table public.production_drive_connection enable row level security;
alter table public.production_exports enable row level security;
revoke all on public.production_drive_connection, public.production_exports from public, anon, authenticated;
grant select, insert, update, delete on public.production_drive_connection, public.production_exports to service_role;

alter table public.design_orders
  add column production_folder_id text,
  add column production_file_id text,
  add column production_exported_at timestamptz,
  add column production_source_revision timestamptz;

grant select (production_folder_id, production_file_id, production_exported_at) on public.design_orders to authenticated;

create function public.require_production_export() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.status = 'en_produccion' and old.status is distinct from new.status and (
    new.production_folder_id is null or new.production_file_id is null
    or new.production_source_revision is distinct from old.updated_at
    or current_user = 'authenticated'
  ) then
    raise exception 'Usá Pasar a producción para generar el PDF del pedido.';
  end if;
  return new;
end;
$$;

revoke all on function public.require_production_export() from public;
create trigger design_orders_require_production_export before update of status on public.design_orders
for each row execute function public.require_production_export();
