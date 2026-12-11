create schema if not exists order_history_private;
revoke all on schema order_history_private from public, anon, authenticated;

alter table public.design_orders
  add column design_revision_source text check (design_revision_source in ('cliente', 'equipo', 'restauracion'));

create table public.order_design_versions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.design_orders(id) on delete restrict,
  archived_at timestamptz not null default clock_timestamp(),
  source text check (source in ('cliente', 'equipo', 'restauracion')),
  image_path text not null,
  -- A null document marks a discarded version whose objects still need to be deleted.
  design jsonb,
  unique (order_id, image_path)
);

alter table public.order_design_versions enable row level security;
revoke all on public.order_design_versions from public, anon, authenticated;
grant select, delete on public.order_design_versions to service_role;

create index order_design_versions_history_idx
  on public.order_design_versions (order_id, archived_at desc, id desc)
  where design is not null;

create function order_history_private.track_design_version() returns trigger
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
      old.design - array['customerName', 'customerPhone', 'customerPhoneCountry', 'customerPhoneFromLink', 'names', 'cupQuantity']);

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

revoke all on function order_history_private.track_design_version() from public, anon, authenticated;

create trigger design_orders_keep_history
after update of image_path, status, deletion_pending on public.design_orders
for each row execute function order_history_private.track_design_version();
