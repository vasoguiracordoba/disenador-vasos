alter table public.design_orders add column deletion_pending boolean not null default false;
grant select (deletion_pending) on public.design_orders to authenticated;

alter policy "Team edits design orders" on public.design_orders
  using ((select public.is_vasoguira_admin()) and not deletion_pending)
  with check ((select public.is_vasoguira_admin()) and not deletion_pending);
