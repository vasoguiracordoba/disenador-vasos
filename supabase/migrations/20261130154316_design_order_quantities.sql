alter table public.design_orders
  add column cup_quantity integer generated always as (
    coalesce((design->>'cupQuantity')::integer, 1)
  ) stored,
  add column name_count integer generated always as (
    cardinality(array_remove(
      regexp_split_to_array(btrim(coalesce(design->>'names', ''), E' \t\r\n'), E'[[:space:]]*[,\n][[:space:]]*'),
      ''
    ))
  ) stored,
  add constraint design_orders_cup_quantity_valid check (
    (not (design ? 'cupQuantity') or jsonb_typeof(design->'cupQuantity') = 'number')
    and cup_quantity between 1 and 400
  ),
  add constraint design_orders_name_count_valid check (name_count between 0 and 400);

grant select (cup_quantity, name_count) on public.design_orders to authenticated;
