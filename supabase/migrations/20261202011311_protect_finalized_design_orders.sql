create function public.protect_finalized_design_order() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'DELETE' then
    if old.status in ('en_produccion', 'completado') then
      raise exception 'Los pedidos en producción o completados no se pueden eliminar.' using errcode = '23514';
    end if;
    return old;
  end if;

  if old.status = 'completado' and old.status is distinct from new.status then
    raise exception 'El estado de un pedido completado no se puede cambiar.' using errcode = '23514';
  end if;

  if old.status in ('en_produccion', 'completado') and
    (old.design, old.customer_name, old.phone, old.image_path, old.deletion_pending)
      is distinct from
    (new.design, new.customer_name, new.phone, new.image_path, new.deletion_pending) then
    raise exception 'Los pedidos en producción o completados son de solo lectura.' using errcode = '23514';
  end if;

  if (old.deletion_pending or new.deletion_pending) and new.status in ('en_produccion', 'completado') and old.status is distinct from new.status then
    raise exception 'Un pedido pendiente de eliminación no puede pasar a producción ni completarse.' using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function public.protect_finalized_design_order() from public;
create trigger design_orders_protect_finalized
before update or delete on public.design_orders
for each row execute function public.protect_finalized_design_order();
