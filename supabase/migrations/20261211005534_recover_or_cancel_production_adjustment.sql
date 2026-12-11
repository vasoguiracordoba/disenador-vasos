alter table public.production_order_adjustments
  add column drive_write_started boolean not null default true,
  add column canceled boolean not null default false check (not canceled or done);

-- Existing pending rows may already have reached Drive.
alter table public.production_order_adjustments
  alter column drive_write_started set default false;

create function public.cancel_production_adjustment(p_order_id uuid, p_id uuid) returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.design_orders
  where id = p_order_id and not deletion_pending and status in ('en_produccion', 'completado')
  for update;
  if not found then return false; end if;

  update public.production_order_adjustments
  set done = true, canceled = true, names = '{}', lease = null, lease_until = null
  where order_id = p_order_id and id = p_id and not done and not drive_write_started
    and (lease is null or lease_until < statement_timestamp());
  return found;
end;
$$;

revoke execute on function public.cancel_production_adjustment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.cancel_production_adjustment(uuid, uuid) to service_role;
