create function public.check_design_order_cups_for_names() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if (new.cup_quantity, new.name_count) is not distinct from (old.cup_quantity, old.name_count) then
      return new;
    end if;
  end if;

  if new.cup_quantity < new.name_count then
    raise exception 'La cantidad de vasos debe cubrir todos los nombres cargados.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger design_orders_cups_for_names
after insert or update of design on public.design_orders
for each row execute function public.check_design_order_cups_for_names();
