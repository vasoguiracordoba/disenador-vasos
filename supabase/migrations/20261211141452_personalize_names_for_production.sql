alter table public.production_order_adjustments
  add column name_details jsonb,
  add constraint production_adjustment_name_details_match
    check (name_details is null or (
      jsonb_typeof(name_details) = 'array' and jsonb_array_length(name_details) = cardinality(names)
    ));

create function public.reserve_personalized_production_adjustment(
  p_id uuid, p_order_id uuid, p_revision integer, p_kind text, p_quantity integer, p_names text[], p_file_id text, p_name_details jsonb
) returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  if not public.reserve_production_adjustment(p_id, p_order_id, p_revision, p_kind, p_quantity, p_names, p_file_id) then
    return false;
  end if;
  update public.production_order_adjustments set name_details = p_name_details where id = p_id and order_id = p_order_id;
  return true;
end;
$$;

revoke execute on function public.reserve_personalized_production_adjustment(uuid, uuid, integer, text, integer, text[], text, jsonb)
  from public, anon, authenticated;
grant execute on function public.reserve_personalized_production_adjustment(uuid, uuid, integer, text, integer, text[], text, jsonb)
  to service_role;

create or replace function order_history_private.track_design_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- The UPDATE on design_orders holds the order's row lock for the entire transition.
  if new.deletion_pending or new.status in ('en_produccion', 'completado') then
    update public.order_design_versions
      set design = null where order_id = new.id and design is not null;
    return new;
  end if;

  -- The previous application deletes the replaced image and does not set a revision source.
  if new.design_revision_source is null or old.image_path is not distinct from new.image_path then
    return new;
  end if;

  -- Once scheduled for deletion, a file can never become active again.
  if exists (
    select 1 from public.order_design_versions
    where order_id = new.id and image_path = new.image_path and design is null
  ) then
    raise exception 'La versión ya no está disponible.' using errcode = '23514';
  end if;

  -- Restoring moves the selected version out of history without queuing its files.
  delete from public.order_design_versions
    where order_id = new.id and image_path = new.image_path;

  insert into public.order_design_versions (order_id, source, image_path, design)
    values (new.id, old.design_revision_source, old.image_path,
      old.design - array['customerName', 'customerPhone', 'customerPhoneCountry', 'customerPhoneFromLink', 'names', 'nameDetails', 'cupQuantity']);

  update public.order_design_versions
    set design = null
    where id in (
      select id from public.order_design_versions
      where order_id = new.id and design is not null
      order by archived_at desc, id desc
      offset 3
    );
  return new;
end;
$$;

create or replace function public.cancel_production_adjustment(p_order_id uuid, p_id uuid) returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  perform 1 from public.design_orders
  where id = p_order_id and not deletion_pending and status in ('en_produccion', 'completado')
  for update;
  if not found then return false; end if;

  update public.production_order_adjustments
  set done = true, canceled = true, names = '{}', name_details = null, lease = null, lease_until = null
  where order_id = p_order_id and id = p_id and not done and not drive_write_started
    and (lease is null or lease_until < statement_timestamp());
  return found;
end;
$$;
