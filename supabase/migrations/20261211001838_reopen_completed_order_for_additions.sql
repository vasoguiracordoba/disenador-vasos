create or replace function public.reserve_production_adjustment(
  p_id uuid, p_order_id uuid, p_revision integer, p_kind text,
  p_quantity integer, p_names text[], p_file_id text
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.design_orders
  where id = p_order_id and (status = 'en_produccion' or (status = 'completado' and p_kind = 'add'))
    and not deletion_pending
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

create or replace function public.protect_finalized_design_order() returns trigger
language plpgsql set search_path = '' as $$
declare
  reopening boolean := false;
begin
  if TG_OP = 'DELETE' then
    if old.status = 'en_produccion' then
      raise exception 'Los pedidos en producción no se pueden eliminar.' using errcode = '23514';
    end if;
    return old;
  end if;

  if old.status = 'completado' and old.status is distinct from new.status then
    if current_user = 'service_role' and new.status = 'en_produccion' then
      select exists (
        select 1 from public.production_order_adjustments
        where order_id = old.id and id = nullif(current_setting('app.reopening_adjustment', true), '')::uuid
          and kind = 'add' and done
      ) into reopening;
    end if;
    if not reopening then
      raise exception 'El estado de un pedido completado no se puede cambiar.' using errcode = '23514';
    end if;
  end if;

  if old.status = 'en_produccion' then
    if new.status not in ('en_produccion', 'completado') then
      raise exception 'Un pedido en producción solo puede pasar a Completado.' using errcode = '23514';
    end if;
    if old.deletion_pending is distinct from new.deletion_pending then
      raise exception 'Los pedidos en producción no se pueden eliminar.' using errcode = '23514';
    end if;
  end if;

  if old.status in ('en_produccion', 'completado') and
    (old.design, old.customer_name, old.phone, old.image_path)
      is distinct from
    (new.design, new.customer_name, new.phone, new.image_path) then
    raise exception 'Los pedidos en producción o completados son de solo lectura.' using errcode = '23514';
  end if;

  if (old.deletion_pending or new.deletion_pending) and new.status in ('en_produccion', 'completado') and old.status is distinct from new.status then
    raise exception 'Un pedido pendiente de eliminación no puede pasar a producción ni completarse.' using errcode = '23514';
  end if;

  return new;
end;
$$;


create or replace function public.guard_pending_production_adjustment() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.production_order_adjustments where order_id = old.id and not done) then
    if TG_OP = 'DELETE' then
      raise exception 'Terminá de guardar el ajuste de producción antes de eliminar el pedido.' using errcode = '23514';
    end if;
    if new.deletion_pending and not old.deletion_pending then
      raise exception 'Terminá de guardar el ajuste de producción antes de eliminar el pedido.' using errcode = '23514';
    end if;
    if old.status = 'en_produccion' and new.status is distinct from old.status then
      raise exception 'Terminá de guardar el ajuste de producción antes de completar el pedido.' using errcode = '23514';
    end if;
  end if;
  if TG_OP = 'DELETE' then return old; end if;
  return new;
end;
$$;

drop trigger guard_pending_production_adjustment on public.design_orders;
create trigger guard_pending_production_adjustment
before update of status, deletion_pending or delete on public.design_orders
for each row execute function public.guard_pending_production_adjustment();

create function public.finish_production_adjustment(p_order_id uuid, p_id uuid, p_lease uuid) returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  order_state text;
begin
  -- Match the lock order of reservation and deletion.
  select status into order_state from public.design_orders
  where id = p_order_id and not deletion_pending and status in ('completado', 'en_produccion')
  for update;
  if not found then return null; end if;

  update public.production_order_adjustments
  set done = true, lease = null, lease_until = null
  where order_id = p_order_id and id = p_id and not done and lease = p_lease
    and (order_state = 'en_produccion' or kind = 'add');
  if not found then return null; end if;

  if order_state = 'completado' then
    perform set_config('app.reopening_adjustment', p_id::text, true);
    update public.design_orders
    set status = 'en_produccion', production_source_revision = updated_at
    where id = p_order_id;
    perform set_config('app.reopening_adjustment', '', true);
  end if;

  return 'en_produccion';
end;
$$;

revoke execute on function public.finish_production_adjustment(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.finish_production_adjustment(uuid, uuid, uuid) to service_role;
