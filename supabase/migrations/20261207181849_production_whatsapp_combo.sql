alter table public.design_orders
  add column production_combo text
    constraint design_orders_production_combo_check
    check (production_combo in ('lente', 'tiro', 'lente_y_tiro'));

grant select (production_combo) on public.design_orders to authenticated;
