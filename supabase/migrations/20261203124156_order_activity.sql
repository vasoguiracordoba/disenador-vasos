alter table public.design_orders
  add column unread_activity text check (unread_activity in ('new', 'customer_edit')),
  add column activity_revision uuid;

-- Historical orders have no reliable record of when the team opened their details.
alter table public.design_orders
  alter column unread_activity set default 'new',
  alter column activity_revision set default gen_random_uuid();

grant select (unread_activity, activity_revision) on public.design_orders to authenticated;

create index design_orders_unread_activity_idx
  on public.design_orders (unread_activity, updated_at desc, id desc)
  where unread_activity is not null;
