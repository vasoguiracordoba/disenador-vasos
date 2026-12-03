create or replace function public.protect_finalized_design_order() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'DELETE' then
    if old.status = 'en_produccion' then
      raise exception 'Los pedidos en producción no se pueden eliminar.' using errcode = '23514';
    end if;
    return old;
  end if;

  if old.status = 'completado' and old.status is distinct from new.status then
    raise exception 'El estado de un pedido completado no se puede cambiar.' using errcode = '23514';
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
