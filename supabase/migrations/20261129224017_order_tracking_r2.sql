alter table public.design_orders add column updated_at timestamptz;
update public.design_orders set updated_at = created_at;
alter table public.design_orders
  alter column updated_at set default now(),
  alter column updated_at set not null,
  add column name_list text generated always as (coalesce(design->>'names', '')) stored,
  add column image_reference text generated always as ('/api/admin/designs/' || id::text || '/image') stored;

create function public.set_design_order_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end;
$$;

create trigger design_orders_updated_at before update on public.design_orders
for each row when (
  (old.status, old.customer_name, old.phone, old.design, old.image_path)
  is distinct from (new.status, new.customer_name, new.phone, new.design, new.image_path)
) execute function public.set_design_order_updated_at();

grant select (updated_at, name_list, image_reference) on public.design_orders to authenticated;
create index design_orders_created_idx on public.design_orders (created_at desc, id desc);
create index design_orders_status_created_idx on public.design_orders (status, created_at desc, id desc);
