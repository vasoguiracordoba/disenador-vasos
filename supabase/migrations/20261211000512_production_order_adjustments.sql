create table public.production_order_adjustments (
  id uuid primary key,
  order_id uuid not null references public.design_orders(id) on delete cascade,
  revision integer not null check (revision > 0),
  kind text not null check (kind in ('add', 'reduce')),
  quantity integer not null check (quantity between 1 and 400),
  names text[] not null check (cardinality(names) <= quantity),
  file_id text not null,
  done boolean not null default false,
  lease uuid,
  lease_until timestamptz,
  unique (order_id, revision)
);

create unique index production_order_adjustments_pending
  on public.production_order_adjustments (order_id) where not done;

alter table public.production_order_adjustments enable row level security;
revoke all on public.production_order_adjustments from public, anon, authenticated;
grant select, insert, update on public.production_order_adjustments to service_role;

create function public.reserve_production_adjustment(
  p_id uuid, p_order_id uuid, p_revision integer, p_kind text,
  p_quantity integer, p_names text[], p_file_id text
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.design_orders
  where id = p_order_id and status = 'en_produccion' and not deletion_pending
    and production_file_id is not null and production_folder_id is not null
    and (p_kind <> 'reduce' or production_file_id = p_file_id)
  for update;
  if not found then return false; end if;

  if exists (select 1 from public.production_order_adjustments where order_id = p_order_id and not done)
    or p_revision <> coalesce((select max(revision) from public.production_order_adjustments where order_id = p_order_id), 0)
  then return false; end if;

  insert into public.production_order_adjustments (id, order_id, revision, kind, quantity, names, file_id)
  values (p_id, p_order_id, p_revision + 1, p_kind, p_quantity, p_names, p_file_id)
  on conflict (id) do nothing;
  return found;
end;
$$;

revoke execute on function public.reserve_production_adjustment(uuid, uuid, integer, text, integer, text[], text) from public, anon, authenticated;
grant execute on function public.reserve_production_adjustment(uuid, uuid, integer, text, integer, text[], text) to service_role;

create function public.guard_pending_production_adjustment() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.status = 'en_produccion' and new.status is distinct from old.status
    and exists (select 1 from public.production_order_adjustments where order_id = old.id and not done)
  then
    raise exception 'Terminá de guardar el ajuste de producción antes de completar el pedido.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function public.guard_pending_production_adjustment() from public, anon, authenticated;

create trigger guard_pending_production_adjustment
before update of status on public.design_orders
for each row execute function public.guard_pending_production_adjustment();
